import React, {
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import classnames from 'clsx';
import { CaipChainId } from '@metamask/utils';
import type { Hex } from '@metamask/utils';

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
import { getMultichainAccountAddressListReceivePagePath } from '../../../pages/multichain-accounts/multichain-account-address-list-page';
import Tooltip from '../../ui/tooltip';
import UserPreferencedCurrencyDisplay from '../user-preferenced-currency-display';
import { PRIMARY, SECONDARY } from '../../../helpers/constants/common';
import { trace, TraceName, TraceOperation } from '../../../../shared/lib/trace';
import {
  getShouldHideZeroBalanceTokens,
  getIsTestnet,
  getIsTokenNetworkFilterEqualCurrentNetwork,
  getChainIdsToPoll,
  getEnabledNetworksByNamespace,
  selectAnyEnabledNetworksAreAvailable,
} from '../../../selectors';
import { getPreferences } from '../../../../shared/lib/selectors/preferences';

import { AccountGroupBalance } from '../assets/account-group-balance/account-group-balance';
import { AccountGroupBalanceChange } from '../assets/account-group-balance-change/account-group-balance-change';

import {
  getMultichainShouldShowFiat,
  getMultichainIsTestnet,
} from '../../../selectors/multichain';
import { setPrivacyMode } from '../../../store/actions';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useAccountTotalCrossChainFiatBalance } from '../../../hooks/useAccountTotalCrossChainFiatBalance';

import { useGetFormattedTokensPerChain } from '../../../hooks/useGetFormattedTokensPerChain';
import { useMultichainSelector } from '../../../hooks/useMultichainSelector';
import { useRewardsModal } from '../../../hooks/rewards/useRewardsModal';
import { isZeroAmount } from '../../../helpers/utils/number-utils';
import { BalanceEmptyState } from '../balance-empty-state';
import {
  selectAccountGroupBalanceForEmptyState,
  selectAccountGroupBalanceIsLoadedForEmptyState,
  selectBalanceBySelectedAccountGroup,
} from '../../../selectors/assets';
import { getSelectedAccountGroup } from '../../../selectors/multichain-accounts/account-tree';
import { useAccountGroupBalanceDisplay } from '../assets/account-group-balance-change/useAccountGroupBalanceDisplay';
import { useDispatch } from '../../../store/hooks';
import { useAppLayout } from '../../../contexts/app-layout';
import { useAssetsHaveLoaded } from '../assets/hooks/useAssetsHaveLoaded';
import { selectCoreUxBalanceBreakdownEnabled } from '../../../selectors/balance-breakdown';
import { useBalanceBreakdown } from '../../../hooks/balance-breakdown/useBalanceBreakdown';
import {
  hasBalanceSliceValue,
  type BalanceBreakdown,
} from '../../../../shared/lib/balance-breakdown';
import { BalanceBreakdownRows } from '../balance-breakdown';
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

const BalanceOverviewSkeleton = () => (
  <Box
    className="wallet-overview__balance-skeleton flex w-full max-w-[400px] items-center self-start min-[491px]:self-center wide-layout:self-start"
    data-testid="coin-overview-balance-skeleton"
  >
    <Box className="wallet-overview__balance-skeleton-lines flex w-full flex-col items-start min-[491px]:items-center wide-layout:items-start">
      <Box className="flex h-14 items-center md:h-[75px]">
        <Skeleton className="h-14 w-[7rem] rounded-lg md:h-[75px]" />
      </Box>
      <Box className="flex h-6 items-center">
        <Skeleton className="h-4 w-52" />
      </Box>
    </Box>
  </Box>
);

