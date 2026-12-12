import {
  ActivationType, BaseFeeMode, CollectFeeMode, MigrationFeeOption, MigrationOption, TokenDecimal, TokenType,
  buildCurveWithMarketCap,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

export type CurveInput = {
  quoteUsd: number; // price of one QBTC in USD
  startUsd: number; // market cap of a new token at launch
  gradUsd: number; // market cap at graduation
  feeBps: number; // trading fee on the curve
  creatorPct: number; // share of the trading fee paid to the token's creator
  quoteDecimals: number;
};

export const DEFAULTS = { startUsd: 4000, gradUsd: 40000, feeBps: 100, creatorPct: 0 };

export function buildSettings(i: CurveInput) {
  if (!(i.quoteUsd > 0)) throw new Error('Enter the QBTC price in USD');
  if (!(i.gradUsd > i.startUsd && i.startUsd > 0)) throw new Error('Graduation market cap must be above the starting one');
  if (!(i.feeBps >= 25 && i.feeBps <= 1000)) throw new Error('Trading fee must be between 0.25% and 10%');
  return buildCurveWithMarketCap({
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: i.quoteDecimals,
      tokenAuthorityOption: 1, // immutable metadata, no mint authority
      totalTokenSupply: 1_000_000_000,
      leftover: 0,
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: { startingFeeBps: i.feeBps, endingFeeBps: i.feeBps, numberOfPeriod: 0, totalDuration: 0 },
      },
      dynamicFeeEnabled: false,
      collectFeeMode: CollectFeeMode.QuoteToken, // all fees are taken in QBTC
      creatorTradingFeePercentage: i.creatorPct,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: MigrationFeeOption.FixedBps100,
      migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    // All liquidity is locked forever at graduation, so nobody can pull it.
    liquidityDistribution: {
      partnerLiquidityPercentage: 0,
      creatorLiquidityPercentage: 0,
      partnerPermanentLockedLiquidityPercentage: 50,
      creatorPermanentLockedLiquidityPercentage: 50,
    },
    lockedVesting: { totalLockedVestingAmount: 0, numberOfVestingPeriod: 0, cliffUnlockAmount: 0, totalVestingDuration: 0, cliffDurationFromMigrationTime: 0 },
    activationType: ActivationType.Timestamp,
    initialMarketCap: i.startUsd / i.quoteUsd,
    migrationMarketCap: i.gradUsd / i.quoteUsd,
  });
}
