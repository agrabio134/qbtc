import Head from 'next/head';
import { useEffect, useMemo, useState } from 'react';
import { useUnifiedWalletContext, useWallet } from '@jup-ag/wallet-adapter';
import { toast } from 'sonner';
import Page from '@/components/ui/Page/Page';
import { Button } from '@/components/ui/button';
import { post, signAndSend } from '@/lib/send';

const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
type Status = { network: string; stock: number; stockUnlocked: boolean; storage: boolean };
type Fees = { positions: { position: string; pool: string; mint: string; qbtc: number }[]; unclaimed: number; canClaim: boolean };

export default function Admin() {
  const { publicKey, signTransaction } = useWallet();
  const { setShowModal } = useUnifiedWalletContext();
  const wallet = useMemo(() => publicKey?.toBase58(), [publicKey]);
  const [status, setStatus] = useState<Status | null>(null);
  const [fees, setFees] = useState<Fees | null>(null);
  const [feesErr, setFeesErr] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => { fetch('/api/status').then((r) => r.json()).then(setStatus).catch(() => {}); }, []);
  useEffect(() => {
    fetch(`/api/admin/fees${wallet ? `?wallet=${wallet}` : ''}`).then((r) => r.json()).then((j) => (j.error ? setFeesErr(j.error) : setFees(j))).catch(() => setFeesErr('Couldn’t reach the server'));
  }, [wallet]);

  async function run(label: string, fn: () => Promise<void>) {
    if (!wallet || !signTransaction) { setShowModal(true); return; }
    setBusy(label);
    try { await fn(); } catch (e) {
      const m = e instanceof Error ? e.message : 'Failed';
      toast.error(/rejected|denied/i.test(m) ? 'Cancelled in your wallet.' : m);
    } finally { setBusy(''); }
  }
  const claim = (position: string) => run('claim' + position, async () => {
    const r = await post('/api/admin/claim-tx', { wallet, position });
    await signAndSend(r.tx, signTransaction!);
    toast.success('Fees claimed');
    setFees((f) => f && { ...f, positions: f.positions.map((p) => (p.position === position ? { ...p, qbtc: 0 } : p)) });
  });

  const Row = ({ k, val, ok }: { k: string; val: string; ok: boolean }) => (
    <div className="flex items-center justify-between gap-4 border-t border-neutral-850 py-2.5 text-sm">
      <span className="text-neutral-400">{k}</span>
      <span className={`min-w-0 truncate ${ok ? 'text-emerald' : 'text-amber'}`}>{val}</span>
    </div>
  );
  const claimable = fees?.positions.filter((p) => p.qbtc > 0) || [];

  return (
    <Page>
      <Head><title>Settings · QBTC Launch</title><meta name="robots" content="noindex" /></Head>
      <main className="mx-auto w-full max-w-3xl px-2 py-6 md:py-10">
        <h1 className="font-display text-3xl md:text-4xl">Launchpad settings</h1>
        <p className="mt-2 text-neutral-400">For the QBTC team. Nothing to set up: launches work on their own. Claiming is a transaction you approve in the fee wallet.</p>

        <section className="mt-8 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
          <h2 className="text-lg font-semibold">Status</h2>
          {status ? (
            <div className="mt-3">
              <Row k="Network" val={status.network === 'mainnet' ? 'Solana mainnet' : 'Test network'} ok={status.network === 'mainnet'} />
              <Row k="QBTC addresses in stock" val={String(status.stock)} ok={status.stock > 0 && status.stockUnlocked} />
              <Row k="Image upload" val={status.storage ? 'Ready' : 'Storage not connected'} ok={status.storage} />
            </div>
          ) : <p className="mt-3 text-sm text-neutral-400">Loading…</p>}
        </section>

        <section className="mt-6 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold">Team fees to claim</h2>
            {fees && <span className="font-plex text-primary">{fmt(fees.unclaimed, 2)} QBTC</span>}
          </div>
          <p className="mt-1 text-sm text-neutral-400">The team’s locked half of every pool launched here.</p>
          {!fees ? <p className={`mt-3 break-words text-sm [overflow-wrap:anywhere] ${feesErr ? 'text-rose' : 'text-neutral-400'}`}>{feesErr || 'Loading…'}</p> : claimable.length === 0 ? <p className="mt-3 text-sm text-neutral-400">Nothing to claim yet.</p> : (
            <div className="mt-3">
              {claimable.map((p) => (
                <div key={p.position} className="flex items-center justify-between gap-3 border-t border-neutral-850 py-2.5">
                  <a className="font-plex min-w-0 truncate text-sm underline" href={`/token/${p.mint}`}>{p.mint}</a>
                  <span className="font-plex whitespace-nowrap text-sm">{fmt(p.qbtc, 2)} QBTC</span>
                  <Button size="sm" className="rounded-md" disabled={!!busy || !fees.canClaim} onClick={() => claim(p.position)}>Claim</Button>
                </div>
              ))}
              {!fees.canClaim && <p className="mt-2 text-xs text-neutral-500">Connect the team’s fee wallet to claim.</p>}
            </div>
          )}
        </section>
      </main>
    </Page>
  );
}
