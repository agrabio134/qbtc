import type { NextApiRequest, NextApiResponse } from 'next';
import { b64, connection, finishTx, pk } from '@/lib/server';
import { buildPoolTx, devBuyAmount } from '@/lib/launch';
import { SUFFIX } from '@/lib/qbtc';

// Recovery only: rebuilds the pool step if a launch stopped after the token was created.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const wallet = pk(req.body?.wallet, 'Wallet'), mint = pk(req.body?.mint, 'Token'), nft = pk(req.body?.positionNft, 'Position');
    if (!mint.toBase58().endsWith(SUFFIX)) throw new Error('Only tokens launched here can open a pool here');
    const c = connection();
    const { tx, pool } = await buildPoolTx(c, mint, wallet, nft, await devBuyAmount(c, wallet, req.body?.devBuy));
    await finishTx(c, tx, wallet);
    res.status(200).json({ tx: b64(tx), pool: pool.toBase58() });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t build the pool' });
  }
}
