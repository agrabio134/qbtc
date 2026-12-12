import type { NextApiRequest, NextApiResponse } from 'next';
import { connection } from '@/lib/server';
import { claimTeamFees } from '@/lib/launch';

export const config = { maxDuration: 300 };
let last = 0;

// One click: claims every launch's team fees and sends the QBTC to the team's fee wallet.
// Anyone pressing it can only send the team its own fees, so it needs no wallet; a short cooldown stops spam.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (Date.now() - last < 30_000) return res.status(429).json({ error: 'A claim just ran. Try again in a few seconds.' });
  last = Date.now();
  try {
    res.status(200).json(await claimTeamFees(connection()));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t claim' });
  }
}
