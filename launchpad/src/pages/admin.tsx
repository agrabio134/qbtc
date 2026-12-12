import Head from 'next/head';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import Page from '@/components/ui/Page/Page';
import { Button } from '@/components/ui/button';
import { post, signAndSend } from '@/lib/send';
import { useUnifiedWalletContext, useWallet } from '@jup-ag/wallet-adapter';
import bs58 from 'bs58';

const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
type Status = { network: string; stock: number; stockUnlocked: boolean; storage: boolean; launcher: string | null };
type Fees = { positions: { position: string; pool: string; mint: string; qbtc: number }[]; unclaimed: number; own: { position: string; mint: string; qbtc: number }[]; ownUnclaimed: number };

const signInMessage = (ts: number) => `Sign in to QBTC Launch settings.\nThis is not a transaction and costs nothing.\n${ts}`;

/** Settings are for the team's wallets only: connect one, then sign a short message (free, not a transaction). */
export default function Admin() {
  const { publicKey, signMessage } = useWallet();
  const { setShowModal } = useUnifiedWalletContext();
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [signing, setSigning] = useState(false);
  useEffect(() => { fetch('/api/admin/login').then((r) => r.json()).then((j) => setAdmin(!!j.admin)).catch(() => setAdmin(false)); }, []);

  async function signIn() {
    if (!publicKey || !signMessage) return setShowModal(true);
    setSigning(true);
    try {
      const ts = Date.now();
      const sig = await signMessage(new TextEncoder().encode(signInMessage(ts)));
      await post('/api/admin/login', { wallet: publicKey.toBase58(), ts, signature: bs58.encode(sig) });
      setAdmin(true);
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Sign-in failed';
      toast.error(/rejected|denied/i.test(m) ? 'Cancelled in your wallet.' : m);
    } finally {
      setSigning(false);
    }
  }

  if (!admin) {
    return (
      <Page>
        <Head><title>Settings · QBTC Launch</title><meta name="robots" content="noindex" /></Head>
        <main className="mx-auto w-full max-w-md px-2 py-16 text-center">
          <h1 className="font-display text-3xl">Team settings</h1>
          <p className="mt-3 text-neutral-400">Only the team’s wallets can open this page. Connect yours and sign a short message. It’s free and isn’t a transaction.</p>
          <Button size="lg" className="mt-6 w-full rounded-md" disabled={admin === null || signing} onClick={signIn}>
            {admin === null ? 'Checking…' : !publicKey ? 'Connect wallet' : signing ? 'Check your wallet…' : 'Sign in'}
          </Button>
        </main>
      </Page>
    );
  }
  return <AdminPanel />;
}

