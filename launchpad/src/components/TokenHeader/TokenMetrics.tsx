import { memo } from 'react';
import { TokenMetric } from './TokenMetric/TokenMetric';
import { useChainToken, useTokenInfo } from '@/hooks/queries';
import { cn } from '@/lib/utils';

type TokenMetricsProps = {
  className?: string;
};

const box = 'text-sm border border-neutral-700 px-2 py-2 rounded-lg';

/** Market cap, liquidity and lock come from the chain; holders from Jupiter once it has indexed the token. */
export const TokenMetrics: React.FC<TokenMetricsProps> = memo(({ className }) => {
  const { data: chain } = useChainToken();
  const { data: jup } = useTokenInfo((d) => d?.baseAsset);
  const mcap = chain?.mcapUsd ?? jup?.mcap;
  const liq = chain?.liquidityUsd ?? jup?.liquidity;
  return (
    <div className={cn('grid grid-cols-2 gap-2', className)}>
      <TokenMetric className={box} label="Market cap" num={mcap} prefix="$" />
      <TokenMetric className={box} label="Liquidity" num={liq} prefix="$" />
      <TokenMetric className={box} label="Holders">
        <span className="font-medium tabular-nums">{jup?.holderCount != null ? Math.round(jup.holderCount).toLocaleString('en-US') : '–'}</span>
      </TokenMetric>
      <TokenMetric className={box} label="Liquidity locked">
        <span className="font-medium tabular-nums text-emerald">{chain?.lockedPct !== undefined ? `${chain.lockedPct.toFixed(0)}%` : '–'}</span>
      </TokenMetric>
    </div>
  );
});

TokenMetrics.displayName = 'TokenMetrics';
