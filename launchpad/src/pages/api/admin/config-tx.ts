import type { NextApiRequest, NextApiResponse } from 'next';
import { Keypair } from '@solana/web3.js';
import { b64, connection, dbc, finishTx, pk } from '@/lib/server';
import { autoPlan, FEE_WALLET } from '@/lib/plan';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const wallet = pk(req.body?.wallet, 'Wallet');
    const c = connection();
    const { params, quoteMint, summary } = await autoPlan(c);
    const config = Keypair.generate();
    const tx = await dbc(c).partner.createConfig2({
      ...params, config: config.publicKey, feeClaimer: FEE_WALLET, leftoverReceiver: FEE_WALLET, quoteMint, payer: wallet,
    });
    await finishTx(c, tx, wallet);
    tx.partialSign(config);
    res.status(200).json({ tx: b64(tx), config: config.publicKey.toBase58(), summary });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t build the settings' });
  }
}
