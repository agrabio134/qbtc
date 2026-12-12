import { createHash } from 'crypto';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import {
  AuthorityType, MINT_SIZE, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction, createInitializeMint2Instruction,
  createMintToInstruction, createSetAuthorityInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, getMint,
} from '@solana/spl-token';
import BN from 'bn.js';
import {
  ActivationType, BaseFeeMode, CollectFeeMode, CpAmm, MAX_SQRT_PRICE, SPLIT_POSITION_DENOMINATOR,
  deriveCustomizablePoolAddress, derivePositionAddress, derivePositionNftAccount, getBaseFeeParams, getTokenProgram, getUnClaimLpFee, getNextSqrtPriceFromInput, getSqrtPriceFromPrice,
} from '@meteora-ag/cp-amm-sdk';
import { createMetadataIx, readMetaplex } from './metaplex';
import { viaGateway } from './storage';
import { QUOTE_MINT } from './qbtc';

export const DECIMALS = 6;
export const SUPPLY = new BN('1000000000').mul(new BN(10).pow(new BN(DECIMALS))); // 1,000,000,000 tokens
export const LAUNCH_MCAP_USD = 5000; // every token opens at about a $5k market cap
/** SOL the creator sends with the launch to cover the pool's rent and the network fees the launcher pays for them. */
export const LAUNCH_COST_SOL = 0.04;
// Team wallets live only in the server's settings (FEE_WALLET, TEAM_WALLETS), never in the code or the browser.
export const FEE_WALLET = new PublicKey(process.env.FEE_WALLET || PublicKey.default);
/** Where the team's half of every pool's fees goes, and in what share. Server only, never sent to the browser. */
export function teamWallets(): { to: PublicKey; pct: number }[] {
  const raw = process.env.TEAM_WALLETS;
  if (!raw) throw new Error('Team wallets aren’t set up yet');
  return raw.split(',').map((e) => { const [a, p] = e.split(':'); return { to: new PublicKey(a.trim()), pct: Number(p) }; });
}
// Priority fee = units requested x price. A tight limit keeps a high, fast-landing price cheap (well under 0.001 SOL).
const budget = (units: number) => [
  ComputeBudgetProgram.setComputeUnitLimit({ units }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 200_000 }),
];

const fromHex = (s?: string) => (s ? Keypair.fromSecretKey(Uint8Array.from(Buffer.from(s, 'hex'))) : null);
/** Holds the creator's half for tokens that chose holder rewards, and pays it out daily. */
export const distributor = () => fromHex(process.env.DISTRIBUTOR_SECRET);
/** Opens the pool and splits the fees right after the creator's one transaction lands. Holds nothing for long. */
// Derived from the server's existing vanity secret, so there's no extra key to store or copy around.
export function launcher(): Keypair {
  const s = process.env.VANITY_SECRET;
  if (!s) throw new Error('Launching isn’t switched on yet. The team needs to finish setup.');
  return Keypair.fromSeed(createHash('sha256').update(`qbtc-launcher:${s}`).digest());
}

export async function quoteInfo(c: Connection) {
  const mint = new PublicKey(QUOTE_MINT);
  const acc = await c.getAccountInfo(mint);
  if (!acc) throw new Error('QBTC wasn’t found on this network');
  const m = await getMint(c, mint, 'confirmed', acc.owner);
  return { mint, program: acc.owner, decimals: m.decimals };
}

export async function qbtcUsd(): Promise<number> {
  const r = await fetch(`https://lite-api.jup.ag/price/v3?ids=${QUOTE_MINT}`);
  const j = await r.json().catch(() => ({}));
  const p = Number(j?.[QUOTE_MINT]?.usdPrice);
  if (!(p > 0)) throw new Error('Couldn’t read the QBTC price from Jupiter. Try again in a minute.');
  return p;
}

/** Raw QBTC units for a creator buy typed in whole QBTC, checked against the creator's balance. */
export async function devBuyAmount(c: Connection, creator: PublicKey, qbtc: unknown) {
  const n = Number(qbtc || 0);
  if (!(n > 0)) return new BN(0);
  if (!Number.isFinite(n)) throw new Error('Creator buy must be a number');
  const q = await quoteInfo(c);
  const raw = new BN(Math.floor(n * 10 ** Math.min(q.decimals, 6)).toString()).mul(new BN(10).pow(new BN(Math.max(q.decimals - 6, 0))));
  const ata = getAssociatedTokenAddressSync(q.mint, creator, true, q.program);
  const bal = await c.getTokenAccountBalance(ata).then((r) => new BN(r.value.amount)).catch(() => new BN(0));
  if (bal.lt(raw)) throw new Error(`Your wallet doesn’t have ${n.toLocaleString()} QBTC for the creator buy`);
  return raw;
}

