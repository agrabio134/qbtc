import type { NextApiRequest, NextApiResponse } from 'next';
import { connection } from '@/lib/server';
import { claimTeamFees } from '@/lib/launch';

export const config = { maxDuration: 300 };
let last = 0;

// Hourly auto-claim (called by a GitHub schedule): claims team fees only where there's something worth claiming,
// and pays every team wallet its share in the same transaction. Safe to expose: it can only pay the team.
export default async function handler(_: NextApiRequest, res: NextApiResponse) {
  if (Date.now() - last < 10 * 60_000) return res.status(200).json({ skipped: 'ran recently' });
  last = Date.now();
  try {
    res.status(200).json(await claimTeamFees(connection(), 0.25)); // skip pools with under $0.25 of fees
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t claim' });
  }
}
