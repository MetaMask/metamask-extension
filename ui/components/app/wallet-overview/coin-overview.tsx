import React, {
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { CaipChainId } from '@metamask/utils';
import type { Hex } from '@metamask/byte-utils';

import { InternalAccount } from '@metamask/keyring-internal-api';
import { Box, Skeleton } from '@metamask/design-system-react';
import { useCoordinatedTrace } from '#ui/hooks/useTraceCoordinator';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { isEvmChainId } from '../../../../shared/lib/asset-utils';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';

import { I18nContext } from '../../../contexts/i18n';
import { getMultichainAccountAddressListReceivePagePath } from '../../../pages/multichain-accounts/multichain-account-address-list-page/multichain-account-address-list-page.utils';
import Tooltip from '../../ui/tooltip';
import { trace, TraceName, TraceOperation } from '../../../../shared/lib/trace';
import { getEnabledNetworksByNamespace } from '../../../selectors';
import { getPreferences } from '../../../../shared/lib/selectors/preferences';

import { AccountGroupBalance } from '../assets/account-group-balance/account-group-balance';
import { AccountGroupBalanceChange } from '../assets/account-group-balance-change/account-group-balance-change';

import { getMultichainIsTestnet } from '../../../selectors/multichain';
import { setPrivacyMode } from '../../../store/actions';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useRewardsModal } from '../../../hooks/rewards/useRewardsModal';
import { isZeroAmount } from '../../../helpers/utils/number-utils';
import { BalanceEmptyState } from '../balance-empty-state';
import {
  selectAccountGroupBalanceForEmptyState,
  selectAccountGroupBalanceIsLoadedForEmptyState,
  selectBalanceBySelectedAccountGroup,
} from '../../../selectors/assets';
import { getSelectedAccountGroup } from '../../../selectors/multichain-accounts/account-tree';
import { useAccountGroupLiveTotal } from '../../../hooks/assets/use-account-group-live-total';
import { useAccountGroupBalanceDisplay } from '../assets/account-group-balance-change/useAccountGroupBalanceDisplay';
import { useDispatch } from '../../../store/hooks';
import { useAppLayout } from '../../../contexts/app-layout';
import { useAssetsHaveLoaded } from '../assets/hooks/useAssetsHaveLoaded';
import { selectCoreUxBalanceBreakdownEnabled } from '../../../selectors/multichain/feature-flags';
import { useBalanceBreakdown } from '../../../hooks/balance-breakdown/useBalanceBreakdown';
import {
  BALANCE_SLICE_ORDER,
  hasBalanceSliceValue,
} from '../../../../shared/lib/balance-breakdown/constants';
import type { BalanceBreakdown } from '../../../../shared/lib/balance-breakdown/types';
import {
  BalanceBreakdownRows,
  getVisibleBalanceSliceKeys,
} from '../balance-breakdown/balance-breakdown-rows';
import WalletOverview from './wallet-overview';
import CoinButtons from './coin-buttons';

export type CoinOverviewProps = {
  account: InternalAccount;
  balance: string;
  balanceIsCached: boolean;
  className?: string;
  classPrefix?: string;
  chainId: CaipChainId | Hex;
  isBridgeChain: boolean;
  isSwapsChain: boolean;
  isSigningEnabled: boolean;
};

const ZERO_FIAT_BALANCE_DELAY_MS = 1500;

// Keeps the balance change row's height while the balance shimmers.
const BalanceChangeSkeleton = () => (
  <Box
    className="flex h-6 items-center"
    data-testid="coin-overview-balance-change-skeleton"
  >
    <Skeleton className="h-4 w-52" />
  </Box>
);

type CoinOverviewContentProps = CoinOverviewProps & {
  balanceBreakdown?: BalanceBreakdown;
};

