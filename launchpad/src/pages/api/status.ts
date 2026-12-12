import type { NextApiRequest, NextApiResponse } from 'next';
import { POOL_CONFIG_KEY } from '@/lib/server';
import { poolSize } from '@/lib/vanity';
import { NETWORK, QUOTE_MINT } from '@/lib/qbtc';

export default function handler(_: NextApiRequest, res: NextApiResponse) {
  res.status(200).json({ network: NETWORK, config: POOL_CONFIG_KEY || null, quoteMint: QUOTE_MINT, stock: poolSize(), stockUnlocked: !!process.env.VANITY_SECRET, storage: !!process.env.BLOB_READ_WRITE_TOKEN });
}
