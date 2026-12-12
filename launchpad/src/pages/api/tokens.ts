import type { NextApiRequest, NextApiResponse } from 'next';
import { PublicKey } from '@solana/web3.js';
import { getTokenMetadata, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { connection } from '@/lib/server';
import { stockAddresses } from '@/lib/vanity';

type Tok = { mint: string; name: string; symbol: string; image: string };
let cache: { at: number; list: Tok[] } | null = null;

// Every token launched here: the stocked QBTC addresses that now exist on chain.
export default async function handler(_: NextApiRequest, res: NextApiResponse) {
  try {
    if (!cache || Date.now() - cache.at > 30_000) {
      const c = connection();
      const all = stockAddresses().map((a) => new PublicKey(a));
      const live: PublicKey[] = [];
      for (let i = 0; i < all.length; i += 100) {
        const infos = await c.getMultipleAccountsInfo(all.slice(i, i + 100));
        infos.forEach((inf, n) => inf && inf.owner.equals(TOKEN_2022_PROGRAM_ID) && live.push(all[i + n]));
      }
      const list = await Promise.all(live.map(async (m) => {
        const md = await getTokenMetadata(c, m).catch(() => null);
        let image = '';
        if (md?.uri) image = String((await fetch(md.uri).then((r) => r.json()).catch(() => ({}))).image || '');
        return { mint: m.toBase58(), name: md?.name || 'Unnamed', symbol: md?.symbol || '', image };
      }));
      cache = { at: Date.now(), list };
    }
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
    res.status(200).json({ tokens: cache.list });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t list tokens' });
  }
}
