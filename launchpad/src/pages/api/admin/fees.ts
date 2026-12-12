import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAdmin } from '@/lib/admin';
import { connection } from '@/lib/server';
import { teamPositions } from '@/lib/launch';

// The team's half of every launch and what it has earned. Fee wallet address is never returned.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requireAdmin(req, res)) return;
  try {
    const rows = (await teamPositions(connection())).map((p) => ({
      position: p.position.toBase58(), pool: p.positionState.pool.toBase58(), mint: p.pool.tokenAMint.toBase58(), qbtc: p.qbtc,
    }));
    rows.sort((a, b) => b.qbtc - a.qbtc);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ positions: rows, unclaimed: rows.reduce((s, r) => s + r.qbtc, 0) });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t read fees' });
  }
}