export const LegacyAggregatedBalance = ({
  classPrefix,
  account,
  balance,
  balanceIsCached,
  handleSensitiveToggle,
}: {
  classPrefix: string;
  account: InternalAccount;
  balance: string;
  balanceIsCached: boolean;
  handleSensitiveToggle: () => void;
}) => {
  const isTokenNetworkFilterEqualCurrentNetwork = useSelector(
    getIsTokenNetworkFilterEqualCurrentNetwork,
  );
  const shouldHideZeroBalanceTokens = useSelector(
    getShouldHideZeroBalanceTokens,
  );
  const enabledNetworks = useSelector(getEnabledNetworksByNamespace);

  const allChainIDs = useSelector(getChainIdsToPoll) as string[];
  const shouldShowFiat = useMultichainSelector(
    getMultichainShouldShowFiat,
    account,
  );
  const { privacyMode, showNativeTokenAsMainBalance } =
    useSelector(getPreferences);
  const isTestnet = useSelector(getIsTestnet);

  const { formattedTokensWithBalancesPerChain } = useGetFormattedTokensPerChain(
    account,
    shouldHideZeroBalanceTokens,
    isTokenNetworkFilterEqualCurrentNetwork,
    allChainIDs,
  );

  const { totalFiatBalance } = useAccountTotalCrossChainFiatBalance(
    account,
    formattedTokensWithBalancesPerChain,
  );

  const anyEnabledNetworksAreAvailable = useSelector(
    selectAnyEnabledNetworksAreAvailable,
  );

  const showNativeTokenAsMain = useMemo(
    () =>
      showNativeTokenAsMainBalance && Object.keys(enabledNetworks).length === 1,
    [showNativeTokenAsMainBalance, enabledNetworks],
  );

  const isNotAggregatedFiatBalance = useMemo(
    () => !shouldShowFiat || showNativeTokenAsMain || isTestnet,
    [shouldShowFiat, showNativeTokenAsMain, isTestnet],
  );

  const balanceToDisplay = useMemo(
    () => (isNotAggregatedFiatBalance ? balance : totalFiatBalance),
    [isNotAggregatedFiatBalance, balance, totalFiatBalance],
  );

  const currencyDisplayType = useMemo((): typeof PRIMARY | typeof SECONDARY => {
    const isMultiNetwork = Object.keys(enabledNetworks).length > 1;
    if (isMultiNetwork && showNativeTokenAsMainBalance) {
      return SECONDARY;
    }
    return PRIMARY;
  }, [enabledNetworks, showNativeTokenAsMainBalance]);

  return (
    <Skeleton
      hideChildren={
        !anyEnabledNetworksAreAvailable && isZeroAmount(balanceToDisplay)
      }
      className="mb-1"
    >
      <UserPreferencedCurrencyDisplay
        style={{ display: 'contents' }}
        account={account}
        className={classnames(`${classPrefix}-overview__primary-balance`, {
          [`${classPrefix}-overview__cached-balance`]: balanceIsCached,
        })}
        data-testid={`${classPrefix}-overview__primary-currency`}
        value={balanceToDisplay}
        type={currencyDisplayType}
        ethNumberOfDecimals={4}
        hideTitle
        shouldCheckShowNativeToken
        isAggregatedFiatOverviewBalance={
          !showNativeTokenAsMain && !isTestnet && shouldShowFiat
        }
        privacyMode={privacyMode}
        onClick={handleSensitiveToggle}
      />
    </Skeleton>
  );
};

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
  // takes the breakdown across products. The asset loading signals stay the
  // only gate out of the skeleton, so the breakdown applies once the tokens
  // slice has loaded and never shows a total made of other products alone.
  const isBreakdownApplicable =
    balanceBreakdown !== undefined &&
    !showNativeTokenAsMain &&
    !isTestnet &&
    balanceBreakdown.slices.tokens.status === 'ready';
  const breakdownHero =
    isBreakdownApplicable && hasBalanceSliceValue[balanceBreakdown.hero.status]
      ? balanceBreakdown.hero
      : undefined;
  // Tokens loaded as empty while another product is still loading, which does
  // not yet prove the wallet is empty.
  const isBreakdownSettling =
    isBreakdownApplicable && balanceBreakdown.hero.status === 'loading';
  const breakdownHasBalance =
    breakdownHero !== undefined && breakdownHero.totalFiat !== 0;
  const hasBalance = hasTokenBalance || breakdownHasBalance;

  const period = '1d';
  const { isLoading: balanceIsLoading } = useAccountGroupBalanceDisplay(period);

  useRewardsModal();

  const aggregateFiatBalanceIsZero = isZeroAmount(
    selectedGroupBalance?.totalBalanceInUserCurrency ?? 0,
  );

  const shouldCheckBalanceState =
    Boolean(selectedAccountGroup) && !isTestnet && !balanceIsCached;

  const shouldDelayZeroFiatBalance =
    shouldCheckBalanceState &&
    !showNativeTokenAsMain &&
    !breakdownHasBalance &&
    ((hasTokenBalance && aggregateFiatBalanceIsZero) || isBreakdownSettling);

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

  const shouldShowBalanceLoadingState = useMemo(
    () =>
      isEvm &&
      ((shouldDelayZeroFiatBalance &&
        (!isZeroFiatBalanceDelayStateCurrent ||
          !hasZeroFiatBalanceDelayElapsed)) ||
        (shouldCheckBalanceState &&
          !hasBalance &&
          (balanceIsLoading || !balanceIsLoaded || !assetsHaveLoaded))),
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
  const balanceReady = !shouldShowBalanceLoadingState;

  useCoordinatedTrace({
    name: TraceName.HomepageSectionTimeToContent,
    op: TraceOperation.HomepageSectionPerformance,
    generationKey: `${selectedAccountGroup ?? 'none'}:${enabledNetworksDelayKey}`,
    ready: balanceReady,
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

  const renderPercentageAndAmountChange = () => (
    <AccountGroupBalanceChange
      period={period}
      deltaOverride={breakdownHero?.delta}
    />
  );

  const balanceSection: React.ReactNode = (
    <AccountGroupBalance
      classPrefix={classPrefix}
      balanceIsCached={balanceIsCached}
      handleSensitiveToggle={handleSensitiveToggle}
      balance={balance}
      chainId={chainId}
      totalOverride={breakdownHero?.totalFiat}
    />
  );

  let balanceContent = (
    <Tooltip
      position="top"
      title={t('balanceOutdated')}
      disabled={!balanceIsCached}
    >
      <div
        className={classnames(
          `${classPrefix}-overview__balance max-[490px]:items-start`,
          isWideLayout ? 'items-start' : 'items-center',
        )}
      >
        <div className={`${classPrefix}-overview__primary-container`}>
          {balanceSection}
          {balanceIsCached && !shouldShowBalanceEmptyState && (
            <span className={`${classPrefix}-overview__cached-star`}>*</span>
          )}
        </div>
        {!shouldShowBalanceEmptyState && renderPercentageAndAmountChange()}
      </div>
    </Tooltip>
  );

  if (shouldShowBalanceLoadingState) {
    balanceContent = <BalanceOverviewSkeleton />;
  } else if (shouldShowBalanceEmptyState) {
    balanceContent = (
      <BalanceEmptyState
        className={classnames('w-full max-w-[460px]', {
          'self-center': !isWideLayout,
          'self-start max-w-none': isWideLayout,
        })}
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
        balanceBreakdown ? (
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
