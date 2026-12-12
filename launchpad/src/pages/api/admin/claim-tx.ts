import type { NextApiRequest, NextApiResponse } from 'next';
import BN from 'bn.js';
import { b64, connection, dbc, finishTx, pk } from '@/lib/server';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const wallet = pk(req.body?.wallet, 'Wallet');
    const pool = pk(req.body?.pool, 'Pool');
    const c = connection();
    const max = new BN('18446744073709551615');
    const tx = await dbc(c).partner.claimPartnerTradingFee({ pool, feeClaimer: wallet, payer: wallet, maxBaseAmount: max, maxQuoteAmount: max });
    await finishTx(c, tx, wallet);
    res.status(200).json({ tx: b64(tx) });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t build the claim' });
  }
}
