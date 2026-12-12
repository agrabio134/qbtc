import type { NextApiRequest, NextApiResponse } from 'next';
import { getMint } from '@solana/spl-token';
import { CpAmm, deriveCustomizablePoolAddress, getPriceFromSqrtPrice } from '@meteora-ag/cp-amm-sdk';
import { connection, pk } from '@/lib/server';
import { qbtcUsd, quoteInfo } from '@/lib/launch';

// Live numbers for a launched token, read straight from the chain, so the page works before any indexer has caught up.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const mint = pk(req.query.mint, 'Token');
    const c = connection();
    const acc = await c.getAccountInfo(mint);
    if (!acc) throw new Error('Token not found');
    const [m, q, usd] = await Promise.all([getMint(c, mint, 'confirmed', acc.owner), quoteInfo(c), qbtcUsd()]);
    const supply = Number(m.supply) / 10 ** m.decimals;
    const pool = deriveCustomizablePoolAddress(mint, q.mint);
    const out: Record<string, unknown> = {
      mint: mint.toBase58(), pool: pool.toBase58(), supply,
      mintAuthorityDisabled: !m.mintAuthority, freezeAuthorityDisabled: !m.freezeAuthority,
    };
    if (await c.getAccountInfo(pool)) {
      const s = await new CpAmm(c).fetchPoolState(pool);
      const priceQbtc = Number(getPriceFromSqrtPrice(s.sqrtPrice, m.decimals, q.decimals).toString());
      const [a, b] = await Promise.all([s.tokenAVault, s.tokenBVault].map((v) => c.getTokenAccountBalance(v).then((r) => Number(r.value.uiAmount || 0)).catch(() => 0)));
      const priceUsd = priceQbtc * usd;
      Object.assign(out, {
        priceQbtc, priceUsd, mcapUsd: priceUsd * supply,
        liquidityUsd: a * priceUsd + b * usd,
        // Every pool here is created with all of its liquidity permanently locked.
        lockedPct: s.liquidity.isZero() ? 0 : Number(s.permanentLockLiquidity.muln(10000).div(s.liquidity).toString()) / 100,
      });
    }
    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
    res.status(200).json(out);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t read the token' });
  }
}
