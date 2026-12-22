import { getNativeTokenAddress } from '@metamask/assets-controllers';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  AvatarNetwork,
  AvatarNetworkSize,
  FontWeight,
  Skeleton,
  Text,
  TextButton,
  TextButtonSize,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import {
  BtcMethod,
  EthMethod,
  SolMethod,
  TrxAccountType,
} from '@metamask/keyring-api';
import { InternalAccount } from '@metamask/keyring-internal-api';
import {
  type CaipAssetType,
  type CaipChainId,
  Hex,
  isCaipAssetType,
  isCaipChainId,
  parseCaipAssetType,
} from '@metamask/utils';
import React, {
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { useParams } from 'react-router-dom';
import { AssetType } from '../../../../shared/constants/transaction';
import { DEFAULT_ROUTE } from '../../../helpers/constants/routes';
import {
  isEvmChainId,
  isNativeCaipAssetId,
  toAssetId,
} from '../../../../shared/lib/asset-utils';
import { endTrace, TraceName } from '../../../../shared/lib/trace';
import { hexToDecimal } from '../../../../shared/lib/conversion.utils';
import { toChecksumHexAddress } from '../../../../shared/lib/hexstring-utils';
import TokenCell from '../../../components/app/assets/token-cell';
import { isArcUsdcForBridge } from '../../../components/app/assets/enablement/arc';
import { MarketClosedModal } from '../../../components/app/assets/market-closed-modal';
import { type TokenWithFiatAmount } from '../../../components/app/assets/types';
import CoinButtons from '../../../components/app/wallet-overview/coin-buttons';
import { StockBadge } from '../../../components/app/assets/stock-badge/stock-badge';
import { AddressCopyButton } from '../../../components/multichain';
// eslint-disable-next-line import-x/no-restricted-paths
import { ActivityList } from '../../activity/activity-list';
import { getCurrentCurrency } from '../../../ducks/metamask/metamask';
import { getPortfolioUrl } from '../../../helpers/utils/portfolio';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { useInAppBack } from '../../../hooks/useInAppBack';
import { useMultichainSelector } from '../../../hooks/useMultichainSelector';
import { useTokenAssetQuery } from '../../../hooks/token-asset/useTokenAssetQuery';
import { transitionBack } from '../../../components/ui/transition';
import {
  getDataCollectionForMarketing,
  getIsBridgeChain,
  getIsSwapsChain,
  getAnalyticsId,
  getConsentDecisionMade,
  getOptedIn,
  getPrivacyMode,
  getShowFiatInTestnets,
  getUseExternalServices,
} from '../../../selectors';
import { getIsAdvancedChartsEnabled } from '../../../selectors/multichain/feature-flags';
import {
  getAsset,
  getAssetsBySelectedAccountGroup,
  getAssetsPrice,
} from '../../../selectors/assets';
import {
  getMultichainIsTestnet,
  getMultichainNetworkConfigurationsByChainId,
  getMultichainShouldShowFiat,
  getMultichainIsTron,
} from '../../../selectors/multichain';
import { useImageForChainId } from '../../../hooks/useImageForChainId';
import { getInternalAccountBySelectedAccountGroupAndCaip } from '../../../selectors/multichain-accounts/account-tree';
import { selectIsMusdConversionFlowEnabled } from '../../../selectors/musd';
import { useSafeChains } from '../../../components/multichain/networks-form/use-safe-chains';
import { readAssetsPricePercentChange1d } from '../../../../shared/lib/token-price';
import {
  readLiveQuotes,
  useMarketStats,
} from '../../../hooks/assets/market-stats';
import { useCurrentPrice } from '../hooks/useCurrentPrice';
import { useSpendableBalance } from '../hooks/useSpendableBalance';
import { useAssetPerpsMarket } from '../hooks/useAssetPerpsMarket';
import { usePerpsPositionForAsset } from '../../../hooks/perps/usePerpsPositionForAsset';
import { PerpsViewStreamBoundary } from '../../../components/app/perps/perps-view-stream-boundary';
import { getIsAssetRequireActivate } from '../../../selectors/stellar-assets';
import { isNativeAsset, type Asset } from '../types/asset';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0021): route-isolation backlog
import { useRWAToken } from '../../bridge/hooks/useRWAToken';
import { useMusdCtaVisibility } from '../../../hooks/musd';
import { MusdAssetCta } from '../../../components/app/musd';
import { MoneyEarnBanner } from '../../../components/app/money/money-earn-banner';
import {
  MoneyAssetOverviewBalanceApy,
  MoneyAssetOverviewBalanceCta,
  MoneyAssetOverviewBalanceCtaSkeleton,
  MoneyAssetOverviewBalanceDescription,
  MoneyAssetOverviewBalanceDescriptionSkeleton,
} from '../../../components/app/money/money-asset-overview-balance-cta';
import { useMoneyAssetOverviewBalanceCta } from '../../../hooks/money/use-money-asset-overview-ctas';
import { isMusdToken } from '../../../components/app/musd/constants';
import { processAssetParams } from '../util';
import { AssetInactiveBadge } from '../../../components/app/assets/asset-inactive-badge/asset-inactive-badge';
import { AssetMarketDetails } from './asset-market-details';
import { AssetPageHeader } from './asset-page-header';
import { AssetPerpsPositionSection } from './asset-perps-position-section';
import { AssetStickyActions } from './asset-sticky-actions';
import AssetChart from './chart/asset-chart';
import AdvancedChartSection from './chart/advanced-chart-section';
import { MarketClosedActionButton } from './market-closed-action-button';
import TokenButtons from './token-buttons';
import { AssetActivateCard } from './asset-activation-card';
import { SpendableBalanceSection } from './spendable-balance-section';
import { TronDailyResources } from './tron-daily-resources';
import { MusdPositionSection } from './musd-position-section';
import {
  AssetPageSecurityTrustBanner,
  AssetPageSecurityTrustHeaderBadge,
  AssetPageSecurityTrustProvider,
  AssetPageSecurityTrustSection,
} from './security-trust';