/**
 * The only transaction the creator signs. It creates the token with standard Metaplex metadata (immutable),
 * mints the whole supply to the launcher, removes the mint authority, and sends the pool's rent plus any
 * creator-buy QBTC to the launcher, which then opens the locked pool in the next few seconds.
 */
export async function buildLaunchTx(c: Connection, mint: Keypair, creator: PublicKey, meta: { name: string; symbol: string; uri: string }, devBuy: BN) {
  const P = TOKEN_PROGRAM_ID;
  const L = launcher().publicKey;
  const lamports = await c.getMinimumBalanceForRentExemption(MINT_SIZE);
  const ata = getAssociatedTokenAddressSync(mint.publicKey, L, true, P);
  const tx = new Transaction().add(
    ...budget(300_000),
    SystemProgram.createAccount({ fromPubkey: creator, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports, programId: P }),
    createInitializeMint2Instruction(mint.publicKey, DECIMALS, creator, null, P),
    createMetadataIx({ mint: mint.publicKey, authority: creator, payer: creator, ...meta }),
    createAssociatedTokenAccountIdempotentInstruction(creator, ata, L, mint.publicKey, P),
    createMintToInstruction(mint.publicKey, ata, creator, BigInt(SUPPLY.toString()), [], P),
    createSetAuthorityInstruction(mint.publicKey, creator, AuthorityType.MintTokens, null, [], P),
    SystemProgram.transfer({ fromPubkey: creator, toPubkey: L, lamports: Math.round(LAUNCH_COST_SOL * 1e9) }),
  );
  if (devBuy.gtn(0)) {
    const q = await quoteInfo(c);
    const from = getAssociatedTokenAddressSync(q.mint, creator, true, q.program);
    const to = getAssociatedTokenAddressSync(q.mint, L, true, q.program);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(creator, to, L, q.mint, q.program),
      createTransferCheckedInstruction(from, q.mint, to, creator, BigInt(devBuy.toString()), q.decimals, [], q.program),
    );
  }
  return tx;
}

