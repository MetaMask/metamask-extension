import { useCallback, useMemo } from 'react';
import type {
  FeeCalculationResult,
  InputMethod,
  PerpsMaxSlippageSource,
  TPSLTrackingData,
  TrackingData,
} from '@metamask/perps-controller';
import { usePerpsAttributionContext } from '../../providers/perps/PerpsAttributionContext';
import type { PerpsTradeAction } from '../../components/app/perps/utils/deriveTradeAction';

type BuildTrackingDataInput = {
  totalFee: number;
  metamaskFee?: number;
  marketPrice: number;
  vipTier: number | null;
  vipDiscount: number | undefined;
  feeSource?: FeeCalculationResult['feeSource'];
  hlFeeRate?: number;
  tradeAction?: PerpsTradeAction;
  inputMethod?: InputMethod;
  maxSlippageBps?: number;
  maxSlippageSource?: PerpsMaxSlippageSource;
  estimatedSlippageBps?: number;
};

/**
 * Builds controller `trackingData` with VIP fee context and current flow
 * attribution (entry point / discovery source).
 */
export function usePerpsAttribution() {
  const { flowAttribution, setFlowAttribution, syncUtmAttributionFromSearch } =
    usePerpsAttributionContext();

  const buildTrackingData = useCallback(
    ({
      totalFee,
      metamaskFee,
      marketPrice,
      vipTier,
      vipDiscount,
      feeSource,
      hlFeeRate,
      tradeAction,
      inputMethod,
      maxSlippageBps,
      maxSlippageSource,
      estimatedSlippageBps,
    }: BuildTrackingDataInput): TrackingData => {
      const recordedVipDiscount =
        feeSource === 'subscription' || feeSource === 'grant'
          ? undefined
          : vipDiscount;

      return {
        totalFee,
        ...(metamaskFee === undefined ? {} : { metamaskFee }),
        marketPrice,
        ...(vipTier === null ? {} : { vipTier }),
        ...(recordedVipDiscount === undefined
          ? {}
          : { vipDiscount: recordedVipDiscount }),
        ...(hlFeeRate === undefined ? {} : { hlFeeRate }),
        ...(inputMethod === undefined ? {} : { inputMethod }),
        ...(maxSlippageBps === undefined ? {} : { maxSlippageBps }),
        ...(maxSlippageSource === undefined ? {} : { maxSlippageSource }),
        ...(estimatedSlippageBps === undefined ? {} : { estimatedSlippageBps }),
        // The controller only emits the transaction `action` property when
        // `trackingData.tradeAction` is set, and forwards the value verbatim. Its
        // `TradeAction` type currently lists only create/increase, but flips are
        // valid at runtime — hence the cast.
        ...(tradeAction === undefined
          ? {}
          : { tradeAction: tradeAction as TrackingData['tradeAction'] }),
        ...(flowAttribution.entryPoint
          ? { entryPoint: flowAttribution.entryPoint }
          : {}),
        ...(flowAttribution.discoverySource
          ? { discoverySource: flowAttribution.discoverySource }
          : {}),
        ...(flowAttribution.perpDiscoverySource
          ? { perpDiscoverySource: flowAttribution.perpDiscoverySource }
          : {}),
      };
    },
    [flowAttribution],
  );

  const buildTpslTrackingData = useCallback(
    (
      base: Omit<
        TPSLTrackingData,
        'entryPoint' | 'discoverySource' | 'perpDiscoverySource'
      >,
    ): TPSLTrackingData => ({
      ...base,
      ...(flowAttribution.entryPoint
        ? { entryPoint: flowAttribution.entryPoint }
        : {}),
      ...(flowAttribution.discoverySource
        ? { discoverySource: flowAttribution.discoverySource }
        : {}),
      ...(flowAttribution.perpDiscoverySource
        ? { perpDiscoverySource: flowAttribution.perpDiscoverySource }
        : {}),
    }),
    [flowAttribution],
  );

  return useMemo(
    () => ({
      flowAttribution,
      setFlowAttribution,
      syncUtmAttributionFromSearch,
      buildTrackingData,
      buildTpslTrackingData,
    }),
    [
      flowAttribution,
      setFlowAttribution,
      syncUtmAttributionFromSearch,
      buildTrackingData,
      buildTpslTrackingData,
    ],
  );
}
