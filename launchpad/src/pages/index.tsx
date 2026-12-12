import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { TokenGrid } from '@/components/TokenGrid';
import Page from '@/components/ui/Page/Page';
import { QbtcMark } from '@/components/QbtcMark';
import { QuantumField } from '@/components/QuantumField';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { NETWORK, QBTC_MINT, QBTC_PUMP } from '@/lib/qbtc';

const FACTS = [
  ['ph--wave-sine-bold', 'No bonding curve', 'Opens straight into a real Meteora pool, tradable on Jupiter at once.'],
  ['ph--lock-key-bold', 'Locked from second one', 'All liquidity locked forever as the pool opens. Mint authority revoked.'],
  ['ph--atom-bold', 'Ends in QBTC', 'Every address finishes …QBTC, and every pool is paired with QBTC.'],
];

/** $0.0000243 as $0.0₄243, so tiny prices stay short and readable. */
function tinyUsd(p: number) {
  if (p >= 0.01) return `$${p.toFixed(4)}`;
  const zeros = Math.floor(-Math.log10(p));
  const digits = Math.round(p * 10 ** (zeros + 3)).toString().slice(0, 3);
  return `$0.0${String(zeros).split('').map((d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]).join('')}${digits}`;
}

export default function Index() {
  const [count, setCount] = useState<number | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    fetch('/api/tokens').then((r) => r.json()).then((j) => setCount((j.tokens || []).length)).catch(() => {});
    fetch(`https://lite-api.jup.ag/price/v3?ids=${QBTC_MINT}`).then((r) => r.json()).then((j) => setPrice(Number(j?.[QBTC_MINT]?.usdPrice) || null)).catch(() => {});
  }, []);
  const stats = [
    ['Tokens launched', count == null ? '…' : String(count)],
    ['Bonding curves', '0'],
    ['Liquidity locked', '100%'],
    ['QBTC price', price ? tinyUsd(price) : '…'],
  ];
  return (
    <Page>
      <Head>
        <title>QBTC Launch</title>
        <meta name="description" content="Launch a Solana token with no bonding curve: it opens straight into a locked Meteora pool paired with Quantum Bitcoin. Every address ends in QBTC." />
      </Head>
      <section className="relative -mx-2 -mt-3 mb-8 overflow-hidden border-b border-neutral-850 md:-mx-4">
        <div className="grid items-center md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div className="relative order-2 px-4 pb-10 pt-2 md:order-1 md:px-8 md:py-16">
            <div className="readout mb-5 inline-flex items-center gap-2 rounded-full border border-emerald/30 bg-emerald/5 px-3 py-1 text-xs text-emerald">
              <span className="live-dot" /> {NETWORK === 'mainnet' ? 'Live on Solana mainnet' : 'Solana test network'}
            </div>
            <h1 className="font-display text-[clamp(34px,8.6vw,58px)] leading-[1.04]">
              No bonding curve.
              <br />
              <span className="text-primary">Locked</span> from launch.
            </h1>
            <p className="mt-5 max-w-xl text-base text-neutral-300 md:text-lg">
              Your token opens straight into a Meteora pool against Quantum Bitcoin, with its liquidity locked forever. Its address
              ends in <span className="font-plex whitespace-nowrap text-primary">…QBTC</span>.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/create-pool" className={cn(buttonVariants({ size: 'lg' }), 'glow-o rounded-md')}>Launch a token</Link>
              <a href={QBTC_PUMP} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'rounded-md')}>Get QBTC</a>
            </div>
            <dl className="readout mt-9 grid max-w-xl grid-cols-2 gap-px overflow-hidden rounded-lg border border-neutral-850 bg-neutral-850 sm:grid-cols-4">
              {stats.map(([k, v]) => (
                <div key={k} className="bg-black/80 p-3">
                  <dt className="text-[11px] text-neutral-500">{k}</dt>
                  <dd className="mt-0.5 text-lg text-neutral-100">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="relative order-1 h-[300px] md:order-2 md:h-[520px]">
            <QuantumField className="absolute inset-0 h-full w-full" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_30px_rgba(254,128,2,.45)]">
              <QbtcMark size={110} className="md:hidden" />
              <QbtcMark size={170} className="hidden md:block" />
            </div>
          </div>
        </div>
        <div className="grid gap-px border-t border-neutral-850 bg-neutral-850 sm:grid-cols-3">
          {FACTS.map(([icon, t, d]) => (
            <div key={t} className="flex gap-3 bg-black p-4 md:p-6">
              <span className={`iconify ${icon} mt-0.5 h-5 w-5 shrink-0 text-primary`} />
              <div><div className="font-semibold">{t}</div><div className="mt-1 text-sm text-neutral-400">{d}</div></div>
            </div>
          ))}
        </div>
      </section>
      <TokenGrid />
    </Page>
  );
}