/**
 * Activates live Perps stream emission while the asset page is resolving or
 * showing Perps UI, so position lookup can run in parallel with the market
 * match instead of waiting until Long / Short mount.
 *
 * @param props - Wrapper props
 * @param props.enabled - Whether a Perps market is loading or already matched
 * @param props.children - Action row and optional position section
 */
const MaybePerpsViewStreamBoundary = ({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) => {
  if (!enabled) {
    return <>{children}</>;
  }
  return <PerpsViewStreamBoundary>{children}</PerpsViewStreamBoundary>;
};

/**
 * Returns the route CAIP-19 id when it is the native asset of the page chain.
 * Returns an empty string otherwise, so callers fall back to the first native
 * asset of the chain.
 *
 * @param decodedAsset - The decoded asset route param.
 * @param caipChainId - The CAIP-2 chain id of the asset page.
 */
const getRouteNativeAssetId = (
  decodedAsset: string | undefined,
  caipChainId: CaipChainId,
): string => {
  if (
    !decodedAsset ||
    !isCaipAssetType(decodedAsset) ||
    !isNativeCaipAssetId(decodedAsset)
  ) {
    return '';
  }
  return parseCaipAssetType(decodedAsset).chainId === caipChainId
    ? decodedAsset
    : '';
};

// TODO BIP44 Refactor: BIP-44 has been enabled and is stable, this page needs a significant refactor to remove confusing branching logic
const AssetPage = ({
  asset,
  optionsButton,
}: {
  asset: Asset;
  optionsButton: React.ReactNode;
}) => {
  const t = useI18nContext();
  const { decodedAsset } = processAssetParams(useParams());
  const currency = useSelector(getCurrentCurrency);
  const isAdvancedChartsEnabled = useSelector(getIsAdvancedChartsEnabled);
  const isEvm = isEvmChainId(asset.chainId);
  const accountGroupIdAssets = useSelector(getAssetsBySelectedAccountGroup);
  const caipChainId = useMemo(
    () =>
      isCaipChainId(asset.chainId)
        ? asset.chainId
        : formatChainIdToCaip(asset.chainId),
    [asset.chainId],
  );
  const selectSelectedAccount = useMemo(
    () =>
      (
        state: Parameters<
          typeof getInternalAccountBySelectedAccountGroupAndCaip
        >[0],
      ) =>
        getInternalAccountBySelectedAccountGroupAndCaip(state, caipChainId),
    [caipChainId],
  );
  const selectedAccount = useSelector(selectSelectedAccount) as InternalAccount;

  useEffect(() => {
    endTrace({ name: TraceName.AssetDetails });
  }, []);

  const { chainId, type, symbol, name, image } = asset;
  const tokenAddress =
    asset.type === AssetType.token ? asset.address : undefined;
  const aggregators =
    asset.type === AssetType.token ? asset.aggregators : undefined;

  const selectIsSwapsChain = useMemo(
    () => (state: Parameters<typeof getIsSwapsChain>[0]) =>
      getIsSwapsChain(state, chainId),
    [chainId],
  );
  const isSwapsChain = useSelector(selectIsSwapsChain);
  const selectIsBridgeChain = useMemo(
    () => (state: Parameters<typeof getIsBridgeChain>[0]) =>
      getIsBridgeChain(state, chainId),
    [chainId],
  );
  const isBridgeChain = useSelector(selectIsBridgeChain);

  const isSigningEnabled = useMemo(
    () =>
      selectedAccount.methods.includes(EthMethod.SignTransaction) ||
      selectedAccount.methods.includes(EthMethod.SignUserOperation) ||
      selectedAccount.methods.includes(SolMethod.SignTransaction) ||
      selectedAccount.methods.includes(BtcMethod.SignPsbt) ||
      selectedAccount.type === TrxAccountType.Eoa,
    [selectedAccount.methods, selectedAccount.type],
  );

  const isTestnet = useMultichainSelector(getMultichainIsTestnet);
  const shouldShowFiat = useMultichainSelector(getMultichainShouldShowFiat);
  const isMainnet = !isTestnet;
  // Check if show conversion is enabled
  const showFiatInTestnets = useSelector(getShowFiatInTestnets);

  // mUSD CTA visibility check
  const { shouldShowAssetOverviewCta: checkMusdCtaVisibility } =
    useMusdCtaVisibility();

  const isMusdFlowEnabled = useSelector(selectIsMusdConversionFlowEnabled);
  const showFiat =
    shouldShowFiat && (isMainnet || (isTestnet && showFiatInTestnets));

  const consentDecisionMade = useSelector(getConsentDecisionMade);
  const isOptedIn = useSelector(getOptedIn);
  const isMetaMetricsEnabled = useMemo(
    () => consentDecisionMade && isOptedIn,
    [consentDecisionMade, isOptedIn],
  );
  const isMarketingEnabled = useSelector(getDataCollectionForMarketing);
  const analyticsId = useSelector(getAnalyticsId);

  let address =
    (() => {
      if (tokenAddress) {
        return isEvm ? toChecksumHexAddress(tokenAddress) : tokenAddress;
      }
      if (isEvm) {
        return getNativeTokenAddress(chainId);
      }
      // Resolve the non-EVM native asset from the route, not from the globally
      // selected account/network, which may point at a different chain.
      return getRouteNativeAssetId(decodedAsset, caipChainId);
    })() ?? '';

  const shouldShowContractAddress = type === AssetType.token;
  const contractAddress = useMemo(() => {
    if (shouldShowContractAddress && tokenAddress) {
      return isEvm
        ? toChecksumHexAddress(tokenAddress)
        : parseCaipAssetType(address as CaipAssetType).assetReference;
    }
    return '';
  }, [shouldShowContractAddress, isEvm, tokenAddress, address]);

  const {
    currentPrice,
    marketData,
    pricePercentChange1d: spotPercentChange1d,
  } = useCurrentPrice(asset);

  const assetWithBalance = accountGroupIdAssets[chainId]?.find(
    (item) =>
      item.assetId.toLowerCase() === address.toLowerCase() ||
      isArcUsdcForBridge(chainId, address, item) ||
      // TODO: This is a workaround for non-evm native assets, as the address that is received here is blank
      (!address && !isEvm && item.isNative),
  );

  // Display historical data for non-evm token without a balance
  address = assetWithBalance?.assetId || address;
  const assetId = assetWithBalance?.assetId || '';
  const balance = assetWithBalance?.balance ?? '0';
  const tokenHexBalance = assetWithBalance?.rawBalance as string;

  const shouldShowSpendingCaps = isEvm;
  const portfolioSpendingCapsUrl = useMemo(
    () =>
      getPortfolioUrl(
        '',
        'asset_page',
        analyticsId,
        isMetaMetricsEnabled === true,
        isMarketingEnabled === true,
        selectedAccount.address,
        'spending-caps',
      ),
    [
      selectedAccount.address,
      isMarketingEnabled,
      isMetaMetricsEnabled,
      analyticsId,
    ],
  );

  const networkConfigurationsByChainId = useSelector(
    getMultichainNetworkConfigurationsByChainId,
  );
  const caipAssetId = isEvm
    ? toAssetId(address, caipChainId)
    : (decodedAsset as CaipAssetType);
  // A holding uses the market-stats price for fiat and the 1d change. An
  // empty balance stays on the polled price. The chart header price is OHLCV.
  const selectLiveQuote = useCallback(
    (quotes: Parameters<typeof readLiveQuotes>[0]) =>
      readLiveQuotes(quotes, [caipAssetId]),
    [caipAssetId],
  );
  const [liveQuote] = useMarketStats(selectLiveQuote);
  const liveUnitPrice = liveQuote?.price;
  const assetsPrice = useSelector(getAssetsPrice);
  // One 1d change for the header and Your Balance. A token the account does
  // not hold is absent from assetsPrice, so the spot-price response fills the
  // gap until the first market-stats quote arrives.
  const percentChange1d =
    liveQuote?.pricePercentChange1d ??
    readAssetsPricePercentChange1d(assetsPrice, caipAssetId) ??
    spotPercentChange1d;
  const heldAmount = Number(balance);
  const holdsAsset = Number.isFinite(heldAmount) && heldAmount > 0;
  const polledFiat = assetWithBalance?.fiat?.balance ?? 0;
  const tokenFiatAmount =
    holdsAsset && liveUnitPrice !== undefined
      ? heldAmount * liveUnitPrice
      : polledFiat;

  const securityTrustToken = useMemo(
    () => ({
      symbol,
      name,
      chainId: caipChainId,
      address,
      decimals: asset.decimals,
      isNative: type === AssetType.native,
      image,
    }),
    [address, asset.decimals, caipChainId, image, name, symbol, type],
  );

  const networkName = networkConfigurationsByChainId[chainId]?.name;
  const tokenChainImage = useImageForChainId(chainId);

  const selectBip44Asset = useMemo(
    () => (state: Parameters<typeof getAsset>[0]) =>
      getAsset(state, address, chainId),
    [address, chainId],
  );
  const bip44Asset = useSelector(selectBip44Asset);
  const stateRwaData =
    assetWithBalance?.rwaData ?? bip44Asset?.rwaData ?? asset.rwaData;
  const isExternalServicesEnabled = useSelector(getUseExternalServices);
  const shouldFetchTokenAsset =
    isExternalServicesEnabled && type !== AssetType.native;
  const tokenAssetQuery = useTokenAssetQuery({
    assetId: caipAssetId,
    fetchOnMiss: shouldFetchTokenAsset,
    enabled: shouldFetchTokenAsset,
  });
  const rwaData = stateRwaData ?? tokenAssetQuery.data?.rwaData;
  const updatedAsset: Asset = {
    ...asset,
    rwaData,
    balance: {
      value: hexToDecimal(tokenHexBalance),
      display: balance,
      fiat: String(tokenFiatAmount),
    },
  };

  // Prefer the route/computed CAIP id so Stellar activation and spendable-balance
  // lookups still work when the asset is not yet in the account group (empty assetId).
  const resolvedAssetId = (caipAssetId ||
    bip44Asset?.assetId ||
    assetId) as CaipAssetType;

  const isAssetInactive = useSelector((state) =>
    getIsAssetRequireActivate(state, {
      assetId: resolvedAssetId,
    }),
  );

  const spendableBalanceData = useSpendableBalance({
    assetId: resolvedAssetId,
  });
  const showSpendableBalance = spendableBalanceData.hasSpendableBalance;

  const tokenWithFiatAmount = useMemo(
    () => ({
      address: isEvm ? address : assetId,
      chainId,
      symbol,
      image,
      title: name ?? symbol,
      tokenFiatAmount: showFiat ? tokenFiatAmount : null,
      pricePercentChange1d: percentChange1d,
      string: balance ? balance.toString() : '',
      decimals: asset.decimals,
      aggregators: aggregators ?? [],
      isNative: type === AssetType.native,
      balance,
      secondary: balance ? Number(balance) : 0,
      accountType: bip44Asset?.accountType,
      assetId: bip44Asset?.assetId ?? assetId,
      rwaData,
    }),
    [
      isEvm,
      address,
      assetId,
      chainId,
      symbol,
      image,
      name,
      showFiat,
      tokenFiatAmount,
      percentChange1d,
      balance,
      asset.decimals,
      aggregators,
      type,
      bip44Asset,
      rwaData,
    ],
  );
  const privacyMode = useSelector(getPrivacyMode);
  const { safeChains } = useSafeChains();
  const { isStockToken: checkIsStockToken, isTokenTradingOpen } = useRWAToken();
  const isStockToken = checkIsStockToken(updatedAsset);
  const isMarketClosed = isStockToken && !isTokenTradingOpen(updatedAsset);
  const assetHeaderBadges = (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={2}
    >
      <AssetPageSecurityTrustHeaderBadge />
      {isStockToken && <StockBadge isMarketClosed={isMarketClosed} />}
      {isAssetInactive && <AssetInactiveBadge />}
    </Box>
  );

  // Check if we should show Tron resources
  const isTron = useMultichainSelector(getMultichainIsTron, selectedAccount);
  const showTronResources = isTron && type === AssetType.native;

  const isUpdatedAssetNative = isNativeAsset(updatedAsset);
  const tokenAsset = isUpdatedAssetNative ? null : updatedAsset;
  // Perps-eligible assets show Long / Short / Send / More instead of the
  // regular action buttons (mobile Token Details parity).
  const perpSymbol = rwaData?.ticker || symbol;
  const { market: perpsMarket, isLoading: isPerpsMarketLoading } =
    useAssetPerpsMarket(perpSymbol, { isRwa: Boolean(rwaData) });
  const { isLoading: isPerpsPositionLoading } = usePerpsPositionForAsset(
    perpsMarket?.name ?? '',
  );
  // Hold the row until market *and* position lookups settle (no Buy/Swap →
  // Long/Short flash). Stream-init failure is a settled "no position" state,
  // so Send / Buy / Swap are not gated on an unbounded wait.
  const isPerpsActionsLoading =
    isPerpsMarketLoading || Boolean(perpsMarket && isPerpsPositionLoading);
  const isMusdAssetPage = useMemo(
    () =>
      type === AssetType.token &&
      isEvm &&
      isMusdToken((asset as { address?: Hex }).address) &&
      isMusdFlowEnabled,
    [type, isEvm, asset, isMusdFlowEnabled],
  );
  const isYourBalanceSectionShown = !isMusdAssetPage && !showSpendableBalance;
  const moneyBalanceCta = useMoneyAssetOverviewBalanceCta(tokenWithFiatAmount, {
    enabled: isYourBalanceSectionShown,
  });
  const moneyBalanceDisplay = moneyBalanceCta.display;

  const [isMarketClosedModalOpen, setIsMarketClosedModalOpen] = useState(false);
  const handleOpenMarketClosedModal = useCallback(() => {
    setIsMarketClosedModalOpen(true);
  }, []);

  const handleBack = useInAppBack(DEFAULT_ROUTE, transitionBack);

  return (
    <AssetPageSecurityTrustProvider
      assetId={caipAssetId as CaipAssetType}
      token={securityTrustToken}
    >
      <Box
        className="asset__content"
        data-testid="parent-selector-asset-details"
      >
        <AssetPageHeader
          name={name}
          symbol={symbol}
          image={image}
          networkImage={tokenChainImage}
          networkName={networkName}
          contractAddress={contractAddress || undefined}
          titleEndAccessory={assetHeaderBadges}
          endAccessory={optionsButton}
          onBack={handleBack}
        />
        {isAssetInactive && (
          <AssetActivateCard
            asset={tokenAsset as Asset}
            chainName={networkName}
          />
        )}
        <AssetPageSecurityTrustBanner />
        {isAdvancedChartsEnabled ? (
          <AdvancedChartSection
            chainId={chainId}
            address={address}
            caipAssetId={caipAssetId}
            currentPrice={currentPrice}
            percentChange1d={percentChange1d}
            currency={currency}
          />
        ) : (
          <AssetChart
            chainId={chainId}
            address={address}
            caipAssetId={caipAssetId}
            currentPrice={currentPrice}
            currency={currency}
          />
        )}
        <MaybePerpsViewStreamBoundary
          enabled={Boolean(isPerpsMarketLoading || perpsMarket)}
        >
          <Box marginTop={4} paddingLeft={4} paddingRight={4}>
            {isPerpsActionsLoading ? (
              <Box
                flexDirection={BoxFlexDirection.Row}
                gap={3}
                className="w-full"
                data-testid="asset-perps-actions-skeleton"
              >
                {['long', 'short', 'send', 'more'].map((slot) => (
                  <Skeleton key={slot} className="h-[52px] flex-1 rounded-lg" />
                ))}
              </Box>
            ) : (
              <>
                {isUpdatedAssetNative ? (
                  <CoinButtons
                    {...{
                      account: selectedAccount,
                      trackingLocation: 'asset-page',
                      isSigningEnabled,
                      isSwapsChain,
                      isBridgeChain,
                      chainId,
                      hasBalance: Boolean(
                        updatedAsset.balance?.value &&
                        updatedAsset.balance.value !== '0',
                      ),
                      disableSendForNonEvm: true,
                      buyAssetId: caipAssetId,
                      perpsMarketSymbol: perpsMarket?.name,
                    }}
                  />
                ) : null}
                {tokenAsset ? (
                  <TokenButtons
                    token={tokenAsset}
                    disableSendForNonEvm
                    isMarketClosed={isMarketClosed}
                    perpsMarketSymbol={perpsMarket?.name}
                  />
                ) : null}
                {isMarketClosed && tokenAsset ? (
                  <Box marginTop={4}>
                    <MarketClosedActionButton
                      onClick={handleOpenMarketClosedModal}
                    />
                  </Box>
                ) : null}
              </>
            )}
          </Box>
          {perpsMarket?.name ? (
            <AssetPerpsPositionSection
              marketSymbol={perpsMarket.name}
              assetName={name ?? symbol}
            />
          ) : null}
        </MaybePerpsViewStreamBoundary>
        <MoneyEarnBanner
          key={`${chainId}:${address}`}
          token={tokenWithFiatAmount}
        />
        <Box flexDirection={BoxFlexDirection.Column} paddingTop={3}>
          {showTronResources && (
            <Box>
              <TronDailyResources
                account={selectedAccount}
                chainId={caipChainId}
                t={t}
              />
              <Box
                marginTop={2}
                marginBottom={2}
                className="asset-page__divider"
              />
            </Box>
          )}
          {isMusdAssetPage ? (
            <>
              <MusdPositionSection
                balanceDisplay={balance ? `${balance} ${t('musdSymbol')}` : '0'}
                fiatValue={tokenFiatAmount}
                showFiat={showFiat}
              />
              <Box
                marginTop={5}
                marginBottom={5}
                className="asset-page__divider"
              />
            </>
          ) : null}
          {!isMusdAssetPage && spendableBalanceData.hasSpendableBalance ? (
            <SpendableBalanceSection
              minimumReserveBalance={spendableBalanceData.minimumReserveBalance}
              spendableBalance={spendableBalanceData.spendableBalance}
              totalBalance={String(balance)}
              symbol={symbol}
              fiatValue={showFiat ? tokenFiatAmount : null}
            />
          ) : null}
          {isYourBalanceSectionShown ? (
            <>
              <Text
                variant={TextVariant.HeadingSm}
                className="asset-page__balance-heading"
              >
                {t('yourBalance')}
              </Text>
              {moneyBalanceDisplay ? (
                <MoneyAssetOverviewBalanceDescription
                  tokenSymbol={symbol}
                  apyPercent={moneyBalanceDisplay.apyPercent}
                  projectedEarnings={
                    moneyBalanceDisplay.projectedEarningsFormatted
                  }
                  privacyMode={privacyMode}
                  onTooltipOpen={moneyBalanceCta.onProjectionTooltipOpen}
                />
              ) : null}
              {moneyBalanceCta.isLoading ? (
                <MoneyAssetOverviewBalanceDescriptionSkeleton />
              ) : null}
              {[AssetType.token, AssetType.native].includes(type) && (
                <TokenCell
                  key={`${symbol}-${address}`}
                  token={tokenWithFiatAmount as TokenWithFiatAmount}
                  safeChains={safeChains}
                  explicitPercentChange={percentChange1d ?? null}
                  priceChangeOverride={
                    moneyBalanceDisplay ? (
                      <MoneyAssetOverviewBalanceApy
                        apy={moneyBalanceDisplay.apyPercentFormatted}
                      />
                    ) : undefined
                  }
                />
              )}
              {moneyBalanceDisplay ? (
                <MoneyAssetOverviewBalanceCta
                  isDisabled={moneyBalanceCta.isStartEarningDisabled}
                  onStartEarning={moneyBalanceCta.onStartEarning}
                />
              ) : null}
              {moneyBalanceCta.isLoading ? (
                <MoneyAssetOverviewBalanceCtaSkeleton />
              ) : null}
            </>
          ) : null}
          {/* mUSD Conversion CTA - shows for eligible stablecoins */}
          {!isNativeAsset(updatedAsset) &&
            type === AssetType.token &&
            isEvm &&
            !isMusdAssetPage &&
            checkMusdCtaVisibility({
              address: (asset as { address: Hex }).address,
              chainId,
              symbol,
            }) && (
              <Box marginTop={2} paddingLeft={4} paddingRight={4}>
                <MusdAssetCta
                  token={{
                    address: (asset as { address: Hex }).address,
                    chainId: chainId as string,
                    symbol,
                    balance: String(balance),
                    fiatBalance: String(tokenFiatAmount),
                  }}
                  variant="card"
                />
              </Box>
            )}
          <Box marginTop={6} flexDirection={BoxFlexDirection.Column} gap={4}>
            <AssetPageSecurityTrustSection />
            {[AssetType.token, AssetType.native].includes(type) && (
              <Box
                flexDirection={BoxFlexDirection.Column}
                paddingLeft={4}
                paddingRight={4}
              >
                <Text
                  variant={TextVariant.HeadingSm}
                  className="asset-page__details-heading"
                >
                  {t('tokenDetails')}
                </Text>
                <Box flexDirection={BoxFlexDirection.Column} gap={2}>
                  {renderRow(
                    t('network'),
                    <Box
                      flexDirection={BoxFlexDirection.Row}
                      alignItems={BoxAlignItems.Center}
                      gap={2}
                      data-testid="asset-network"
                    >
                      <AvatarNetwork
                        src={tokenChainImage}
                        name={networkName}
                        size={AvatarNetworkSize.Xs}
                      />
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                      >
                        {networkName}
                      </Text>
                    </Box>,
                  )}
                  {shouldShowContractAddress && (
                    <Box>
                      {renderRow(
                        t('contractAddress'),
                        <AddressCopyButton address={contractAddress} shorten />,
                      )}
                      <Box flexDirection={BoxFlexDirection.Column} gap={2}>
                        {isMusdAssetPage
                          ? renderRow(
                              t('tokenStandard'),
                              <Text
                                variant={TextVariant.BodyMd}
                                fontWeight={FontWeight.Medium}
                              >
                                ERC-20
                              </Text>,
                            )
                          : null}
                        {asset.decimals !== undefined &&
                          renderRow(
                            t('tokenDecimal'),
                            <Text
                              variant={TextVariant.BodyMd}
                              fontWeight={FontWeight.Medium}
                              data-testid="asset-token-decimals"
                            >
                              {asset.decimals}
                            </Text>,
                          )}
                        {aggregators && aggregators.length > 0 && (
                          <Box>
                            <Text
                              variant={TextVariant.BodyMd}
                              fontWeight={FontWeight.Medium}
                              color={TextColor.TextAlternative}
                            >
                              {t('tokenList')}
                            </Text>
                            <Text
                              variant={TextVariant.BodyMd}
                              fontWeight={FontWeight.Medium}
                            >
                              {aggregators
                                .map((agg) =>
                                  agg.replace(/^metamask$/iu, 'MetaMask'),
                                )
                                .join(', ')}
                            </Text>
                          </Box>
                        )}
                      </Box>
                    </Box>
                  )}
                  {shouldShowSpendingCaps &&
                    renderRow(
                      t('spendingCaps'),
                      <TextButton size={TextButtonSize.BodyMd} asChild>
                        <a
                          className="asset-page__spending-caps"
                          href={portfolioSpendingCapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t('editInPortfolio')}
                        </a>
                      </TextButton>,
                    )}
                </Box>
              </Box>
            )}
            <AssetMarketDetails
              asset={updatedAsset}
              address={address}
              fallbackMarketData={marketData}
            />
            <Box className="asset-page__divider" />
            <Box marginBottom={4}>
              <Text
                variant={TextVariant.HeadingSm}
                className="asset-page__activity-heading"
              >
                {t('yourActivity')}
              </Text>
              {caipAssetId && (
                <ActivityList
                  filter={{
                    assetId: caipAssetId,
                  }}
                />
              )}
            </Box>
          </Box>
        </Box>
        <MarketClosedModal
          isOpen={isMarketClosedModalOpen}
          onClose={() => setIsMarketClosedModalOpen(false)}
        />
      </Box>
      {/* Sibling of `asset__content` so it is a direct child of the scrolling
      container, which is what lets it stick to the bottom of the viewport. */}
      <AssetStickyActions
        asset={updatedAsset}
        buyAssetId={caipAssetId as CaipAssetType}
        isMarketClosed={isMarketClosed}
        isSigningEnabled={isSigningEnabled}
      />
    </AssetPageSecurityTrustProvider>
  );
};

function renderRow(leftColumn: string, rightColumn: ReactNode) {
  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      justifyContent={BoxJustifyContent.Between}
    >
      <Text
        color={TextColor.TextAlternative}
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
      >
        {leftColumn}
      </Text>
      <Box>{rightColumn}</Box>
    </Box>
  );
}

export default AssetPage;
