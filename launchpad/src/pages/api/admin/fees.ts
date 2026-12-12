import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAdmin } from '@/lib/admin';
import { connection } from '@/lib/server';
import { teamPositions, walletPositions } from '@/lib/launch';
import { PublicKey } from '@solana/web3.js';

// The team's half of every launch and what it has earned. Fee wallet address is never returned.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  try {
    const c = connection();
    // Fee positions the signed-in wallet holds itself, like the old fee wallet's halves of earlier launches.
    const own = (await walletPositions(c, new PublicKey(admin))).map((p) => ({ position: p.position.toBase58(), mint: p.pool.tokenAMint.toBase58(), qbtc: p.qbtc }));
    const rows = (await teamPositions(c)).map((p) => ({
      position: p.position.toBase58(), pool: p.positionState.pool.toBase58(), mint: p.pool.tokenAMint.toBase58(), qbtc: p.qbtc,
    }));
    rows.sort((a, b) => b.qbtc - a.qbtc);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ positions: rows, unclaimed: rows.reduce((s, r) => s + r.qbtc, 0), own, ownUnclaimed: own.reduce((s, r) => s + r.qbtc, 0) });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t read fees' });
  }
}
