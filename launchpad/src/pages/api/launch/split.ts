import type { NextApiRequest, NextApiResponse } from 'next';
import { b64, connection, finishTx, pk } from '@/lib/server';
import { buildSplitTx } from '@/lib/launch';

// Step 3 of 3: split the locked position 50/50 and send one half to the team.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const wallet = pk(req.body?.wallet, 'Wallet'), pool = pk(req.body?.pool, 'Pool');
    const first = pk(req.body?.firstNft, 'Position'), second = pk(req.body?.secondNft, 'Position');
    const c = connection();
    const tx = await buildSplitTx(c, pool, wallet, first, second, req.body?.feeMode === 'holders');
    await finishTx(c, tx, wallet);
    res.status(200).json({ tx: b64(tx) });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t build the split' });
  }
}
