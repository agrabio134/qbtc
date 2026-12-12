import { useTokenAddress } from '@/hooks/queries';
import { TokenDescription } from './TokenDescription';
import { LockedPanel } from '../LockedPanel';

import { TokenMetrics } from './TokenMetrics';
import { Checklist } from './TokenChecklist';

export const TokenDetails: React.FC = () => {
  const tokenId = useTokenAddress();

  return (
    <div className="overflow-y-auto flex flex-col gap-y-4">
      <TokenMetrics key={`token-metrics-${tokenId}`} />
      <LockedPanel className="mx-2.5" />

      <div className="flex flex-col gap-y-3">
        <TokenDescription />
        <Checklist />
      </div>
    </div>
  );
};
