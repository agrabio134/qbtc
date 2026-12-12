import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAdmin } from '@/lib/admin';
import { connection } from '@/lib/server';
import { claimTeamFees } from '@/lib/launch';

export const config = { maxDuration: 300 };
let last = 0;

// One click: claims every launch's team fees and pays each team wallet its share in the same transaction.
// Admin wallets only; a short cooldown stops double clicks.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  if (Date.now() - last < 60_000) return res.status(429).json({ error: 'A claim just ran. Try again in a few seconds.' });
  last = Date.now();
  try {
    res.status(200).json(await claimTeamFees(connection()));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t claim' });
  }
}
