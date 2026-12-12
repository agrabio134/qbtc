import type { NextApiRequest, NextApiResponse } from 'next';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { connection, pk } from '@/lib/server';
import { LAUNCH_MCAP_USD, qbtcUsd, quoteInfo } from '@/lib/launch';

// What the launch form needs to preview a creator buy: QBTC price, launch market cap, and the wallet's QBTC.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const c = connection();
    const [usd, q] = await Promise.all([qbtcUsd(), quoteInfo(c)]);
    let balance = 0;
    if (req.query.wallet) {
      const ata = getAssociatedTokenAddressSync(q.mint, pk(req.query.wallet, 'Wallet'), true, q.program);
      balance = await c.getTokenAccountBalance(ata).then((r) => Number(r.value.uiAmount || 0)).catch(() => 0);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ qbtcUsd: usd, launchMcapUsd: LAUNCH_MCAP_USD, balance });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t load launch info' });
  }
}
