import Head from 'next/head';
import { useEffect, useMemo, useState } from 'react';
import { useUnifiedWalletContext, useWallet } from '@jup-ag/wallet-adapter';
import { toast } from 'sonner';
import Page from '@/components/ui/Page/Page';
import { Button } from '@/components/ui/button';
import { post, signAndSend } from '@/lib/send';
import { solscan } from '@/lib/qbtc';

const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
type Status = { network: string; config: string | null; stock: number; stockUnlocked: boolean; storage: boolean };
type Plan = { price: number; startUsd: number; gradUsd: number; raise: number; raiseUsd: number; sharePct: number; feePct: number };

export default function Admin() {
  const { publicKey, signTransaction } = useWallet();
  const { setShowModal } = useUnifiedWalletContext();
  const wallet = useMemo(() => publicKey?.toBase58(), [publicKey]);
  const [status, setStatus] = useState<Status | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planErr, setPlanErr] = useState('');
  const [made, setMade] = useState('');
  const [fees, setFees] = useState<{ pools: { pool: string; quote: number }[]; unclaimed: number; canClaim: boolean } | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => { fetch('/api/status').then((r) => r.json()).then(setStatus).catch(() => {}); }, []);
  useEffect(() => {
    fetch('/api/admin/plan').then((r) => r.json()).then((j) => (j.error ? setPlanErr(j.error) : setPlan(j))).catch(() => setPlanErr('Couldn’t reach the server'));
  }, []);
  useEffect(() => {
    if (!status?.config) return;
    fetch(`/api/admin/fees?config=${status.config}${wallet ? `&wallet=${wallet}` : ''}`).then((r) => r.json()).then((j) => !j.error && setFees(j)).catch(() => {});
  }, [status?.config, wallet]);

  async function run(label: string, fn: () => Promise<void>) {
    if (!wallet || !signTransaction) { setShowModal(true); return; }
    setBusy(label);
    try { await fn(); } catch (e) {
      const m = e instanceof Error ? e.message : 'Failed';
      toast.error(/rejected|denied/i.test(m) ? 'Cancelled in your wallet.' : m);
    } finally { setBusy(''); }
  }
  const create = () => run('create', async () => {
    const r = await post('/api/admin/config-tx', { wallet });
    await signAndSend(r.tx, signTransaction!);
    setMade(r.config);
    toast.success('Launchpad settings created');
  });
  const claim = (pool: string) => run('claim' + pool, async () => {
    const r = await post('/api/admin/claim-tx', { wallet, pool });
    await signAndSend(r.tx, signTransaction!);
    toast.success('Fees claimed');
    setFees((f) => f && { ...f, pools: f.pools.map((p) => (p.pool === pool ? { ...p, quote: 0 } : p)) });
  });

  const Row = ({ k, val, ok }: { k: string; val: string; ok: boolean }) => (
    <div className="flex items-center justify-between gap-4 border-t border-neutral-850 py-2.5 text-sm">
      <span className="text-neutral-400">{k}</span>
      <span className={`min-w-0 truncate ${ok ? 'text-emerald' : 'text-amber'}`}>{val}</span>
    </div>
  );
  const claimable = fees?.pools.filter((p) => p.quote > 0) || [];

  return (
    <Page>
      <Head><title>Settings · QBTC Launch</title><meta name="robots" content="noindex" /></Head>
      <main className="mx-auto w-full max-w-3xl px-2 py-6 md:py-10">
        <h1 className="font-display text-3xl md:text-4xl">Launchpad settings</h1>
        <p className="mt-2 text-neutral-400">For the QBTC team. Each action is a transaction you approve in your own wallet.</p>

        <section className="mt-8 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
          <h2 className="text-lg font-semibold">Status</h2>
          {status ? (
            <div className="mt-3">
              <Row k="Launchpad" val={status.config ? 'Live' : 'Not set up yet'} ok={!!status.config} />
              <Row k="QBTC addresses in stock" val={String(status.stock)} ok={status.stock > 0 && status.stockUnlocked} />
              <Row k="Image upload" val={status.storage ? 'Ready' : 'Storage not connected'} ok={status.storage} />
            </div>
          ) : <p className="mt-3 text-sm text-neutral-400">Loading…</p>}
        </section>

        {!status?.config && (
          <section className="mt-6 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
            <h2 className="text-lg font-semibold">Set up the launchpad</h2>
            <p className="mt-1 text-sm text-neutral-400">Everything is worked out from QBTC’s live price and supply. You only approve one transaction.</p>
            {plan ? (
              <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-sm">
                <dt className="text-neutral-400">Trading fee</dt><dd className="text-right">{plan.feePct}% in QBTC</dd>
                <dt className="text-neutral-400">New token starts at</dt><dd className="text-right">${fmt(plan.startUsd)} market cap</dd>
                <dt className="text-neutral-400">Graduates at</dt><dd className="text-right">${fmt(plan.gradUsd)} market cap</dd>
                <dt className="text-neutral-400">QBTC raised to graduate</dt><dd className="text-right">{fmt(plan.raise)} (${fmt(plan.raiseUsd)})</dd>
              </dl>
            ) : <p className={`mt-4 text-sm ${planErr ? 'text-rose' : 'text-neutral-400'}`}>{planErr || 'Reading QBTC’s price…'}</p>}
            <Button size="lg" className="mt-6 w-full rounded-md" disabled={!!busy || !plan} onClick={create}>
              {!wallet ? 'Connect wallet' : busy === 'create' ? 'Approve in your wallet…' : 'Create launchpad settings'}
            </Button>
            {made && (
              <div className="mt-5 rounded-md border border-emerald/60 bg-emerald/10 p-4 text-sm">
                <p className="font-semibold">Settings created</p>
                <p className="font-plex mt-1 break-all">{made}</p>
                <p className="mt-2 text-neutral-300">Send this address to whoever runs the site so it can be switched on.</p>
                <a className="mt-2 inline-block underline" href={solscan('account', made)} target="_blank" rel="noopener">View on Solscan</a>
              </div>
            )}
          </section>
        )}

        {status?.config && (
          <section className="mt-6 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">Fees to claim</h2>
              {fees && <span className="font-plex text-primary">{fmt(fees.unclaimed, 2)} QBTC</span>}
            </div>
            {!fees ? <p className="mt-2 text-sm text-neutral-400">Loading…</p> : claimable.length === 0 ? <p className="mt-2 text-sm text-neutral-400">Nothing to claim yet.</p> : (
              <div className="mt-3">
                {claimable.map((p) => (
                  <div key={p.pool} className="flex items-center justify-between gap-3 border-t border-neutral-850 py-2.5">
                    <a className="font-plex min-w-0 truncate text-sm underline" href={solscan('account', p.pool)} target="_blank" rel="noopener">{p.pool}</a>
                    <span className="font-plex whitespace-nowrap text-sm">{fmt(p.quote, 2)} QBTC</span>
                    <Button size="sm" className="rounded-md" disabled={!!busy || !fees.canClaim} onClick={() => claim(p.pool)}>Claim</Button>
                  </div>
                ))}
                {!fees.canClaim && <p className="mt-2 text-xs text-neutral-500">Connect the team’s fee wallet to claim.</p>}
              </div>
            )}
          </section>
        )}
      </main>
    </Page>
  );
}
