import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import type { PositionResponse } from '@metamask/money-account-api-data-service';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import {
  formatApyPercent,
  getMoneyVaultState,
  getVaultPresence,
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
import { submitRequestToBackground } from '../../store/background-connection';
import { useMoneyAccountAvailability } from './use-money-account-availability';
import { useMoneyPremiumVaultRate } from './useMoneyPremiumVaultRate';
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

function useIsOnline(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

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
  const isEntitled = useSelector(getHasMoneyAccountPremiumApyEntitlement);
  const { availability, isLoading: isAvailabilityLoading } =
    useMoneyAccountAvailability({ enabled });
  const normalizedAddress = availability.isAvailable
    ? availability.address.toLowerCase()
    : undefined;
  const baseVaultAddress = useSelector(
    selectMoneyAccountVaultConfig,
  )?.boringVault;
  const premiumVaultAddress = useSelector(
    selectMoneyAccountPremiumVaultConfig,
  )?.boringVault;

  const isOnline = useIsOnline();
  const [isMigrating, setIsMigrating] = useState(false);

  const shouldFetch = Boolean(enabled && normalizedAddress);
  let refetchInterval: number | false = false;
  if (isOnline) {
    refetchInterval = isMigrating
      ? MIGRATING_POLL_INTERVAL_MS
      : SETTLED_POLL_INTERVAL_MS;
  }

  const { baseApyDecimal, isBaseApyLoading } = useMoneyVaultApy({
    enabled,
    positionsRefetchInterval: false,
  });

  const positionsQuery = useQuery<PositionResponse>({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
      normalizedAddress ?? '',
    ],
    enabled: shouldFetch,
    refetchInterval,
  });

  const positions = positionsQuery.data?.positions;
  const { inBase, inPremium } = getVaultPresence({
    positions,
    baseVaultAddress,
    premiumVaultAddress,
  });
  const needsPremiumRate = isEntitled || (inPremium && !inBase);

  const premiumRate = useMoneyPremiumVaultRate({
    enabled: enabled && needsPremiumRate,
    vaultAddress: premiumVaultAddress,
    refetchInterval: false,
  });

  const vaultState = getMoneyVaultState({
    isEntitled,
    positions,
    // Keep cached positions on transient refetch errors so APY does not flip
    // to the target vault mid-migration.
    positionsUnavailable: positions === undefined,
    baseVaultAddress,
    premiumVaultAddress,
    baseApyDecimal,
    premiumApyDecimal: premiumRate.apyDecimal,
  });

  const nextIsMigrating =
    vaultState.status === MoneyVaultStatus.Upgrading ||
    vaultState.status === MoneyVaultStatus.Downgrading;

  if (isMigrating !== nextIsMigrating) {
    setIsMigrating(nextIsMigrating);
  }

  const prevEntitledRef = useRef(isEntitled);
  useEffect(() => {
    if (prevEntitledRef.current === isEntitled) {
      return;
    }
    prevEntitledRef.current = isEntitled;
    if (!normalizedAddress) {
      return;
    }
    submitRequestToBackground('MoneyAccountApiDataService:invalidateQueries', [
      {
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
          normalizedAddress,
        ],
      },
    ]).catch(() => undefined);
  }, [isEntitled, normalizedAddress]);

  useEffect(() => {
    if (positionsQuery.isError) {
      reportMoneyQueryErrorOnce(
        'fetchVaultStatePositions',
        '[Money Account] Vault positions fetch failed',
        positionsQuery.error,
        { query: 'fetchPositions' },
      );
    } else if (positionsQuery.data !== undefined) {
      clearReportedMoneyQueryError('fetchVaultStatePositions');
    }
  }, [positionsQuery.isError, positionsQuery.error, positionsQuery.data]);

  const isWaitingForPositions =
    positions === undefined &&
    ((enabled && isAvailabilityLoading) ||
      (shouldFetch && positionsQuery.isLoading));
  const apyDecimal = isWaitingForPositions
    ? undefined
    : vaultState.effectiveApyDecimal;
  const apyPercent = toApyPercent(apyDecimal);
  const apyPercentFormatted = formatApyPercent(apyPercent);

  const isLoading =
    (enabled && isAvailabilityLoading) ||
    (shouldFetch && positionsQuery.isLoading) ||
    (vaultState.usesBaseApy && isBaseApyLoading) ||
    (needsPremiumRate &&
      premiumRate.isLoading &&
      premiumRate.apyDecimal === undefined);

  return {
    currentVault: vaultState.currentVault,
    status: vaultState.status,
    apyDecimal,
    apyPercent,
    apyPercentFormatted,
    isLoading,
    isPositionsError: positionsQuery.isError && positions === undefined,
    refetchPositions: () => {
      positionsQuery.refetch();
    },
  };
}
