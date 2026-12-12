import type { NextApiRequest, NextApiResponse } from 'next';
import { adminFrom, checkSignIn, setSession } from '@/lib/admin';

// GET: am I signed in? POST: sign in with a wallet-signed message (no transaction, nothing is spent).
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') return res.status(200).json({ admin: !!adminFrom(req) });
  if (req.method !== 'POST') return res.status(405).end();
  const { wallet, ts, signature } = req.body || {};
  const err = checkSignIn(String(wallet || ''), Number(ts), String(signature || ''));
  if (err) return res.status(403).json({ error: err });
  setSession(res, String(wallet));
  res.status(200).json({ admin: true });
}
