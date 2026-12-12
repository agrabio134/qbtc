import type { NextApiRequest, NextApiResponse } from 'next';
import { readMint } from '@/lib/plan';
import { connection, dbc, pk, POOL_CONFIG_KEY } from '@/lib/server';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const c = connection();
    const cfgKey = pk(req.query.config || POOL_CONFIG_KEY, 'Launchpad settings');
    const client = dbc(c);
    const cfg = await client.state.getPoolConfig(cfgKey);
    if (!cfg) throw new Error('No launchpad settings found at that address');
    const dec = (await readMint(c, cfg.quoteMint)).decimals;
    const rows = await client.state.getPoolsFeesByConfig(cfgKey);
    const pools = rows
      .map((r) => ({ pool: r.poolAddress.toBase58(), quote: Number(r.partnerQuoteFee.toString()) / 10 ** dec, total: Number(r.totalTradingQuoteFee.toString()) / 10 ** dec }))
      .sort((a, b) => b.quote - a.quote);
    // Only say whether the connected wallet may claim; the fee wallet itself is never sent to the browser.
    const canClaim = !!req.query.wallet && cfg.feeClaimer.toBase58() === String(req.query.wallet);
    res.status(200).json({ pools, unclaimed: pools.reduce((s, p) => s + p.quote, 0), canClaim });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t read fees' });
  }
}