type LaunchInfo = { creator: PublicKey; feeMode: 'creator' | 'holders'; devBuy: BN };
/** Who launched the token, which fee option they chose and their creator buy, from the token's own immutable metadata. */
export async function launchInfo(c: Connection, mint: PublicKey): Promise<LaunchInfo> {
  const md = await readMetaplex(c, mint);
  if (!md?.uri) throw new Error('This token has no launch metadata');
  let j: any = null;
  for (let i = 0; i < 3 && !j; i++) {
    j = await fetch(viaGateway(md.uri), { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!j) await new Promise((r) => setTimeout(r, 1500));
  }
  if (!j?.qbtcCreator) throw new Error('Couldn’t read the launch details yet. Try again in a moment.');
  return { creator: new PublicKey(j.qbtcCreator), feeMode: j.qbtcFeeMode === 'holders' ? 'holders' : 'creator', devBuy: new BN(String(j.qbtcDevBuy || '0')) };
}

const send = (c: Connection, tx: Transaction, signers: Keypair[], units = 400_000) =>
  sendAndConfirmTransaction(c, new Transaction().add(...budget(units), ...tx.instructions), signers, { commitment: 'confirmed' });

/**
 * Everything after the creator's transaction, done by the launcher. Safe to run again: each step checks the chain first.
 *  1. Open the Meteora DAMM v2 pool with all liquidity locked forever. A creator buy opens the pool exactly where it
 *     would sit after that buy, so the creator pays the launch price with no launch fee.
 *  2. Split the locked position 50/50: one half to the team, the other to the creator (or the holder-rewards wallet).
 *  3. Send the creator their bought tokens.
 */
export async function finishLaunch(c: Connection, mint: PublicKey) {
  const L = launcher();
  const amm = new CpAmm(c);
  const q = await quoteInfo(c);
  const info = await launchInfo(c, mint);
  const pool = deriveCustomizablePoolAddress(mint, q.mint);
  const P = TOKEN_PROGRAM_ID;
  const ata = getAssociatedTokenAddressSync(mint, L.publicKey, true, P);

  if (!(await c.getAccountInfo(pool))) {
    const supplyHere = await c.getTokenAccountBalance(ata).then((r) => new BN(r.value.amount)).catch(() => new BN(0));
    if (!supplyHere.eq(SUPPLY)) throw new Error('The token isn’t ready for its pool yet');
    const usd = await qbtcUsd();
    const priceInQbtc = LAUNCH_MCAP_USD / usd / 1_000_000_000; // QBTC per token
    const start = getSqrtPriceFromPrice(priceInQbtc.toPrecision(12), DECIMALS, q.decimals);
    const liquidityDelta = amm.preparePoolCreationSingleSide({ tokenAAmount: SUPPLY, minSqrtPrice: start, maxSqrtPrice: MAX_SQRT_PRICE, initSqrtPrice: start, collectFeeMode: CollectFeeMode.OnlyB });
    const init = info.devBuy.gtn(0) ? getNextSqrtPriceFromInput(start, liquidityDelta, info.devBuy, false) : start;
    const nft = Keypair.generate();
    const { tx } = await amm.createCustomPool({
      payer: L.publicKey, creator: L.publicKey, positionNft: nft.publicKey,
      tokenAMint: mint, tokenBMint: q.mint, tokenAAmount: SUPPLY, tokenBAmount: info.devBuy,
      sqrtMinPrice: start, sqrtMaxPrice: MAX_SQRT_PRICE, initSqrtPrice: init, liquidityDelta,
      poolFees: {
        // Starts at 25% and falls to 1% over the first two minutes, so snipers pay the launch fee instead of buyers.
        baseFee: getBaseFeeParams({ baseFeeMode: BaseFeeMode.FeeTimeSchedulerExponential, feeTimeSchedulerParam: { startingFeeBps: 2500, endingFeeBps: 100, numberOfPeriod: 24, totalDuration: 120 } }),
        compoundingFeeBps: 0, padding: 0, dynamicFee: null,
      },
      hasAlphaVault: false, activationType: ActivationType.Timestamp, collectFeeMode: CollectFeeMode.OnlyB, activationPoint: null,
      tokenAProgram: P, tokenBProgram: q.program, isLockLiquidity: true,
    });
    await send(c, tx, [L, nft], 600_000);
  }

  // Positions the launcher still holds for this pool: one unsplit position right after the pool opens.
  const mine = (await amm.getPositionsByUser(L.publicKey)).filter((p) => p.positionState.pool.equals(pool));
  const poolState = await amm.fetchPoolState(pool);
  const tx = new Transaction();
  const extra: Keypair[] = [];
  const T22 = TOKEN_2022_PROGRAM_ID;
  const give = (nftMint: PublicKey, to: PublicKey) => {
    const dest = getAssociatedTokenAddressSync(nftMint, to, true, T22);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(L.publicKey, dest, to, nftMint, T22),
      createTransferCheckedInstruction(derivePositionNftAccount(nftMint), nftMint, dest, L.publicKey, 1, 0, [], T22),
    );
  };
  const creatorSide = info.feeMode === 'holders' ? distributor()?.publicKey : info.creator;
  if (!creatorSide) throw new Error('Holder rewards aren’t switched on yet');
  // Split once: the original position goes to the creator (or the holder-rewards wallet) in the same transaction,
  // and the new half stays with the launcher as the team's share, so the team's fees can be claimed in one click.
  for (const p of mine) {
    if (!p.positionState.permanentLockedLiquidity.eq(poolState.liquidity)) continue; // already split: that's the team half
    const second = Keypair.generate();
    const create = await amm.createPosition({ owner: L.publicKey, payer: L.publicKey, pool, positionNft: second.publicKey });
    const split = await amm.splitPosition2({
      firstPositionOwner: L.publicKey, secondPositionOwner: L.publicKey, pool,
      firstPosition: p.position, firstPositionNftAccount: p.positionNftAccount,
      secondPosition: derivePositionAddress(second.publicKey), secondPositionNftAccount: derivePositionNftAccount(second.publicKey),
      numerator: SPLIT_POSITION_DENOMINATOR / 2,
    });
    tx.add(...create.instructions, ...split.instructions);
    give(p.positionState.nftMint, creatorSide);
    extra.push(second);
  }

  // The creator's bought tokens (everything the pool didn't take).
  const left = await c.getTokenAccountBalance(ata).then((r) => BigInt(r.value.amount)).catch(() => BigInt(0));
  if (left > BigInt(0)) {
    const dest = getAssociatedTokenAddressSync(mint, info.creator, true, P);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(L.publicKey, dest, info.creator, mint, P),
      createTransferCheckedInstruction(ata, mint, dest, L.publicKey, left, DECIMALS, [], P),
    );
  }
  if (tx.instructions.length) await send(c, tx, [L, ...extra]);
  return { pool: pool.toBase58(), creatorTokens: left.toString() };
}

/** Team fees: every half the launcher holds, with what each has earned so far in QBTC. */
export async function teamPositions(c: Connection) {
  const amm = new CpAmm(c);
  const L = launcher().publicKey;
  const q = await quoteInfo(c);
  const list = await amm.getPositionsByUser(L);
  return Promise.all(list.map(async (p) => {
    const pool = await amm.fetchPoolState(p.positionState.pool);
    const fee = getUnClaimLpFee(pool, p.positionState).feeTokenB;
    return { ...p, pool, owed: fee, qbtc: Number(fee.toString()) / 10 ** q.decimals };
  }));
}

