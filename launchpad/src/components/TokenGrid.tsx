import Link from 'next/link';
import { useEffect, useState } from 'react';

type Tok = { mint: string; name: string; symbol: string; image: string; mcap?: number; change?: number; liquidity?: number };
const usd = (n?: number) => (n == null ? '–' : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);

/** Every token launched here, newest stats from Jupiter. */
export function TokenGrid() {
  const [list, setList] = useState<Tok[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    let live = true;
    (async () => {
      const r = await fetch('/api/tokens').then((x) => x.json()).catch(() => ({ tokens: [] }));
      const toks: Tok[] = r.tokens || [];
      if (live) setList(toks);
      if (!toks.length) return;
      const ids = toks.map((t) => `assetIds=${t.mint}`).join('&');
      const j = await fetch(`https://datapi.jup.ag/v1/pools?${ids}`).then((x) => x.json()).catch(() => ({ pools: [] }));
      const by: Record<string, any> = {};
      for (const p of j.pools || []) by[p.baseAsset?.id] = p.baseAsset;
      if (live) setList(toks.map((t) => ({ ...t, image: t.image || by[t.mint]?.icon || '', mcap: by[t.mint]?.mcap, liquidity: by[t.mint]?.liquidity, change: by[t.mint]?.stats24h?.priceChange })).sort((a, b) => (b.mcap || 0) - (a.mcap || 0)));
    })();
    return () => { live = false; };
  }, []);

  const shown = (list || []).filter((t) => !q || `${t.name} ${t.symbol} ${t.mint}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl md:text-2xl">Launched here</h2>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ticker or address" aria-label="Search tokens"
          className="w-full rounded-md border border-neutral-750 bg-black px-3 py-2 text-base focus:border-primary focus:outline-none sm:w-72" />
      </div>
      {list === null ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-neutral-925" />)}</div>
      ) : shown.length === 0 ? (
        <p className="py-16 text-center text-neutral-400">{list.length ? 'No token matches that search.' : 'No tokens yet. Be the first to launch one.'}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((t) => (
            <Link key={t.mint} href={`/token/${t.mint}`} className="flex min-w-0 items-center gap-3 rounded-lg border border-neutral-850 bg-neutral-950 p-3 transition-colors hover:border-primary">
              <span className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-neutral-850">{t.image && <img src={t.image} alt="" className="h-full w-full object-cover" loading="lazy" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{t.name}</span>
                <span className="font-plex block text-xs text-neutral-400">${t.symbol} · …{t.mint.slice(-8, -4)}<span className="text-primary">QBTC</span></span>
                <span className="mt-1 flex items-center gap-3 text-sm">
                  <span>{usd(t.mcap)} <span className="text-xs text-neutral-500">mcap</span></span>
                  {t.change != null && <span className={t.change >= 0 ? 'text-emerald' : 'text-rose'}>{t.change >= 0 ? '+' : ''}{t.change.toFixed(1)}%</span>}
                </span>
              </span>
              <span className="iconify ph--lock-key-fill h-4 w-4 shrink-0 text-emerald" aria-label="Liquidity locked" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
