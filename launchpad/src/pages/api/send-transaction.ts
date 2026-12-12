import type { NextApiRequest, NextApiResponse } from 'next';
import { Transaction } from '@solana/web3.js';
import { connection } from '@/lib/server';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const raw = String(req.body?.signedTransaction || '');
    if (!raw) throw new Error('Missing signed transaction');
    const c = connection();
    const tx = Transaction.from(Buffer.from(raw, 'base64'));
    const signature = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 5 });
    const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash();
    const r = await c.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed');
    if (r.value.err) throw new Error('The network rejected the transaction: ' + JSON.stringify(r.value.err));
    res.status(200).json({ success: true, signature });
  } catch (e) {
    const msg = e instanceof Error ? e.message || e.name : 'Unknown error';
    res.status(400).json({ error: /insufficient|0x1\b/i.test(msg) ? 'Your wallet doesn’t have enough SOL to pay the network fee.' : msg });
  }
}
