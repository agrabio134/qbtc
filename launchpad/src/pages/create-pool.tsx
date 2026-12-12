import Head from 'next/head';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useUnifiedWalletContext, useWallet } from '@jup-ag/wallet-adapter';
import { toast } from 'sonner';
import Page from '@/components/ui/Page/Page';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Keypair } from '@solana/web3.js';
import { post, signAndSend } from '@/lib/send';
import { solscan } from '@/lib/qbtc';

const input =
  'w-full rounded-md border border-neutral-750 bg-black px-3 py-2.5 text-base text-foreground placeholder:text-neutral-600 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/50';
const label = 'mb-1.5 block text-sm text-neutral-300';

type Step = 'idle' | 'token' | 'pool' | 'lock' | 'done';
const STEP_TEXT: Record<Step, string> = {
  idle: 'Launch token',
  token: '1 of 3: creating your token…',
  pool: '2 of 3: opening the locked pool…',
  lock: '3 of 3: splitting the fees…',
  done: 'Launched',
};
type Progress = { mint: string; pool?: string; first?: Keypair; second?: Keypair; at: Step };

function Tracker({ step, prog }: { step: Step; prog: Progress | null }) {
  const order: Step[] = ['token', 'pool', 'lock'];
  const names = ['Mint token', 'Open locked pool', 'Split fees'];
  const at = step === 'done' ? 3 : step !== 'idle' ? order.indexOf(step) : prog ? order.indexOf(prog.at) : -1;
  if (at < 0) return null;
  return (
    <ol className="readout grid grid-cols-3 gap-2 text-xs" aria-label="Launch progress">
      {names.map((n, i) => {
        const done = i < at, now = i === at && step !== 'idle';
        return (
          <li key={n} className={cn('rounded-md border p-2.5', done ? 'border-emerald/60 bg-emerald/10 text-emerald' : now ? 'border-primary bg-primary/10 text-primary' : 'border-neutral-800 text-neutral-500')}>
            <span className={cn('iconify mr-1 h-3.5 w-3.5 align-[-2px]', done ? 'ph--check-bold' : now ? 'ph--circle-notch-bold animate-spin' : 'ph--circle-notch-bold opacity-40')} />
            {i + 1}. {n}
          </li>
        );
      })}
    </ol>
  );
}

