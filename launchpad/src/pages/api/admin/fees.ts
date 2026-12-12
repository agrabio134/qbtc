import type { NextApiRequest, NextApiResponse } from 'next';
import { CpAmm, getUnClaimLpFee } from '@meteora-ag/cp-amm-sdk';
import { connection } from '@/lib/server';
import { FEE_WALLET, quoteInfo } from '@/lib/launch';

// The team's half of every launch: locked positions held by the fee wallet. The wallet itself is never returned.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const c = connection();
    const amm = new CpAmm(c);
    const q = await quoteInfo(c);
    const positions = await amm.getPositionsByUser(FEE_WALLET);
    const rows = await Promise.all(positions.map(async (p) => {
      const pool = await amm.fetchPoolState(p.positionState.pool);
      const fee = getUnClaimLpFee(pool, p.positionState);
      return { position: p.position.toBase58(), pool: p.positionState.pool.toBase58(), mint: pool.tokenAMint.toBase58(), qbtc: Number(fee.feeTokenB.toString()) / 10 ** q.decimals };
    }));
    rows.sort((a, b) => b.qbtc - a.qbtc);
    res.status(200).json({ positions: rows, unclaimed: rows.reduce((s, r) => s + r.qbtc, 0), canClaim: String(req.query.wallet || '') === FEE_WALLET.toBase58() });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t read fees' });
  }
}