function AdminPanel() {
  const { signTransaction } = useWallet();
  const [mineBusy, setMineBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [fees, setFees] = useState<Fees | null>(null);
  const [feesErr, setFeesErr] = useState('');
  const [busy, setBusy] = useState(false);

  const loadFees = () =>
    fetch('/api/admin/fees').then((r) => r.json()).then((j) => (j.error ? setFeesErr(j.error) : setFees(j))).catch(() => setFeesErr('Couldn’t reach the server'));
  useEffect(() => {
    fetch('/api/status').then((r) => r.json()).then(setStatus).catch(() => {});
    loadFees();
  }, []);

  async function claimAll() {
    setBusy(true);
    try {
      const r = await post<{ claimed: number; count: number; errors: string[] }>('/api/admin/claim-all', {});
      if (r.count) toast.success(`Claimed ${fmt(r.claimed, 2)} QBTC from ${r.count} pool${r.count === 1 ? '' : 's'} and paid it out to the team wallets`);
      else toast.message('Nothing to claim right now');
      if (r.errors.length) toast.error(`${r.errors.length} pool${r.errors.length === 1 ? '' : 's'} couldn’t be claimed. Try again in a minute.`);
      await loadFees();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Claim failed');
    } finally {
      setBusy(false);
    }
  }

  async function claimMine() {
    if (!signTransaction) return;
    setMineBusy(true);
    try {
      const r = await post<{ tx: string; qbtc: number; remaining: number }>('/api/admin/claim-mine', {});
      await signAndSend(r.tx, signTransaction);
      toast.success(`Claimed ${fmt(r.qbtc, 2)} QBTC to this wallet${r.remaining ? `. ${r.remaining} more to go, press again.` : ''}`);
      await loadFees();
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Claim failed';
      toast.error(/rejected|denied/i.test(m) ? 'Cancelled in your wallet.' : m);
    } finally {
      setMineBusy(false);
    }
  }

  const Row = ({ k, val, ok }: { k: string; val: string; ok: boolean }) => (
    <div className="flex items-center justify-between gap-4 border-t border-neutral-850 py-2.5 text-sm">
      <span className="text-neutral-400">{k}</span>
      <span className={`min-w-0 truncate ${ok ? 'text-emerald' : 'text-amber'}`}>{val}</span>
    </div>
  );
  const earning = fees?.positions.filter((p) => p.qbtc > 0) || [];

  return (
    <Page>
      <Head><title>Settings · QBTC Launch</title><meta name="robots" content="noindex" /></Head>
      <main className="mx-auto w-full max-w-3xl px-2 py-6 md:py-10">
        <h1 className="font-display text-3xl md:text-4xl">Launchpad settings</h1>
        <p className="mt-2 text-neutral-400">For the QBTC team. Nothing to set up: launches work on their own, and team fees are paid out to the team wallets.</p>

        <section className="mt-8 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
          <h2 className="text-lg font-semibold">Status</h2>
          {status ? (
            <div className="mt-3">
              <Row k="Network" val={status.network === 'mainnet' ? 'Solana mainnet' : 'Test network'} ok={status.network === 'mainnet'} />
              <Row k="QBTC addresses in stock" val={String(status.stock)} ok={status.stock > 0 && status.stockUnlocked} />
              <Row k="Image upload" val={status.storage ? 'Ready' : 'Storage not connected'} ok={status.storage} />
              <Row k="Launcher" val={status.launcher ? 'Ready' : 'Not set up'} ok={!!status.launcher} />
            </div>
          ) : <p className="mt-3 text-sm text-neutral-400">Loading…</p>}
        </section>

        <section className="mt-6 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold">Team fees</h2>
            {fees && <span className="font-plex text-2xl text-primary">{fmt(fees.unclaimed, 2)} QBTC</span>}
          </div>
          <Button size="lg" className="mt-4 w-full rounded-md sm:w-auto" disabled={busy || !fees || fees.unclaimed <= 0} onClick={claimAll}>
            {busy ? 'Claiming…' : 'Claim all'}
          </Button>
          {!fees ? (
            <p className={`mt-3 break-words text-sm [overflow-wrap:anywhere] ${feesErr ? 'text-rose' : 'text-neutral-400'}`}>{feesErr || 'Loading…'}</p>
          ) : earning.length > 0 && (
            <div className="mt-5">
              {earning.map((p) => (
                <div key={p.position} className="flex items-center justify-between gap-3 border-t border-neutral-850 py-2.5">
                  <a className="font-plex min-w-0 truncate text-sm underline" href={`/token/${p.mint}`}>{p.mint}</a>
                  <span className="font-plex whitespace-nowrap text-sm">{fmt(p.qbtc, 2)} QBTC</span>
                </div>
              ))}
            </div>
          )}
        </section>
        {fees && fees.own.length > 0 && (
          <section className="mt-6 rounded-lg border border-neutral-850 bg-neutral-950 p-5 md:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">In this wallet</h2>
              <span className="font-plex text-2xl text-primary">{fmt(fees.ownUnclaimed, 2)} QBTC</span>
            </div>
            <p className="mt-1 text-sm text-neutral-400">Fee positions held directly by the wallet you signed in with, from earlier launches. Claiming is one transaction you approve.</p>
            <Button size="lg" className="mt-4 w-full rounded-md sm:w-auto" disabled={mineBusy || fees.ownUnclaimed <= 0} onClick={claimMine}>
              {mineBusy ? 'Check your wallet…' : 'Claim to this wallet'}
            </Button>
            <div className="mt-5">
              {fees.own.filter((p) => p.qbtc > 0).map((p) => (
                <div key={p.position} className="flex items-center justify-between gap-3 border-t border-neutral-850 py-2.5">
                  <a className="font-plex min-w-0 truncate text-sm underline" href={`/token/${p.mint}`}>{p.mint}</a>
                  <span className="font-plex whitespace-nowrap text-sm">{fmt(p.qbtc, 2)} QBTC</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </Page>
  );
}
