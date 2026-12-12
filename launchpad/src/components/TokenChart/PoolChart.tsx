import { useChainToken } from '@/hooks/queries';

/** Live chart of the token's Meteora pool. DexScreener tracks new Meteora pools within seconds, QBTC pairs included. */
export function PoolChart() {
  const { data, isLoading } = useChainToken();
  // Tokens without a launchpad pool (like QBTC itself) chart their main market by token address.
  if (data && data.priceUsd === undefined && !isLoading) {
    const src = `https://dexscreener.com/solana/${data.mint}?embed=1&loadChartSettings=0&trades=0&tabs=0&info=0&chartLeftToolbar=0&chartTheme=dark&theme=dark&chartStyle=1&chartType=usd&interval=5`;
    return <iframe title="Price chart" src={src} className="h-full w-full rounded-lg border-0" loading="lazy" />;
  }
  if (!data?.pool || data.priceUsd === undefined) {
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-neutral-850 text-sm text-neutral-500">
        {isLoading ? 'Loading chart…' : 'The chart starts once the pool is open.'}
      </div>
    );
  }
  const src = `https://dexscreener.com/solana/${data.pool}?embed=1&loadChartSettings=0&trades=0&tabs=0&info=0&chartLeftToolbar=0&chartTheme=dark&theme=dark&chartStyle=1&chartType=usd&interval=1`;
  return <iframe title="Price chart" src={src} className="h-full w-full rounded-lg border-0" loading="lazy" />;
}