/**
 * Claim every team position's QBTC fees and pay them out to the team wallets in their shares, in the same transaction,
 * so every claim pays everyone at once. Positions whose fees are worth less than minUsd are left to grow.
 * No wallet approval needed: the launcher holds the team's halves.
 */
export async function claimTeamFees(c: Connection, minUsd = 0) {
  const amm = new CpAmm(c);
  const L = launcher();
  const q = await quoteInfo(c);
  const usd = minUsd > 0 ? await qbtcUsd().catch(() => 0) : 0;
  const team = teamWallets();
  const mine = getAssociatedTokenAddressSync(q.mint, L.publicKey, true, q.program);
  let claimed = 0, count = 0;
  const errors: string[] = [];
  for (const p of await teamPositions(c)) {
    if (p.owed.lten(0) || (minUsd > 0 && p.qbtc * usd < minUsd)) continue;
    try {
      const tx = await amm.claimPositionFee2({
        owner: L.publicKey, feePayer: L.publicKey, receiver: L.publicKey,
        position: p.position, pool: p.positionState.pool, positionNftAccount: p.positionNftAccount,
        tokenAMint: p.pool.tokenAMint, tokenBMint: p.pool.tokenBMint, tokenAVault: p.pool.tokenAVault, tokenBVault: p.pool.tokenBVault,
        tokenAProgram: getTokenProgram(p.pool.tokenAFlag), tokenBProgram: getTokenProgram(p.pool.tokenBFlag),
      });
      // Pay out exactly what was owed when we looked; fees only grow, so the claim always covers it.
      let left = p.owed;
      team.forEach((t, i) => {
        const amt = i === team.length - 1 ? left : p.owed.muln(t.pct).divn(100);
        left = left.sub(amt);
        if (amt.lten(0)) return;
        const dest = getAssociatedTokenAddressSync(q.mint, t.to, true, q.program);
        tx.add(
          createAssociatedTokenAccountIdempotentInstruction(L.publicKey, dest, t.to, q.mint, q.program),
          createTransferCheckedInstruction(mine, q.mint, dest, L.publicKey, BigInt(amt.toString()), q.decimals, [], q.program),
        );
      });
      await send(c, tx, [L], 250_000);
      claimed += p.qbtc;
      count++;
    } catch (e) {
      errors.push(e instanceof Error ? e.message || e.name : String(e));
    }
  }
  return { claimed, count, errors };
}

/** Fee positions a wallet holds itself (for example the old fee wallet's halves of earlier launches). */
export async function walletPositions(c: Connection, owner: PublicKey) {
  const amm = new CpAmm(c);
  const q = await quoteInfo(c);
  const list = await amm.getPositionsByUser(owner);
  return Promise.all(list.map(async (p) => {
    const pool = await amm.fetchPoolState(p.positionState.pool);
    const fee = getUnClaimLpFee(pool, p.positionState).feeTokenB;
    return { ...p, pool, owed: fee, qbtc: Number(fee.toString()) / 10 ** q.decimals };
  }));
}

/** One transaction (for the owner to sign) claiming as many of their positions' QBTC fees as fit. */
export async function buildOwnerClaimTx(c: Connection, owner: PublicKey) {
  const amm = new CpAmm(c);
  const todo = (await walletPositions(c, owner)).filter((p) => p.owed.gtn(0)).sort((a, b) => b.qbtc - a.qbtc);
  const { blockhash } = await c.getLatestBlockhash();
  let tx = new Transaction().add(...budget(400_000));
  let included = 0, qbtc = 0;
  for (const p of todo) {
    const claim = await amm.claimPositionFee2({
      owner, feePayer: owner, receiver: owner,
      position: p.position, pool: p.positionState.pool, positionNftAccount: p.positionNftAccount,
      tokenAMint: p.pool.tokenAMint, tokenBMint: p.pool.tokenBMint, tokenAVault: p.pool.tokenAVault, tokenBVault: p.pool.tokenBVault,
      tokenAProgram: getTokenProgram(p.pool.tokenAFlag), tokenBProgram: getTokenProgram(p.pool.tokenBFlag),
    });
    const next = new Transaction().add(...tx.instructions, ...claim.instructions);
    next.feePayer = owner;
    next.recentBlockhash = blockhash;
    try {
      if (next.serialize({ requireAllSignatures: false, verifySignatures: false }).length > 1232) break;
    } catch { break; }
    tx = next;
    included++;
    qbtc += p.qbtc;
  }
  tx.feePayer = owner;
  tx.recentBlockhash = blockhash;
  return { tx, included, qbtc, remaining: todo.length - included };
}
