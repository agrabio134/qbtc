import Head from 'next/head';
import { useEffect, useMemo, useState } from 'react';
import { useUnifiedWalletContext, useWallet } from '@jup-ag/wallet-adapter';
import { toast } from 'sonner';
import Page from '@/components/ui/Page/Page';
import { Button } from '@/components/ui/button';
import { post, signAndSend } from '@/lib/send';
import { DEFAULTS, buildSettings } from '@/lib/curve';
import { FEE_WALLET, NETWORK, QUOTE_MINT, solscan } from '@/lib/qbtc';

const input = 'w-full rounded-md border border-neutral-750 bg-black px-3 py-2.5 text-base focus:border-primary focus:outline-none';
const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
type Status = { network: string; config: string | null; stock: number; stockUnlocked: boolean; storage: boolean };

export default function Admin() {
  const { publicKey, signTransaction } = useWallet();
  const { setShowModal } = useUnifiedWalletContext();
  const wallet = useMemo(() => publicKey?.toBase58(), [publicKey]);
  const [status, setStatus] = useState<Status | null>(null);
  const [quoteMint, setQuoteMint] = useState(QUOTE_MINT);
  const [quote, setQuote] = useState<{ decimals: number; supply: number } | null>(null);
  const [v, setV] = useState({ quoteUsd: '', startUsd: String(DEFAULTS.startUsd), gradUsd: String(DEFAULTS.gradUsd), feePct: '1', creatorPct: '0', feeWallet: FEE_WALLET });
  const [made, setMade] = useState<string>('');
  const [fees, setFees] = useState<{ pools: { pool: string; quote: number }[]; unclaimed: number; feeClaimer: string } | null>(null);
  const [busy, setBusy] = useState('');
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  useEffect(() => { fetch('/api/status').then((r) => r.json()).then(setStatus).catch(() => {}); }, []);
  useEffect(() => {
    setQuote(null);
    fetch(`/api/admin/quote-info?mint=${quoteMint}`).then((r) => r.json()).then((j) => !j.error && setQuote(j)).catch(() => {});
    if (NETWORK === 'mainnet')
      fetch(`https://lite-api.jup.ag/price/v3?ids=${quoteMint}`).then((r) => r.json()).then((j) => { const p = j?.[quoteMint]?.usdPrice; if (p) setV((s) => ({ ...s, quoteUsd: String(p) })); }).catch(() => {});
  }, [quoteMint]);
  useEffect(() => {
    if (!status?.config) return;
    fetch(`/api/admin/fees?config=${status.config}`).then((r) => r.json()).then((j) => !j.error && setFees(j)).catch(() => {});
  }, [status?.config]);

  const q = Number(v.quoteUsd);
  // Exact graduation raise, from Meteora's own curve maths.
  const raiseQ = useMemo(() => {
    try {
      if (!quote) return NaN;
      const s = buildSettings({ quoteUsd: q, startUsd: Number(v.startUsd), gradUsd: Number(v.gradUsd), feeBps: Math.round(Number(v.feePct) * 100), creatorPct: Number(v.creatorPct), quoteDecimals: quote.decimals });
      return Number(s.migrationQuoteThreshold.toString()) / 10 ** quote.decimals;
    } catch { return NaN; }
  }, [q, v.startUsd, v.gradUsd, v.feePct, v.creatorPct, quote]);
  const raiseUsd = raiseQ * q;
  const share = quote && quote.supply ? raiseQ / quote.supply : NaN;

  async function run<T>(label: string, fn: () => Promise<T>) {
    if (!wallet || !signTransaction) { setShowModal(true); return; }
    setBusy(label);
    try { return await fn(); } catch (e) {
      const m = e instanceof Error ? e.message : 'Failed';
      toast.error(/rejected|denied/i.test(m) ? 'Cancelled in your wallet.' : m);
    } finally { setBusy(''); }
  }

  const create = () => run('create', async () => {
    const r = await post('/api/admin/config-tx', { ...v, quoteMint, wallet });
    await signAndSend(r.tx, signTransaction!);
    setMade(r.config);
    toast.success('Launchpad settings created');
  });
  const testToken = () => run('test', async () => {
    const r = await post('/api/admin/test-quote-tx', { wallet });
    await signAndSend(r.tx, signTransaction!);
    setQuoteMint(r.mint);
    toast.success('1,000,000,000 test QBTC sent to your wallet');
  });
  const claim = (pool: string) => run('claim' + pool, async () => {
    const r = await post('/api/admin/claim-tx', { wallet, pool });
    await signAndSend(r.tx, signTransaction!);
    toast.success('Fees claimed to your wallet');
    setFees((f) => f && { ...f, pools: f.pools.map((p) => (p.pool === pool ? { ...p, quote: 0 } : p)) });
  });

  const Row = ({ k, val, ok }: { k: string; val: string; ok: boolean }) => (
    <div className="flex items-center justify-between gap-4 border-t border-neutral-850 py-2.5 text-sm">
      <span className="text-neutral-400">{k}</span>
      <span className={ok ? 'text-emerald' : 'text-amber'}>{val}</span>
    </div>
  );

  return (
    <Page>
      <Head><title>Settings · QBTC Launch</title><meta name="robots" content="noindex" /></Head>
      <main className="mx-auto w-full max-w-5xl px-2 py-6 md:py-10">
        <h1 className="font-display text-3xl md:text-4xl">Launchpad settings</h1>
        <p className="mt-2 max-w-2xl text-neutral-400">For the QBTC team. Every change here is a Solana transaction you approve in your own wallet.</p>

        <section className="mt-8 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
          <h2 className="text-lg font-semibold">Status</h2>
          {status ? (
            <div className="mt-3">
              <Row k="Network" val={status.network} ok={status.network === 'mainnet'} />
              <Row k="Launchpad settings" val={status.config ? status.config : 'Not set yet'} ok={!!status.config} />
              <Row k="QBTC addresses in stock" val={`${status.stock}${status.stockUnlocked ? '' : ' (locked)'}`} ok={status.stock > 0 && status.stockUnlocked} />
              <Row k="Image storage" val={status.storage ? 'Connected' : 'Missing'} ok={status.storage} />
            </div>
          ) : <p className="mt-3 text-sm text-neutral-400">Loading…</p>}
        </section>

        <section className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
            <h2 className="text-lg font-semibold">Create settings</h2>
            <p className="mt-1 text-sm text-neutral-400">Do this once. These rules apply to every token launched here and can’t be edited later; to change them you create new settings.</p>
            {NETWORK === 'devnet' && (
              <div className="mt-4 rounded-md border border-amber/50 bg-amber/10 p-3 text-sm">
                QBTC doesn’t exist on the test network. Make a stand-in first.
                <Button size="sm" variant="secondary" className="ml-3 rounded-md" disabled={!!busy} onClick={testToken}>{busy === 'test' ? 'Working…' : 'Make test QBTC'}</Button>
              </div>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="mb-1.5 block text-sm text-neutral-300" htmlFor="qm">Paired token</label><input id="qm" className={`${input} font-plex text-sm`} value={quoteMint} onChange={(e) => setQuoteMint(e.target.value.trim())} /></div>
              <div><label className="mb-1.5 block text-sm text-neutral-300" htmlFor="qu">QBTC price (USD)</label><input id="qu" className={input} inputMode="decimal" value={v.quoteUsd} onChange={set('quoteUsd')} placeholder="0.00002" /></div>
              <div><label className="mb-1.5 block text-sm text-neutral-300" htmlFor="fp">Trading fee (%)</label><input id="fp" className={input} inputMode="decimal" value={v.feePct} onChange={set('feePct')} /></div>
              <div><label className="mb-1.5 block text-sm text-neutral-300" htmlFor="su">Market cap at launch (USD)</label><input id="su" className={input} inputMode="decimal" value={v.startUsd} onChange={set('startUsd')} /></div>
              <div><label className="mb-1.5 block text-sm text-neutral-300" htmlFor="gu">Market cap at graduation (USD)</label><input id="gu" className={input} inputMode="decimal" value={v.gradUsd} onChange={set('gradUsd')} /></div>
              <div><label className="mb-1.5 block text-sm text-neutral-300" htmlFor="cp">Creator’s share of fees (%)</label><input id="cp" className={input} inputMode="numeric" value={v.creatorPct} onChange={set('creatorPct')} /></div>
              <div><label className="mb-1.5 block text-sm text-neutral-300" htmlFor="fw">Fee wallet</label><input id="fw" className={`${input} font-plex text-sm`} value={v.feeWallet} onChange={set('feeWallet')} /></div>
            </div>
            <Button size="lg" className="mt-6 w-full rounded-md" disabled={!!busy} onClick={create}>{!wallet ? 'Connect wallet' : busy === 'create' ? 'Approve in your wallet…' : 'Create launchpad settings'}</Button>
            {made && (
              <div className="mt-5 rounded-md border border-emerald/60 bg-emerald/10 p-4 text-sm">
                <p className="font-semibold">Settings created</p>
                <p className="font-plex mt-1 break-all">{made}</p>
                <p className="mt-2 text-neutral-300">Send this address to whoever runs the site. It goes in POOL_CONFIG_KEY and NEXT_PUBLIC_POOL_CONFIG_KEY, then the site is redeployed.</p>
                <a className="mt-2 inline-block underline" href={solscan('account', made)} target="_blank" rel="noopener">View on Solscan</a>
              </div>
            )}
          </div>
          <aside className="self-start rounded-lg border border-neutral-850 bg-black p-5 md:p-7">
            <h2 className="text-lg font-semibold">What this means</h2>
            <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2.5 text-sm">
              <dt className="text-neutral-400">Raise to graduate</dt><dd className="text-right">{Number.isFinite(raiseUsd) ? `$${fmt(raiseUsd)}` : "–"}</dd>
              <dt className="text-neutral-400">In QBTC</dt><dd className="font-plex text-right">{fmt(raiseQ)}</dd>
              <dt className="text-neutral-400">Share of all QBTC</dt><dd className={`text-right ${share > 0.05 ? 'text-rose' : ''}`}>{Number.isFinite(share) ? fmt(share * 100, 2) + '%' : '–'}</dd>
              <dt className="text-neutral-400">You get per trade</dt><dd className="text-right">{fmt(Number(v.feePct) * (1 - Number(v.creatorPct) / 100) * 0.8, 2)}% in QBTC</dd>
            </dl>
            {share > 0.05 && <p className="mt-4 text-sm text-rose">Each graduation would need more than 5% of all QBTC. Lower the graduation market cap so tokens can realistically graduate.</p>}
            <p className="mt-4 text-xs text-neutral-500">Meteora keeps 20% of the trading fee as its protocol cut. Graduation needs at least $750 worth of the paired token. Liquidity is locked permanently at graduation.</p>
          </aside>
        </section>

        <section className="mt-6 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold">Fees waiting to be claimed</h2>
            {fees && <span className="font-plex text-primary">{fmt(fees.unclaimed, 2)} QBTC</span>}
          </div>
          {!status?.config ? <p className="mt-2 text-sm text-neutral-400">Appears once the launchpad settings are live.</p> :
            !fees ? <p className="mt-2 text-sm text-neutral-400">Loading…</p> :
            fees.pools.filter((p) => p.quote > 0).length === 0 ? <p className="mt-2 text-sm text-neutral-400">Nothing to claim yet.</p> : (
              <div className="mt-3">
                {fees.pools.filter((p) => p.quote > 0).map((p) => (
                  <div key={p.pool} className="flex items-center justify-between gap-3 border-t border-neutral-850 py-2.5">
                    <a className="font-plex truncate text-sm underline" href={solscan('account', p.pool)} target="_blank" rel="noopener">{p.pool}</a>
                    <span className="font-plex whitespace-nowrap text-sm">{fmt(p.quote, 2)} QBTC</span>
                    <Button size="sm" className="rounded-md" disabled={!!busy || wallet !== fees.feeClaimer} onClick={() => claim(p.pool)}>Claim</Button>
                  </div>
                ))}
                {wallet !== fees.feeClaimer && <p className="mt-2 text-xs text-neutral-500">Connect the fee wallet to claim.</p>}
              </div>
            )}
        </section>
      </main>
    </Page>
  );
}
