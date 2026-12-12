import Link from 'next/link';
import { useEffect, useState } from 'react';
import { QBTC_MINT } from '@/lib/qbtc';
import { QbtcMark } from './QbtcMark';

type Tok = { mint: string; name: string; symbol: string; image: string; mcap?: number; change?: number; liquidity?: number };
const usd = (n?: number) => (n == null ? '–' : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);

/** QBTC itself, pinned above everything launched here. */
function PinnedQbtc() {
  const [a, setA] = useState<any>(null);
  useEffect(() => {
    fetch(`https://datapi.jup.ag/v1/pools?assetIds=${QBTC_MINT}`).then((x) => x.json()).then((j) => setA(j.pools?.[0]?.baseAsset || null)).catch(() => {});
  }, []);
  const change = a?.stats24h?.priceChange as number | undefined;
  return (
    <Link href={`/token/${QBTC_MINT}`} className="glass mb-4 flex min-w-0 items-center gap-4 rounded-lg border border-primary/60 p-4 transition-colors hover:border-primary">
      <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-900">
        {a?.icon ? <img src={a.icon} alt="" className="h-full w-full object-cover" /> : <QbtcMark size={48} rings />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-lg font-semibold">Quantum Bitcoin</span>
          <span className="rounded border border-primary/60 px-1.5 py-0.5 text-[11px] text-primary"><span className="iconify ph--push-pin-fill mr-1 h-3 w-3 align-[-1px]" />Pinned</span>
        </span>
        <span className="font-plex block text-xs text-neutral-400">$QBTC · the token every launch here pairs with</span>
        <span className="mt-1 flex items-center gap-3 text-sm">
          <span>{usd(a?.mcap)} <span className="text-xs text-neutral-500">mcap</span></span>
          {change != null && <span className={change >= 0 ? 'text-emerald' : 'text-rose'}>{change >= 0 ? '+' : ''}{change.toFixed(1)}%</span>}
        </span>
      </span>
      <span className="hidden shrink-0 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-black sm:block">Trade QBTC</span>
    </Link>
  );
}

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
      // Market cap and liquidity straight from each token's pool, so new tokens show numbers before any indexer.
      const chain: any[] = await Promise.all(toks.map((t) => fetch(`/api/token/${t.mint}`).then((x) => (x.ok ? x.json() : {})).catch(() => ({}))));
      const ids = toks.map((t) => `assetIds=${t.mint}`).join('&');
      const j = await fetch(`https://datapi.jup.ag/v1/pools?${ids}`).then((x) => x.json()).catch(() => ({ pools: [] }));
      const by: Record<string, any> = {};
      for (const p of j.pools || []) by[p.baseAsset?.id] = p.baseAsset;
      if (live) setList(toks.map((t, i) => ({ ...t, image: t.image || by[t.mint]?.icon || '', mcap: chain[i]?.mcapUsd ?? by[t.mint]?.mcap, liquidity: chain[i]?.liquidityUsd ?? by[t.mint]?.liquidity, change: by[t.mint]?.stats24h?.priceChange })).sort((a, b) => (b.mcap || 0) - (a.mcap || 0)));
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
      <PinnedQbtc />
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
