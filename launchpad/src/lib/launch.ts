import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  AuthorityType, ExtensionType, LENGTH_SIZE, TOKEN_2022_PROGRAM_ID, TYPE_SIZE,
  createAssociatedTokenAccountIdempotentInstruction, createInitializeMetadataPointerInstruction, createInitializeMint2Instruction,
  createMintToInstruction, createSetAuthorityInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, getMint, getMintLen,
} from '@solana/spl-token';
import { createInitializeInstruction, createUpdateAuthorityInstruction, pack } from '@solana/spl-token-metadata';
import BN from 'bn.js';
import {
  ActivationType, BaseFeeMode, CollectFeeMode, CpAmm, MAX_SQRT_PRICE, SPLIT_POSITION_DENOMINATOR,
  derivePositionAddress, derivePositionNftAccount, getBaseFeeParams, getSqrtPriceFromPrice,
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

/** Step 1: create the token with on-chain metadata, mint the whole supply to the creator, then remove every authority. */
export async function buildMintTx(c: Connection, mint: Keypair, creator: PublicKey, meta: { name: string; symbol: string; uri: string }) {
  const metadata = { mint: mint.publicKey, name: meta.name, symbol: meta.symbol, uri: meta.uri, additionalMetadata: [] as [string, string][], updateAuthority: creator };
  const mintLen = getMintLen([ExtensionType.MetadataPointer]);
  const metaLen = TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
  const lamports = await c.getMinimumBalanceForRentExemption(mintLen + metaLen);
  const ata = getAssociatedTokenAddressSync(mint.publicKey, creator, false, TOKEN_2022_PROGRAM_ID);
  const P = TOKEN_2022_PROGRAM_ID;
  return new Transaction().add(
    SystemProgram.createAccount({ fromPubkey: creator, newAccountPubkey: mint.publicKey, space: mintLen, lamports, programId: P }),
    createInitializeMetadataPointerInstruction(mint.publicKey, null, mint.publicKey, P),
    createInitializeMint2Instruction(mint.publicKey, DECIMALS, creator, null, P),
    createInitializeInstruction({ programId: P, metadata: mint.publicKey, updateAuthority: creator, mint: mint.publicKey, mintAuthority: creator, name: meta.name, symbol: meta.symbol, uri: meta.uri }),
    createUpdateAuthorityInstruction({ programId: P, metadata: mint.publicKey, oldAuthority: creator, newAuthority: null }),
    createAssociatedTokenAccountIdempotentInstruction(creator, ata, creator, mint.publicKey, P),
    createMintToInstruction(mint.publicKey, ata, creator, BigInt(SUPPLY.toString()), [], P),
    createSetAuthorityInstruction(mint.publicKey, creator, AuthorityType.MintTokens, null, [], P),
  );
}

/** Step 2: open a Meteora DAMM v2 pool holding only the new token, with all liquidity locked forever. */
export async function buildPoolTx(c: Connection, mint: PublicKey, creator: PublicKey, positionNft: PublicKey) {
  const amm = new CpAmm(c);
  const q = await quoteInfo(c);
  const usd = await qbtcUsd();
  const priceInQbtc = LAUNCH_MCAP_USD / usd / 1_000_000_000; // QBTC per token
  const init = getSqrtPriceFromPrice(priceInQbtc.toPrecision(12), DECIMALS, q.decimals);
  const liquidityDelta = amm.preparePoolCreationSingleSide({ tokenAAmount: SUPPLY, minSqrtPrice: init, maxSqrtPrice: MAX_SQRT_PRICE, initSqrtPrice: init, collectFeeMode: CollectFeeMode.OnlyB });
  const { tx, pool, position } = await amm.createCustomPool({
    payer: creator, creator, positionNft,
    tokenAMint: mint, tokenBMint: q.mint, tokenAAmount: SUPPLY, tokenBAmount: new BN(0),
    sqrtMinPrice: init, sqrtMaxPrice: MAX_SQRT_PRICE, initSqrtPrice: init, liquidityDelta,
    poolFees: {
      // Starts at 25% and falls to 1% over the first two minutes, so snipers pay the launch fee instead of buyers.
      baseFee: getBaseFeeParams({ baseFeeMode: BaseFeeMode.FeeTimeSchedulerExponential, feeTimeSchedulerParam: { startingFeeBps: 2500, endingFeeBps: 100, numberOfPeriod: 24, totalDuration: 120 } }),
      compoundingFeeBps: 0, padding: 0, dynamicFee: null,
    },
    hasAlphaVault: false, activationType: ActivationType.Timestamp, collectFeeMode: CollectFeeMode.OnlyB, activationPoint: null,
    tokenAProgram: TOKEN_2022_PROGRAM_ID, tokenBProgram: q.program, isLockLiquidity: true,
  });
  return { tx, pool, position };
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
