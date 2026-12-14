import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import type { PositionResponse } from '@metamask/money-account-api-data-service';
import { useQueryClient } from '@tanstack/react-query';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import {
  formatApyPercent,
  getMoneyVaultState,
  MoneyVaultKind,
  MoneyVaultStatus,
  toApyPercent,
} from '../../helpers/money/money-vault-state';
import {
  clearReportedMoneyQueryError,
  reportMoneyQueryErrorOnce,
} from '../../helpers/money/report-money-error';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../selectors/money/money-account-feature-flags';
import { getHasMoneyAccountPremiumApyEntitlement } from '../../selectors/subscription';
import { useMoneyAccountAvailability } from './use-money-account-availability';
import { useMoneyVaultApy } from './useMoneyVaultApy';

const SETTLED_POLL_INTERVAL_MS = 5 * 60 * 1000;
const MIGRATING_POLL_INTERVAL_MS = 30 * 1000;

export type UseMoneyVaultStateOptions = {
  enabled?: boolean;
};

export type UseMoneyVaultStateResult = {
  currentVault: MoneyVaultKind;
  status: MoneyVaultStatus;
  apyDecimal: number | undefined;
  apyPercent: number | undefined;
  apyPercentFormatted: string | undefined;
  isLoading: boolean;
  isPositionsError: boolean;
  refetchPositions: () => void;
};

/**
 * Reconciles subscriber `premiumApy` entitlement with live `FETCH_POSITIONS`
 * holdings to produce the authoritative vault status and effective APY.
 *
 * Polls faster (30s) while funds are migrating (`Upgrading` / `Downgrading`),
 * pauses while offline, invalidates cached positions when entitlement flips,
 * and preserves cached positions across transient refetch errors.
 *
 * @param options - Query controls.
 * @param options.enabled - Whether to fetch vault positions and APY.
 * @returns Reconciled vault status, effective APY, loading, and error controls.
 */
export function useMoneyVaultState({
  enabled = true,
}: UseMoneyVaultStateOptions = {}): UseMoneyVaultStateResult {
  const queryClient = useQueryClient();
  const isEntitled = useSelector(getHasMoneyAccountPremiumApyEntitlement);
  const {
    availability,
    isLoading: isAvailabilityLoading,
    isPaused: isAvailabilityPaused,
  } = useMoneyAccountAvailability({ enabled });
  const normalizedAddress = availability.isAvailable
    ? availability.address.toLowerCase()
    : undefined;
  const baseVaultAddress = useSelector(
    selectMoneyAccountVaultConfig,
  )?.boringVault;
  const premiumVaultAddress = useSelector(
    selectMoneyAccountPremiumVaultConfig,
  )?.boringVault;
  const { baseApyDecimal, premiumApyDecimal, isBaseApyLoading, isApyLoading } =
    useMoneyVaultApy({ enabled });

  const resolveVault = (positions: PositionResponse['positions'] | undefined) =>
    getMoneyVaultState({
      isEntitled,
      positions,
      baseVaultAddress,
      premiumVaultAddress,
      baseApyDecimal,
      premiumApyDecimal,
    });
  const shouldFetch = Boolean(enabled && normalizedAddress);
  const positionsQuery = useQuery<PositionResponse>({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
      normalizedAddress ?? '',
    ],
    enabled: shouldFetch,
    refetchInterval: (query) => {
      const { status } = resolveVault(query.state.data?.positions);
      return status === MoneyVaultStatus.Upgrading ||
        status === MoneyVaultStatus.Downgrading
        ? MIGRATING_POLL_INTERVAL_MS
        : SETTLED_POLL_INTERVAL_MS;
    },
  });

  const prevEntitledRef = useRef(isEntitled);
  useEffect(() => {
    if (
      !enabled ||
      !normalizedAddress ||
      prevEntitledRef.current === isEntitled
    ) {
      return;
    }
    prevEntitledRef.current = isEntitled;
    // The UI client forwards options over JSON-RPC; pass {} rather than null.
    queryClient
      .invalidateQueries(
        {
          queryKey: [
            MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
            normalizedAddress,
          ],
        },
        {},
      )
      .catch(() => undefined);
  }, [enabled, isEntitled, normalizedAddress, queryClient]);

  useEffect(() => {
    if (!shouldFetch) {
      return;
    }
    if (positionsQuery.isError) {
      reportMoneyQueryErrorOnce(
        'fetchVaultStatePositions',
        '[Money Account] Vault positions fetch failed',
        positionsQuery.error,
        { query: 'fetchPositions' },
      );
    } else if (
      positionsQuery.isSuccess &&
      positionsQuery.fetchStatus === 'idle'
    ) {
      clearReportedMoneyQueryError('fetchVaultStatePositions');
    }
  }, [
    shouldFetch,
    positionsQuery.isError,
    positionsQuery.error,
    positionsQuery.isSuccess,
    positionsQuery.fetchStatus,
  ]);

  // A refetch failure doesn't invalidate the last known holding.
  const positions = positionsQuery.data?.positions;
  const vaultState = resolveVault(positions);
  const isWaitingForPositions =
    positions === undefined &&
    ((enabled && (isAvailabilityLoading || isAvailabilityPaused)) ||
      (shouldFetch && positionsQuery.isPending));
  const apyDecimal = isWaitingForPositions
    ? undefined
    : vaultState.effectiveApyDecimal;
  const apyPercent = toApyPercent(apyDecimal);
  const isLoading =
    isWaitingForPositions ||
    (apyDecimal === undefined &&
      (vaultState.usesBaseApy ? isBaseApyLoading : isApyLoading));

  return {
    currentVault: vaultState.currentVault,
    status: vaultState.status,
    apyDecimal,
    apyPercent,
    apyPercentFormatted: formatApyPercent(apyPercent),
    isLoading,
    isPositionsError: positionsQuery.isError && positions === undefined,
    refetchPositions: () => {
      positionsQuery.refetch();
    },
  };
}
