import type { NextApiRequest, NextApiResponse } from 'next';
import { Keypair } from '@solana/web3.js';
import { getMint } from '@solana/spl-token';
import { b64, connection, dbc, finishTx, pk } from '@/lib/server';
import { buildSettings } from '@/lib/curve';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const b = req.body || {};
    const wallet = pk(b.wallet, 'Wallet');
    const feeWallet = pk(b.feeWallet, 'Fee wallet');
    const quoteMint = pk(b.quoteMint, 'Quote token');
    const c = connection();
    const q = await getMint(c, quoteMint);
    const params = buildSettings({
      quoteUsd: Number(b.quoteUsd), startUsd: Number(b.startUsd), gradUsd: Number(b.gradUsd),
      feeBps: Math.round(Number(b.feePct) * 100), creatorPct: Math.round(Number(b.creatorPct)), quoteDecimals: q.decimals,
    });
    const config = Keypair.generate();
    const tx = await dbc(c).partner.createConfig2({
      ...params, config: config.publicKey, feeClaimer: feeWallet, leftoverReceiver: feeWallet, quoteMint, payer: wallet,
    });
    await finishTx(c, tx, wallet);
    tx.partialSign(config);
    const raise = Number(params.migrationQuoteThreshold.toString()) / 10 ** q.decimals;
    res.status(200).json({ tx: b64(tx), config: config.publicKey.toBase58(), raise });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : 'Couldn’t build the settings' });
  }
}
