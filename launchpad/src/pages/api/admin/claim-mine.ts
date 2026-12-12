import type { NextApiRequest, NextApiResponse } from 'next';
import { PublicKey } from '@solana/web3.js';
import { requireAdmin } from '@/lib/admin';
import { b64, connection } from '@/lib/server';
import { buildOwnerClaimTx } from '@/lib/launch';

// Builds one transaction for the signed-in wallet to claim the fees on positions it holds itself.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).end();
  const admin = requireAdmin(req, res);
  if (!admin) return;
  try {
    const r = await buildOwnerClaimTx(connection(), new PublicKey(admin));
    if (!r.included) throw new Error('Nothing to claim in this wallet');
    res.status(200).json({ tx: b64(r.tx), qbtc: r.qbtc, remaining: r.remaining });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t build the claim' });
  }
}
