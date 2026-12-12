import type { NextApiRequest, NextApiResponse } from 'next';
import { b64, connection, finishTx, pk } from '@/lib/server';
import { pickMint } from '@/lib/vanity';
import { store, storageReady } from '@/lib/storage';
import { buildMintTx, buildPoolTx, buildSplitTx, devBuyAmount } from '@/lib/launch';

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };
const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const url = (v: unknown) => {
  const s = clean(v, 200);
  if (!s) return '';
  try { const u = new URL(s.startsWith('http') ? s : `https://${s}`); return /^https?:$/.test(u.protocol) ? u.toString() : ''; } catch { return ''; }
};

// Builds the whole launch at once (create token, open locked pool, split fees) so the wallet approves everything in one prompt.
// It's three transactions because a single Solana transaction can't hold all of it.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    if (!storageReady()) throw new Error('Image storage isn’t connected yet. The team needs to finish setup.');
    const b = req.body || {};
    const name = clean(b.name, 32), symbol = clean(b.symbol, 10).toUpperCase().replace(/^\$/, '');
    const wallet = pk(b.wallet, 'Wallet');
    const firstNft = pk(b.firstNft, 'Position'), secondNft = pk(b.secondNft, 'Position');
    if (name.length < 2) throw new Error('Give your token a name of at least 2 characters');
    if (!/^[A-Z0-9]{1,10}$/.test(symbol)) throw new Error('Ticker can use letters and numbers only, up to 10');
    const m = String(b.image || '').match(/^data:(image\/(png|jpeg|gif|webp));base64,(.+)$/);
    if (!m) throw new Error('Add a PNG, JPG, GIF or WebP image');
    const img = Buffer.from(m[3], 'base64');
    if (img.length > 2_500_000) throw new Error('Image is too big. Keep it under 2.5 MB');

    const c = connection();
    const devBuy = await devBuyAmount(c, wallet, b.devBuy);
    const mint = await pickMint(c);
    const id = mint.publicKey.toBase58();
    const image = await store(`images/${id}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`, img, m[1]);
    const links = Object.fromEntries(Object.entries({ website: url(b.website), twitter: url(b.twitter), telegram: url(b.telegram) }).filter(([, v]) => v));
    const feeMode = b.feeMode === 'holders' ? 'holders' : 'creator';
    const meta = { name, symbol, image, description: clean(b.description, 600), ...links, extensions: links, createdOn: 'QBTC Launch', qbtcFeeMode: feeMode };
    const uri = await store(`metadata/${id}.json`, JSON.stringify(meta), 'application/json');

    const mintTx = await buildMintTx(c, mint, wallet, { name, symbol, uri });
    const { tx: poolTx, pool } = await buildPoolTx(c, mint.publicKey, wallet, firstNft, devBuy);
    const splitTx = await buildSplitTx(c, pool, wallet, firstNft, secondNft, feeMode === 'holders');
    for (const t of [mintTx, poolTx, splitTx]) await finishTx(c, t, wallet);
    mintTx.partialSign(mint); // the QBTC address signs here, so its key never leaves the server
    res.status(200).json({ txs: [mintTx, poolTx, splitTx].map(b64), mint: id, pool: pool.toBase58() });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Something went wrong' });
  }
}
