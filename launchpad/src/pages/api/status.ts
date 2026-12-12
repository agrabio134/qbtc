import type { NextApiRequest, NextApiResponse } from 'next';
import { poolSize } from '@/lib/vanity';
import { storageReady } from '@/lib/storage';
import { NETWORK, QUOTE_MINT } from '@/lib/qbtc';
import { launcher } from '@/lib/launch';

export default function handler(_: NextApiRequest, res: NextApiResponse) {
  res.status(200).json({ network: NETWORK, quoteMint: QUOTE_MINT, stock: poolSize(), stockUnlocked: !!process.env.VANITY_SECRET, storage: storageReady(), launcher: (() => { try { return launcher().publicKey.toBase58(); } catch { return null; } })() });
}
