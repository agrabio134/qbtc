import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  AuthorityType, MINT_SIZE, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction, createInitializeMint2Instruction,
  createMintToInstruction, createSetAuthorityInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, getMint,
} from '@solana/spl-token';
import { createMetadataIx } from './metaplex';
import BN from 'bn.js';
import {
  ActivationType, BaseFeeMode, CollectFeeMode, CpAmm, MAX_SQRT_PRICE, SPLIT_POSITION_DENOMINATOR,
  derivePositionAddress, derivePositionNftAccount, getAmountAFromLiquidityDeltaForConcentratedLiquidity, getBaseFeeParams, getNextSqrtPriceFromInput, getSqrtPriceFromPrice,
} from '@meteora-ag/cp-amm-sdk';
import { QUOTE_MINT } from './qbtc';

export const DECIMALS = 6;
export const SUPPLY = new BN('1000000000').mul(new BN(10).pow(new BN(DECIMALS))); // 1,000,000,000 tokens
export const LAUNCH_MCAP_USD = 5000; // every token opens at about a $5k market cap
export const FEE_WALLET = new PublicKey(process.env.FEE_WALLET || 'iDZNUxAXmm96YCe23CcgdggyFsRfYzQ8ncm74ANkpsT'); // server only

/** Wallet that holds the creator's half for tokens that chose holder rewards, and pays it out daily. */
export function distributor(): Keypair | null {
  const s = process.env.DISTRIBUTOR_SECRET;
  return s ? Keypair.fromSecretKey(Uint8Array.from(Buffer.from(s, 'hex'))) : null;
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

/** Step 1: create the token with standard Metaplex metadata (what pump.fun, wallets and screeners read),
 *  mint the whole supply to the creator, then remove the mint authority. The metadata is created immutable. */
export async function buildMintTx(c: Connection, mint: Keypair, creator: PublicKey, meta: { name: string; symbol: string; uri: string }) {
  const P = TOKEN_PROGRAM_ID;
  const lamports = await c.getMinimumBalanceForRentExemption(MINT_SIZE);
  const ata = getAssociatedTokenAddressSync(mint.publicKey, creator, false, P);
  return new Transaction().add(
    SystemProgram.createAccount({ fromPubkey: creator, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports, programId: P }),
    createInitializeMint2Instruction(mint.publicKey, DECIMALS, creator, null, P),
    createMetadataIx({ mint: mint.publicKey, authority: creator, payer: creator, ...meta }),
    createAssociatedTokenAccountIdempotentInstruction(creator, ata, creator, mint.publicKey, P),
    createMintToInstruction(mint.publicKey, ata, creator, BigInt(SUPPLY.toString()), [], P),
    createSetAuthorityInstruction(mint.publicKey, creator, AuthorityType.MintTokens, null, [], P),
  );
}

/** Step 2: open a Meteora DAMM v2 pool holding the new token, with all liquidity locked forever.
 *  Creator buy: instead of a swap (which would pay the 25% launch fee), the pool opens exactly where it would
 *  sit after that buy: the creator's QBTC goes into the locked liquidity and the bought tokens stay in their wallet.
 *  Same price as the first buyer would pay, with no fee. */
export async function buildPoolTx(c: Connection, mint: PublicKey, creator: PublicKey, positionNft: PublicKey, devBuy = new BN(0)) {
  const amm = new CpAmm(c);
  const q = await quoteInfo(c);
  const usd = await qbtcUsd();
  const priceInQbtc = LAUNCH_MCAP_USD / usd / 1_000_000_000; // QBTC per token
  const start = getSqrtPriceFromPrice(priceInQbtc.toPrecision(12), DECIMALS, q.decimals);
  const liquidityDelta = amm.preparePoolCreationSingleSide({ tokenAAmount: SUPPLY, minSqrtPrice: start, maxSqrtPrice: MAX_SQRT_PRICE, initSqrtPrice: start, collectFeeMode: CollectFeeMode.OnlyB });
  const init = devBuy.gtn(0) ? getNextSqrtPriceFromInput(start, liquidityDelta, devBuy, false) : start;
  const inPool = getAmountAFromLiquidityDeltaForConcentratedLiquidity(init, MAX_SQRT_PRICE, liquidityDelta, 0 /* round up */);
  const { tx, pool, position } = await amm.createCustomPool({
    payer: creator, creator, positionNft,
    tokenAMint: mint, tokenBMint: q.mint, tokenAAmount: SUPPLY, tokenBAmount: devBuy,
    sqrtMinPrice: start, sqrtMaxPrice: MAX_SQRT_PRICE, initSqrtPrice: init, liquidityDelta,
    poolFees: {
      // Starts at 25% and falls to 1% over the first two minutes, so snipers pay the launch fee instead of buyers.
      baseFee: getBaseFeeParams({ baseFeeMode: BaseFeeMode.FeeTimeSchedulerExponential, feeTimeSchedulerParam: { startingFeeBps: 2500, endingFeeBps: 100, numberOfPeriod: 24, totalDuration: 120 } }),
      compoundingFeeBps: 0, padding: 0, dynamicFee: null,
    },
    hasAlphaVault: false, activationType: ActivationType.Timestamp, collectFeeMode: CollectFeeMode.OnlyB, activationPoint: null,
    tokenAProgram: TOKEN_PROGRAM_ID, tokenBProgram: q.program, isLockLiquidity: true,
  });
  return { tx, pool, position, creatorTokens: SUPPLY.sub(inPool), q };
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

/** Step 3: split the locked position in half and hand one half to the team's fee wallet.
 *  With holder rewards, the creator's half goes to the distributor, which shares its fees with holders. */
export async function buildSplitTx(c: Connection, pool: PublicKey, creator: PublicKey, firstNft: PublicKey, secondNft: PublicKey, holders: boolean) {
  const amm = new CpAmm(c);
  const create = await amm.createPosition({ owner: creator, payer: creator, pool, positionNft: secondNft });
  const split = await amm.splitPosition2({
    firstPositionOwner: creator, secondPositionOwner: creator, pool,
    firstPosition: derivePositionAddress(firstNft), firstPositionNftAccount: derivePositionNftAccount(firstNft),
    secondPosition: derivePositionAddress(secondNft), secondPositionNftAccount: derivePositionNftAccount(secondNft),
    numerator: SPLIT_POSITION_DENOMINATOR / 2,
  });
  const dest = getAssociatedTokenAddressSync(secondNft, FEE_WALLET, true, TOKEN_2022_PROGRAM_ID);
  const tx = new Transaction().add(...create.instructions, ...split.instructions).add(
    createAssociatedTokenAccountIdempotentInstruction(creator, dest, FEE_WALLET, secondNft, TOKEN_2022_PROGRAM_ID),
    createTransferCheckedInstruction(derivePositionNftAccount(secondNft), secondNft, dest, creator, 1, 0, [], TOKEN_2022_PROGRAM_ID),
  );
  if (holders) {
    const d = distributor();
    if (!d) throw new Error('Holder rewards aren’t switched on yet. Choose creator fee for now.');
    const dd = getAssociatedTokenAddressSync(firstNft, d.publicKey, true, TOKEN_2022_PROGRAM_ID);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(creator, dd, d.publicKey, firstNft, TOKEN_2022_PROGRAM_ID),
      createTransferCheckedInstruction(derivePositionNftAccount(firstNft), firstNft, dd, creator, 1, 0, [], TOKEN_2022_PROGRAM_ID),
    );
  }
  return tx;
}
