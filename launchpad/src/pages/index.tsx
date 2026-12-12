import Head from 'next/head';
import Link from 'next/link';
import Explore from '@/components/Explore';
import Page from '@/components/ui/Page/Page';
import { QbtcMark } from '@/components/QbtcMark';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CONFIG_KEY, QBTC_PUMP } from '@/lib/qbtc';

const FACTS = [
  ['Paired with QBTC', 'Every token trades against QBTC. Pay with SOL and it’s swapped for you.'],
  ['Address ends in QBTC', 'Each token’s contract address finishes with the same four letters.'],
  ['Liquidity locked', 'At graduation all liquidity moves to Meteora and is locked for good.'],
];

export default function Index() {
  return (
    <Page>
      <Head>
        <title>QBTC Launch</title>
        <meta name="description" content="Launch a Solana token paired with Quantum Bitcoin. Every address ends in QBTC." />
      </Head>
      <section className="relative -mx-2 -mt-3 mb-6 overflow-hidden border-b border-neutral-850 md:-mx-4">
        <div className="pointer-events-none absolute -right-16 top-1/2 hidden -translate-y-1/2 opacity-90 md:block">
          <QbtcMark size={420} rings />
        </div>
        <div className="relative z-10 max-w-3xl px-4 py-10 md:px-8 md:py-16">
          <h1 className="font-display text-4xl leading-[1.05] md:text-6xl">
            Every token here
            <br />
            ends in QBTC
          </h1>
          <p className="mt-5 max-w-xl text-base text-neutral-300 md:text-lg">
            Launch a meme coin in one transaction. It trades on a bonding curve against Quantum Bitcoin, and its contract address
            finishes with <span className="font-plex whitespace-nowrap text-primary">…QBTC</span>.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/create-pool" className={cn(buttonVariants({ size: 'lg' }), 'rounded-md')}>Launch a token</Link>
            <a href={QBTC_PUMP} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'rounded-md')}>Get QBTC</a>
          </div>
          <div className="mt-10 grid max-w-3xl gap-5 sm:grid-cols-3">
            {FACTS.map(([t, d]) => (
              <div key={t} className="border-t-2 border-primary pt-3">
                <div className="font-semibold">{t}</div>
                <div className="mt-1 text-sm text-neutral-400">{d}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-center pb-8 md:hidden">
          <QbtcMark size={200} rings />
        </div>
      </section>
      {CONFIG_KEY ? (
        <Explore />
      ) : (
        <div className="mx-auto my-16 max-w-md text-center text-neutral-400">
          The launchpad opens as soon as the team finishes its settings. New tokens will show up here.
        </div>
      )}
    </Page>
  );
}
