import { getMint } from '@solana/spl-token';
import type { Mint } from '@solana/spl-token';
import { Connection, PublicKey } from '@solana/web3.js';
import { buildSettings } from './curve';
import { QUOTE_MINT } from './qbtc';

// Server only. Fees go here; never sent to the browser.
export const FEE_WALLET = new PublicKey(process.env.FEE_WALLET || 'iDZNUxAXmm96YCe23CcgdggyFsRfYzQ8ncm74ANkpsT');

const FEE_BPS = 100; // 1% per trade, taken in QBTC
const CREATOR_PCT = 0; // all of the launchpad's share goes to the team
const MAX_SHARE = 0.05; // one graduation may need at most 5% of all QBTC
const MIN_RAISE_USD = 750; // Meteora's floor for a non-SOL pairing

async function qbtcPrice(mint: string): Promise<number> {
  const r = await fetch(`https://lite-api.jup.ag/price/v3?ids=${mint}`);
  const j = await r.json();
  const p = Number(j?.[mint]?.usdPrice);
  if (!(p > 0)) throw new Error('Couldn’t read the QBTC price from Jupiter. Try again in a minute.');
  return p;
}

/** Reads a mint whether it uses the classic token program or Token-2022 (newer pump.fun coins do). */
export async function readMint(c: Connection, mint: PublicKey): Promise<Mint> {
  const acc = await c.getAccountInfo(mint);
  if (!acc) throw new Error(`Token ${mint.toBase58()} wasn’t found on this network`);
  return getMint(c, mint, 'confirmed', acc.owner);
}

/** Works out every launchpad number from QBTC's live price and supply. */
export async function autoPlan(c: Connection) {
  const mint = new PublicKey(QUOTE_MINT);
  const [price, info] = await Promise.all([qbtcPrice(QUOTE_MINT), readMint(c, mint)]);
  const decimals = info.decimals, supply = Number(info.supply) / 10 ** decimals;
  let gradUsd = 40000;
  const build = (g: number) => buildSettings({ quoteUsd: price, startUsd: g / 10, gradUsd: g, feeBps: FEE_BPS, creatorPct: CREATOR_PCT, quoteDecimals: decimals });
  let params = build(gradUsd);
  let raise = Number(params.migrationQuoteThreshold.toString()) / 10 ** decimals;
  if (raise > supply * MAX_SHARE) {
    gradUsd = Math.floor((gradUsd * (supply * MAX_SHARE)) / raise);
    params = build(gradUsd);
    raise = Number(params.migrationQuoteThreshold.toString()) / 10 ** decimals;
  }
  const raiseUsd = raise * price;
  if (raiseUsd < MIN_RAISE_USD)
    throw new Error(`QBTC’s market is too small for now: graduation would raise only $${raiseUsd.toFixed(0)}, below Meteora’s $750 minimum.`);
  return {
    params, quoteMint: mint,
    summary: { price, startUsd: gradUsd / 10, gradUsd, raise, raiseUsd, sharePct: (raise / supply) * 100, feePct: FEE_BPS / 100 },
  };
}
