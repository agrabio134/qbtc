import type { NextApiRequest, NextApiResponse } from 'next';
import { store, storageReady } from '@/lib/storage';
import { b64, connection, dbc, finishTx, pk, POOL_CONFIG_KEY } from '@/lib/server';
import { pickMint } from '@/lib/vanity';

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const url = (v: unknown) => {
  const s = clean(v, 200);
  if (!s) return '';
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch {
    return '';
  }
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    if (!storageReady()) throw new Error('Image storage isn’t connected yet. The team needs to finish setup.');
    if (!POOL_CONFIG_KEY) throw new Error('The launchpad isn’t set up yet. The team needs to finish its settings.');
    const b = req.body || {};
    const name = clean(b.name, 32);
    const symbol = clean(b.symbol, 10).toUpperCase().replace(/^\$/, '');
    const wallet = pk(b.wallet, 'Wallet');
    if (name.length < 2) throw new Error('Give your token a name of at least 2 characters');
    if (!/^[A-Z0-9]{1,10}$/.test(symbol)) throw new Error('Ticker can use letters and numbers only, up to 10');
    const m = String(b.image || '').match(/^data:(image\/(png|jpeg|gif|webp));base64,(.+)$/);
    if (!m) throw new Error('Add a PNG, JPG, GIF or WebP image');
    const img = Buffer.from(m[3], 'base64');
    if (img.length > 2_500_000) throw new Error('Image is too big. Keep it under 2.5 MB');

    const c = connection();
    const mint = await pickMint(c);
    const id = mint.publicKey.toBase58();

    const image = await store(`images/${id}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`, img, m[1]);
    const links = { website: url(b.website), twitter: url(b.twitter), telegram: url(b.telegram) };
    const meta = {
      name, symbol, image,
      description: clean(b.description, 600),
      ...Object.fromEntries(Object.entries(links).filter(([, v]) => v)),
      extensions: Object.fromEntries(Object.entries(links).filter(([, v]) => v)),
      createdOn: 'QBTC Launch',
    };
    const uri = await store(`metadata/${id}.json`, JSON.stringify(meta), 'application/json');

    const tx = await dbc(c).creator.createPool({
      config: pk(POOL_CONFIG_KEY, 'Launchpad settings'),
      baseMint: mint.publicKey, name, symbol, uri,
      payer: wallet, poolCreator: wallet,
    });
    await finishTx(c, tx, wallet);
    tx.partialSign(mint); // the QBTC address signs here, so its key never leaves the server
    res.status(200).json({ tx: b64(tx), mint: id });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Something went wrong' });
  }
}
