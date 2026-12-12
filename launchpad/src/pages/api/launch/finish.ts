import type { NextApiRequest, NextApiResponse } from 'next';
import { connection, pk } from '@/lib/server';
import { finishLaunch } from '@/lib/launch';
import { SUFFIX } from '@/lib/qbtc';

export const config = { maxDuration: 120 };

// Opens the locked pool and splits the fees after the creator's transaction lands. Safe to call more than once:
// every step checks the chain first, and all the details come from the token's own metadata, not from the caller.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const mint = pk(req.body?.mint, 'Token');
    if (!mint.toBase58().endsWith(SUFFIX)) throw new Error('Only tokens launched here can be finished here');
    res.status(200).json(await finishLaunch(connection(), mint));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t finish the launch' });
  }
}