export default function CreatePool() {
  const { publicKey, signTransaction } = useWallet();
  const { setShowModal } = useUnifiedWalletContext();
  const wallet = useMemo(() => publicKey?.toBase58(), [publicKey]);
  const [f, setF] = useState({ name: '', symbol: '', description: '', website: '', twitter: '', telegram: '' });
  const [feeMode, setFeeMode] = useState<'creator' | 'holders'>('creator');
  const [prog, setProg] = useState<Progress | null>(null);
  const [image, setImage] = useState<string>('');
  const [step, setStep] = useState<Step>('idle');
  const [result, setResult] = useState<{ mint: string; sig: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const busy = step !== 'idle' && step !== 'done';

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_500_000) return toast.error('Image is too big. Keep it under 2.5 MB');
    const r = new FileReader();
    r.onload = () => setImage(String(r.result));
    r.readAsDataURL(file);
  }

  async function launch(e: React.FormEvent) {
    e.preventDefault();
    if (!wallet || !signTransaction) return setShowModal(true);
    if (!image && !prog) return toast.error('Add an image for your token');
    let p: Progress | null = prog;
    try {
      // Step 1: token with metadata, whole supply minted, authorities removed.
      if (!p) {
        setStep('token');
        const r = await post('/api/launch', { ...f, image, wallet, feeMode });
        await signAndSend(r.tx, signTransaction);
        p = { mint: r.mint, at: 'pool' };
        setProg(p);
      }
      // Step 2: the Meteora pool against QBTC, liquidity locked forever.
      if (p.at === 'pool') {
        setStep('pool');
        const first = p.first || Keypair.generate();
        const r = await post('/api/launch/pool', { wallet, mint: p.mint, positionNft: first.publicKey.toBase58() });
        await signAndSend(r.tx, signTransaction, [first]);
        p = { ...p, pool: r.pool, first, at: 'lock' };
        setProg(p);
      }
      // Step 3: split the locked position 50/50 between the creator side and the team.
      if (p.at === 'lock') {
        setStep('lock');
        const second = p.second || Keypair.generate();
        p = { ...p, second };
        const r = await post('/api/launch/split', { wallet, pool: p.pool, firstNft: p.first!.publicKey.toBase58(), secondNft: second.publicKey.toBase58(), feeMode });
        const sig = await signAndSend(r.tx, signTransaction, [second]);
        setResult({ mint: p.mint, sig });
        setProg(null);
        setStep('done');
        toast.success(`${f.symbol.toUpperCase()} is live`);
      }
    } catch (err) {
      setStep('idle');
      if (p) setProg(p);
      const m = err instanceof Error ? err.message : 'Launch failed';
      toast.error(/rejected|denied/i.test(m) ? 'You cancelled in your wallet.' : m);
    }
  }

  const ticker = (f.symbol || 'TICKER').toUpperCase().replace(/^\$/, '');

  return (
    <Page>
      <Head>
        <title>Launch a token · QBTC Launch</title>
      </Head>
      <main className="mx-auto w-full min-w-0 max-w-5xl px-2 py-6 md:py-10">
        <h1 className="font-display text-[clamp(28px,7vw,40px)]">Launch a token</h1>
        <p className="mt-2 max-w-2xl text-neutral-400">
          No bonding curve. Your token opens straight into a Meteora pool against QBTC with its liquidity locked forever, and its address ends in{' '}
          <span className="font-plex text-primary">QBTC</span>.
        </p>

        {result ? (
          <div className="mt-8 rounded-lg border border-emerald/60 bg-emerald/10 p-6">
            <h2 className="font-display text-2xl">{ticker} is live</h2>
            <p className="mt-3 text-sm text-neutral-300">Contract address</p>
            <p className="font-plex mt-1 break-all text-lg">
              {result.mint.slice(0, -4)}
              <span className="text-primary">{result.mint.slice(-4)}</span>
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href={`/token/${result.mint}`} className={cn(buttonVariants(), 'rounded-md')}>Open the token page</Link>
              <button className={cn(buttonVariants({ variant: 'outline' }), 'rounded-md')} onClick={() => navigator.clipboard?.writeText(result.mint).then(() => toast.success('Copied'))}>Copy address</button>
              <a href={solscan('tx', result.sig)} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: 'ghost' }), 'rounded-md')}>View transaction</a>
            </div>
            <p className="mt-4 text-sm text-neutral-400">It can take a minute to appear in the token list.</p>
          </div>
        ) : (
          <form onSubmit={launch} className="mt-8 grid min-w-0 gap-8 [&>*]:min-w-0 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="glass space-y-5 rounded-lg p-4 sm:p-5 md:p-7">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="name" className={label}>Name</label>
                  <input id="name" className={input} value={f.name} onChange={set('name')} maxLength={32} required minLength={2} placeholder="Quantum Cat" />
                </div>
                <div>
                  <label htmlFor="symbol" className={label}>Ticker</label>
                  <input id="symbol" className={cn(input, 'uppercase')} value={f.symbol} onChange={set('symbol')} maxLength={10} required pattern="\$?[A-Za-z0-9]{1,10}" placeholder="QCAT" />
                </div>
              </div>
              <div>
                <span className={label}>Image</span>
                <label
                  htmlFor="img"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files?.[0]; if (file) pick({ target: { files: [file] } } as any); }}
                  className="flex cursor-pointer items-center gap-4 rounded-md border border-dashed border-neutral-700 bg-black p-4 hover:border-primary focus-within:border-primary"
                >
                  <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-850">
                    {image ? <img src={image} alt="Your token image" className="h-full w-full object-cover" /> : <span className="iconify ph--image-square-bold h-8 w-8 text-neutral-500" />}
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-neutral-100">{image ? 'Change image' : 'Upload image'}</span>
                    <span className="block text-neutral-500">Click or drop a file. Square works best. PNG, JPG, GIF or WebP, up to 2.5 MB.</span>
                  </span>
                  <input id="img" type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={pick} className="sr-only" />
                </label>
              </div>
              <div>
                <label htmlFor="desc" className={label}>Description</label>
                <textarea id="desc" rows={3} className={input} value={f.description} onChange={set('description')} maxLength={600} placeholder="What is it, and why should anyone care?" />
              </div>
              <div className="grid gap-5 sm:grid-cols-3 [&>*]:min-w-0">
                <div><label htmlFor="web" className={label}>Website</label><input id="web" className={input} value={f.website} onChange={set('website')} placeholder="optional" /></div>
                <div><label htmlFor="x" className={label}>X</label><input id="x" className={input} value={f.twitter} onChange={set('twitter')} placeholder="optional" /></div>
                <div><label htmlFor="tg" className={label}>Telegram</label><input id="tg" className={input} value={f.telegram} onChange={set('telegram')} placeholder="optional" /></div>
              </div>
              <fieldset>
                <legend className={label}>Your half of the trading fees</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {([
                    ['creator', 'Creator fee', 'You keep it and claim QBTC whenever you like.'],
                    ['holders', 'Holder rewards', 'Shared with the top 100 holders every day, in QBTC.'],
                  ] as const).map(([v, t, d]) => (
                    <label key={v} className={cn('flex cursor-pointer gap-3 rounded-md border p-3', feeMode === v ? 'border-primary bg-primary/10' : 'border-neutral-750 hover:border-neutral-600')}>
                      <input type="radio" name="feeMode" value={v} checked={feeMode === v} onChange={() => setFeeMode(v)} className="mt-1 accent-[#fe8002]" disabled={!!prog} />
                      <span><span className="block font-semibold">{t}</span><span className="block text-xs text-neutral-400">{d}</span></span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-neutral-500">The other half goes to the QBTC team. Meteora keeps 20% of every fee.</p>
              </fieldset>
              <Tracker step={step} prog={prog} />
              {prog && step === 'idle' && (
                <p className="rounded-md border border-amber/50 bg-amber/10 p-3 text-sm">Your token was created but the launch didn’t finish. Press the button to continue where it stopped.</p>
              )}
              <Button type="submit" size="lg" disabled={busy} className="w-full rounded-md">
                {!wallet ? 'Connect wallet to launch' : prog && step === 'idle' ? 'Finish launch' : STEP_TEXT[step]}
              </Button>
              <p className="text-xs text-neutral-500">You’ll approve three transactions in your wallet. You need a little SOL for network fees and the new pool’s rent.</p>
              <p className="text-xs text-neutral-500">Name, ticker and image can’t be changed after launch.</p>
            </div>

            <aside className="glass self-start rounded-lg p-5 md:sticky md:top-24">
              <p className="text-sm text-neutral-400">Preview</p>
              <div className="mt-3 flex items-center gap-4">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-neutral-850">
                  {image && <img src={image} alt="" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-lg font-semibold">{f.name || 'Your token'}</div>
                  <div className="font-plex text-sm text-neutral-400">${ticker}</div>
                </div>
              </div>
              <div className="mt-5 border-t border-neutral-850 pt-4 text-sm">
                <div className="text-neutral-400">Contract address</div>
                <div className="font-plex mt-1 break-all text-base">
                  ••••••••••••••••••••••••••••••••<span className="text-primary">QBTC</span>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 border-t border-neutral-850 pt-4 text-sm">
                <dt className="text-neutral-400">Supply</dt><dd className="font-plex text-right">1,000,000,000</dd>
                <dt className="text-neutral-400">Paired with</dt><dd className="text-right">QBTC</dd>
                <dt className="text-neutral-400">Mint authority</dt><dd className="text-right">Revoked</dd>
                <dt className="text-neutral-400">Bonding curve</dt><dd className="text-right">None</dd>
                <dt className="text-neutral-400">Liquidity</dt><dd className="text-right">Locked forever</dd>
              </dl>
            </aside>
          </form>
        )}
      </main>
    </Page>
  );
}
