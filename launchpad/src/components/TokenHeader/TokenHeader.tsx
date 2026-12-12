import { useChainToken, useMinimalTokenInfo, useTokenAddress, useTokenInfo } from '@/hooks/queries';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { memo } from 'react';
import { getNumberColorCn, ReadableNumber } from '../ui/ReadableNumber';
import { formatReadablePercentChange } from '@/lib/format/number';
import { Copyable } from '../ui/Copyable';
import { TruncatedAddress } from '../TruncatedAddress/TruncatedAddress';
import CopyIconSVG from '@/icons/CopyIconSVG';
import { TrenchesTokenIcon, TrenchesTokenIconImage } from '../TokenIcon';

type TokenHeaderProps = {
  className?: string;
};

export const TokenHeader: React.FC<TokenHeaderProps> = memo(({ className }) => {
  const { data: pool } = useTokenInfo();
  const { data: minimalTokenInfo } = useMinimalTokenInfo();
  const { data: chain } = useChainToken();
  // Brand-new tokens aren't in Jupiter's index yet, so fall back to what this launchpad knows about its own tokens.
  const address = useTokenAddress();
  const { data: own } = useQuery({
    queryKey: ['own-token', address],
    enabled: !!address && !minimalTokenInfo,
    queryFn: async () => ((await (await fetch('/api/tokens')).json()).tokens || []).find((t: any) => t.mint === address) || null,
  });

  const pctChange =
    pool?.baseAsset.stats24h?.priceChange === undefined
      ? undefined
      : pool.baseAsset.stats24h.priceChange / 100;

  return (
    <div className={cn('flex items-center overflow-hidden w-full', className)}>
      <div className="relative mr-2 flex shrink-0 items-center rounded-lg bg-neutral-850">
        {minimalTokenInfo || !own?.image ? (
          <TrenchesTokenIcon className="rounded-lg" token={minimalTokenInfo}>
            <TrenchesTokenIconImage className="rounded-lg" />
          </TrenchesTokenIcon>
        ) : (
          <img src={own.image} alt="" className="h-10 w-10 rounded-lg object-cover" />
        )}
      </div>

      <div className="flex flex-1 justify-between gap-2.5 overflow-hidden">
        <div className="flex flex-col justify-center gap-0.5">
          <h1 className="cursor-pointer truncate font-medium leading-none tracking-tight">
            {minimalTokenInfo?.symbol || own?.symbol}
          </h1>
          {!minimalTokenInfo && own && (
            <span className="truncate text-xs text-neutral-500">{own.name}</span>
          )}

          {minimalTokenInfo && (
            <Copyable
              name="Address"
              copyText={minimalTokenInfo.address}
              className={cn(
                'flex min-w-0 items-center gap-0.5 text-sm text-neutral-500 duration-500 hover:text-neutral-200'
              )}
            >
              {(copied) => (
                <>
                  <TruncatedAddress
                    className={cn(
                      'min-w-0 overflow-hidden text-clip whitespace-nowrap leading-none tracking-tight',
                      {
                        'text-primary': copied,
                      }
                    )}
                    address={minimalTokenInfo.address}
                  />
                  {copied ? (
                    <span className="iconify shrink-0 text-primary ph--check-bold" />
                  ) : (
                    <CopyIconSVG className="shrink-0" width={11} height={11} />
                  )}
                </>
              )}
            </Copyable>
          )}
        </div>

        <div className={cn('flex flex-col items-end justify-center gap-0.5', className)}>
          <ReadableNumber
            className="leading-none tracking-tight font-semibold"
            format="price"
            num={chain?.priceUsd ?? pool?.baseAsset.usdPrice}
            prefix="$"
            animated
            showDirection
          />
          <div className={cn('text-xs leading-none font-semibold', getNumberColorCn(pctChange))}>
            {formatReadablePercentChange(pctChange, { hideSign: 'positive' })}
          </div>
        </div>
      </div>
    </div>
  );
});

TokenHeader.displayName = 'TokenHeader';
