import type { NextApiRequest, NextApiResponse } from 'next';
import { getMint } from '@solana/spl-token';
import { connection, pk } from '@/lib/server';
import { QUOTE_MINT } from '@/lib/qbtc';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const mint = pk(req.query.mint || QUOTE_MINT, 'Quote token');
    const info = await getMint(connection(), mint);
    res.status(200).json({ mint: mint.toBase58(), decimals: info.decimals, supply: Number(info.supply) / 10 ** info.decimals });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : 'Couldn’t read that token' });
  }
}
