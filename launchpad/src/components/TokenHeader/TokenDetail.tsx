import { useTokenAddress } from '@/hooks/queries';
import { TokenDescription } from './TokenDescription';
import { LockedPanel } from '../LockedPanel';
import { QBTC_MINT } from '@/lib/qbtc';

import { TokenMetrics } from './TokenMetrics';
import { Checklist } from './TokenChecklist';

export const TokenDetails: React.FC = () => {
  const tokenId = useTokenAddress();

  return (
    <div className="overflow-y-auto flex flex-col gap-y-4">
      <TokenMetrics key={`token-metrics-${tokenId}`} />
      {tokenId !== QBTC_MINT && <LockedPanel className="mx-2.5" />}
      {tokenId && (
        <div className="mx-2.5 flex flex-wrap gap-2 text-xs">
          {[
            ['DexScreener', `https://dexscreener.com/solana/${tokenId}`],
            ['Jupiter', `https://jup.ag/tokens/${tokenId}`],
            ['GMGN', `https://gmgn.ai/sol/token/${tokenId}`],
            ['Axiom', `https://axiom.trade/t/${tokenId}`],
            ['pump.fun', `https://pump.fun/coin/${tokenId}`],
            ['Solscan', `https://solscan.io/token/${tokenId}`],
          ].map(([n, u]) => (
            <a key={n} href={u} target="_blank" rel="noopener" className="rounded-md border border-neutral-750 px-2.5 py-1 text-neutral-300 hover:border-primary hover:text-primary">{n}</a>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-y-3">
        <TokenDescription />
        <Checklist />
      </div>
    </div>
  );
};