const CoinOverviewContent = ({
  account,
  balance,
  balanceIsCached,
  className,
  classPrefix = 'coin',
  chainId,
  isBridgeChain,
  isSwapsChain,
  isSigningEnabled,
  balanceBreakdown,
}: CoinOverviewContentProps) => {
  const t: ReturnType<typeof useI18nContext> = useContext(I18nContext);
  const { isWideLayout } = useAppLayout();

  const { trackEvent, createEventBuilder } = useAnalytics();

  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { privacyMode, showNativeTokenAsMainBalance } =
    useSelector(getPreferences);
  const enabledNetworks = useSelector(getEnabledNetworksByNamespace);
  const showNativeTokenAsMain = useMemo(
    () =>
      Boolean(
        showNativeTokenAsMainBalance &&
        Object.keys(enabledNetworks).length === 1,
      ),
    [showNativeTokenAsMainBalance, enabledNetworks],
  );

  const selectedAccountGroup = useSelector(getSelectedAccountGroup);
  const hasTokenBalance = useSelector(selectAccountGroupBalanceForEmptyState);
  const balanceIsLoaded = useSelector(
    selectAccountGroupBalanceIsLoadedForEmptyState,
  );
  const assetsHaveLoaded = useAssetsHaveLoaded();
  const selectedGroupBalance = useSelector(selectBalanceBySelectedAccountGroup);
  const isTestnet = useSelector(getMultichainIsTestnet);
  const isEvm = isEvmChainId(chainId);

  // The hero keeps its native-token and testnet modes; only the fiat total
  // takes the breakdown across products.
  const breakdownHero =
    balanceBreakdown &&
    !showNativeTokenAsMain &&
    !isTestnet &&
    hasBalanceSliceValue[balanceBreakdown.hero.status]
      ? balanceBreakdown.hero
      : undefined;
  const breakdownHasBalance =
    breakdownHero !== undefined && breakdownHero.totalFiat !== 0;
  const hasBalance = hasTokenBalance || breakdownHasBalance;
  // An empty footer would still take a gap in the overview column once settled.
  const hasLoadingBreakdownSlice =
    balanceBreakdown !== undefined &&
    BALANCE_SLICE_ORDER.some(
      (key) =>
        balanceBreakdown.slices[key].isVisible &&
        balanceBreakdown.slices[key].status === 'loading',
    );
  const hasBreakdownRows =
    balanceBreakdown !== undefined &&
    (getVisibleBalanceSliceKeys(balanceBreakdown.slices).length > 0 ||
      hasLoadingBreakdownSlice);

  const { total: liveTotal, currency: liveTotalCurrency } =
    useAccountGroupLiveTotal();
  const {
    amountChange,
    percentChange,
    isLoading: balanceIsLoading,
  } = useAccountGroupBalanceDisplay('1d');

  const heroTotal = breakdownHero
    ? {
        fiatTotal: breakdownHero.totalFiat,
        currency: breakdownHero.userCurrency,
      }
    : {
        fiatTotal: liveTotal,
        currency: liveTotalCurrency,
      };

  const heroChange = breakdownHero?.delta
    ? {
        amountChange: breakdownHero.delta.amount,
        percentChange: breakdownHero.delta.percent ?? 0,
        isLoading: false,
      }
    : {
        amountChange,
        percentChange,
        isLoading: balanceIsLoading,
      };

  useRewardsModal();

  const aggregateFiatBalanceIsZero = isZeroAmount(
    selectedGroupBalance?.totalBalanceInUserCurrency ?? 0,
  );

  const shouldCheckBalanceState =
    Boolean(selectedAccountGroup) && !isTestnet && !balanceIsCached;

  const shouldDelayZeroFiatBalance =
    shouldCheckBalanceState &&
    !showNativeTokenAsMain &&
    hasTokenBalance &&
    !breakdownHasBalance &&
    aggregateFiatBalanceIsZero;

  const enabledNetworksDelayKey = useMemo(
    () =>
      Object.entries(enabledNetworks)
        .map(([namespace, networks]) => {
          const enabledChainIds = Object.entries(networks)
            .filter(([, isEnabled]) => isEnabled)
            .map(([enabledChainId]) => enabledChainId)
            .sort((firstChainId, secondChainId) =>
              firstChainId.localeCompare(secondChainId),
            )
            .join(',');

          return `${namespace}:${enabledChainIds}`;
        })
        .sort((firstNetwork, secondNetwork) =>
          firstNetwork.localeCompare(secondNetwork),
        )
        .join('|'),
    [enabledNetworks],
  );

  const [hasZeroFiatBalanceDelayElapsed, setHasZeroFiatBalanceDelayElapsed] =
    useState(false);
  const [prevDelayKey, setPrevDelayKey] = useState(enabledNetworksDelayKey);
  const [prevShouldDelayZeroFiatBalance, setPrevShouldDelayZeroFiatBalance] =
    useState(shouldDelayZeroFiatBalance);

  if (
    enabledNetworksDelayKey !== prevDelayKey ||
    shouldDelayZeroFiatBalance !== prevShouldDelayZeroFiatBalance
  ) {
    setPrevDelayKey(enabledNetworksDelayKey);
    setPrevShouldDelayZeroFiatBalance(shouldDelayZeroFiatBalance);
    setHasZeroFiatBalanceDelayElapsed(false);
  }

  const isZeroFiatBalanceDelayStateCurrent =
    enabledNetworksDelayKey === prevDelayKey &&
    shouldDelayZeroFiatBalance === prevShouldDelayZeroFiatBalance;

  useEffect(() => {
    if (!shouldDelayZeroFiatBalance) {
      return undefined;
    }

    const timeoutId = setTimeout(() => {
      setHasZeroFiatBalanceDelayElapsed(true);
    }, ZERO_FIAT_BALANCE_DELAY_MS);

    return () => clearTimeout(timeoutId);
  }, [enabledNetworksDelayKey, shouldDelayZeroFiatBalance]);

  const isBreakdownHeroLoading = balanceBreakdown?.hero.status === 'loading';

  const shouldShowBalanceLoadingState = useMemo(
    () =>
      isEvm &&
      ((shouldDelayZeroFiatBalance &&
        (!isZeroFiatBalanceDelayStateCurrent ||
          !hasZeroFiatBalanceDelayElapsed)) ||
        (shouldCheckBalanceState &&
          !hasBalance &&
          (balanceIsLoading ||
            !balanceIsLoaded ||
            !assetsHaveLoaded ||
            isBreakdownHeroLoading))),
    [
      isEvm,
      shouldDelayZeroFiatBalance,
      isZeroFiatBalanceDelayStateCurrent,
      hasZeroFiatBalanceDelayElapsed,
      shouldCheckBalanceState,
      hasBalance,
      balanceIsLoading,
      balanceIsLoaded,
      assetsHaveLoaded,
      isBreakdownHeroLoading,
    ],
  );

  const shouldShowBalanceEmptyState = useMemo(
    () =>
      isEvm &&
      shouldCheckBalanceState &&
      !hasBalance &&
      !shouldShowBalanceLoadingState,
    [isEvm, shouldCheckBalanceState, hasBalance, shouldShowBalanceLoadingState],
  );
  useCoordinatedTrace({
    name: TraceName.HomepageSectionTimeToContent,
    op: TraceOperation.HomepageSectionPerformance,
    generationKey: `${selectedAccountGroup ?? 'none'}:${enabledNetworksDelayKey}`,
    ready: !shouldShowBalanceLoadingState,
    sectionId: 'balance',
    data: {
      success: true,
      contentState: shouldShowBalanceEmptyState ? 'empty' : 'filled',
    },
  });

  const handleSensitiveToggle = useCallback(() => {
    dispatch(setPrivacyMode(!privacyMode));
  }, [dispatch, privacyMode]);

  const handleReceiveOnClick = useCallback(() => {
    trace({ name: TraceName.ReceiveModal });
    trackEvent(
      createEventBuilder(MetaMetricsEventName.NavReceiveButtonClicked)
        .addCategory(MetaMetricsEventCategory.Navigation)
        .addProperties({
          text: 'Receive',
          location: 'balance_empty_state',
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          chain_id: chainId,
        })
        .build(),
    );

    if (selectedAccountGroup) {
      // Navigate to the multichain address list page with receive source
      navigate(
        getMultichainAccountAddressListReceivePagePath(selectedAccountGroup),
      );
    }
  }, [selectedAccountGroup, navigate, trackEvent, chainId, createEventBuilder]);

  const balanceSection: React.ReactNode = (
    <AccountGroupBalance
      classPrefix={classPrefix}
      balanceIsCached={balanceIsCached}
      handleSensitiveToggle={handleSensitiveToggle}
      evmNativeBalance={balance}
      chainId={chainId}
      fiatTotal={heroTotal.fiatTotal}
      currency={heroTotal.currency}
      isLoading={shouldShowBalanceLoadingState}
    />
  );

  let balanceContent = (
    <Tooltip
      position="top"
      title={t('balanceOutdated')}
      disabled={!balanceIsCached}
    >
      <div className={`${classPrefix}-overview__balance items-start`}>
        <div className={`${classPrefix}-overview__primary-container`}>
          {balanceSection}
          {balanceIsCached && !shouldShowBalanceEmptyState && (
            <span className={`${classPrefix}-overview__cached-star`}>*</span>
          )}
        </div>
        {shouldShowBalanceLoadingState && <BalanceChangeSkeleton />}
        {!shouldShowBalanceLoadingState && !shouldShowBalanceEmptyState && (
          <AccountGroupBalanceChange
            amountChange={heroChange.amountChange}
            percentChange={heroChange.percentChange}
            currency={heroTotal.currency}
            isLoading={heroChange.isLoading}
          />
        )}
      </div>
    </Tooltip>
  );

  if (shouldShowBalanceEmptyState) {
    balanceContent = (
      <BalanceEmptyState
        className="w-full"
        data-testid="coin-overview-balance-empty-state"
        onClickReceive={handleReceiveOnClick}
      />
    );
  }

  return (
    <WalletOverview
      balance={balanceContent}
      buttons={
        <CoinButtons
          {...{
            account,
            trackingLocation: 'home',
            chainId,
            isSwapsChain,
            isSigningEnabled,
            isBridgeChain,
            classPrefix,
          }}
          showAsPills={isWideLayout}
        />
      }
      footer={
        hasBreakdownRows ? (
          <BalanceBreakdownRows breakdown={balanceBreakdown} />
        ) : undefined
      }
      className={className}
    />
  );
};

const CoinOverviewWithBalanceBreakdown = (props: CoinOverviewProps) => {
  const balanceBreakdown = useBalanceBreakdown();
  return <CoinOverviewContent {...props} balanceBreakdown={balanceBreakdown} />;
};

export const CoinOverview = (props: CoinOverviewProps) => {
  const isBalanceBreakdownEnabled = useSelector(
    selectCoreUxBalanceBreakdownEnabled,
  );
  return isBalanceBreakdownEnabled ? (
    <CoinOverviewWithBalanceBreakdown {...props} />
  ) : (
    <CoinOverviewContent {...props} />
  );
};
