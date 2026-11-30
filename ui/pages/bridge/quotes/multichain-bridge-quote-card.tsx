import React, { useMemo, useState } from 'react';
import { useSelector, shallowEqual } from 'react-redux';
import { BigNumber } from 'bignumber.js';
import { parseCaipAssetType } from '@metamask/utils';
import {
  BRIDGE_MM_FEE_RATE,
  FeatureId,
  assetIdsMatch,
  UnifiedSwapBridgeEventName,
  getNativeAssetForChainId,
  sumAmounts,
} from '@metamask/bridge-controller';
import {
  AvatarToken,
  AvatarTokenSize,
  Box,
  BoxAlignItems,
  BoxBackgroundColor,
  BoxFlexDirection,
  FontWeight,
  Skeleton,
  Text as DsText,
  TextColor as DsTextColor,
  TextVariant as DsTextVariant,
} from '@metamask/design-system-react';
import {
  SuccessPill,
  Text,
  PopoverPosition,
  IconName,
  ButtonIcon,
  ButtonIconSize,
} from '../../../components/component-library';
import {
  getBridgeQuotes,
  getFromChain,
  getToToken,
  getFromToken,
  getSlippage,
  getIsSlippageUserOverride,
  getQuoteRequest,
  getIsToOrFromNonEvm,
  getIsStxEnabled,
  getValidationErrors,
  getPriceImpact,
} from '../../../ducks/bridge/selectors';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { getCurrentCurrency } from '../../../ducks/metamask/metamask';
import {
  IconColor,
  JustifyContent,
  TextColor,
  TextVariant,
} from '../../../helpers/constants/design-system';
import { Row, Column, Tooltip } from '../layout';
import { trackUnifiedSwapBridgeEvent } from '../../../ducks/bridge/actions';
import { getIntlLocale } from '../../../ducks/locale/locale';
import { useCountdownTimer } from '../../../hooks/bridge/useCountdownTimer';
import { type DestinationAccount } from '../prepare/types';
import { useRewards } from '../../../hooks/bridge/useRewards';
import { RewardsBadge } from '../../../components/app/rewards/RewardsBadge';
import AddRewardsAccount from '../../../components/app/rewards/AddRewardsAccount';
import { getGasFeesSponsoredNetworkEnabled } from '../../../selectors/selectors';
import { isHardwareWallet } from '../../../../shared/lib/selectors/keyring';
import { PriceImpactQuoteDetailsRow } from '../components/price-impact-quote-details-row';
import { useDispatch } from '../../../store/hooks';
import {
  getGasFees,
  getIncludedTxFees,
  getTotalNetworkFee,
  formatNetworkFee,
  formatTokenAmount,
  readMmFee,
} from '../utils/quote';
import { getAssetImageUrl } from '../../../../shared/lib/asset-utils';
import { BridgeQuotesModal } from './bridge-quotes-modal';

export { MultichainBridgeQuoteCardSkeleton } from './multichain-bridge-quote-card-skeleton';

const getTimerColor = (timeInSeconds: number) => {
  if (timeInSeconds <= 3) {
    return TextColor.errorDefault;
  }

  if (timeInSeconds <= 5) {
    return TextColor.warningDefault;
  }

  return TextColor.textAlternative;
};

export const MultichainBridgeQuoteCard = ({
  onOpenSlippageModal,
  onOpenRecipientModal,
  onOpenPriceImpactWarningModal,
  selectedDestinationAccount,
}: {
  onOpenSlippageModal: () => void;
  onOpenRecipientModal: () => void;
  onOpenPriceImpactWarningModal: () => void;
  selectedDestinationAccount: DestinationAccount | null;
}) => {
  const t = useI18nContext();
  const {
    activeQuote,
    isQuoteGoingToRefresh,
    isLoading: isQuoteLoading,
  } = useSelector(getBridgeQuotes);
  const currency = useSelector(getCurrentCurrency);

  const { insufficientBal } = useSelector(getQuoteRequest);
  const fromChain = useSelector(getFromChain);
  const locale = useSelector(getIntlLocale);
  const isStxEnabled = useSelector(getIsStxEnabled);
  const fromToken = useSelector(getFromToken);
  const toToken = useSelector(getToToken);
  const slippage = useSelector(getSlippage);
  const isSlippageUserOverride = useSelector(getIsSlippageUserOverride);
  let slippageDisplay: string;
  if (slippage === undefined) {
    slippageDisplay = isSlippageUserOverride ? t('slippageAuto') : '-';
  } else {
    slippageDisplay = `${slippage}%`;
  }
  const dispatch = useDispatch();
  const { isEstimatedReturnLow } = useSelector(
    getValidationErrors,
    shallowEqual,
  );

  const isToOrFromNonEvm = useSelector(getIsToOrFromNonEvm);
  const isHardwareWalletAccount = useSelector(isHardwareWallet);
  const gasFeesSponsoredNetworkEnabled = useSelector(
    getGasFeesSponsoredNetworkEnabled,
  );

  const priceImpact = useSelector(getPriceImpact);

  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const gasSponsored = activeQuote?.quote?.gasSponsored ?? false;
  const isCrossChainBridge = Boolean(
    fromToken?.chainId &&
    toToken?.chainId &&
    fromToken.chainId !== toToken.chainId,
  );

  const isCurrentNetworkGasSponsored = useMemo(() => {
    if (!fromChain?.chainId || !gasFeesSponsoredNetworkEnabled) {
      return false;
    }
    return Boolean(
      gasFeesSponsoredNetworkEnabled[
        fromChain.chainId as keyof typeof gasFeesSponsoredNetworkEnabled
      ],
    );
  }, [fromChain?.chainId, gasFeesSponsoredNetworkEnabled]);

  const quoteFeePercentage = activeQuote
    ? readMmFee(activeQuote).quoteFeePercentage
    : undefined;

  const shouldShowGasSponsored = useMemo(() => {
    // HW wallets cannot use any form of gas sponsorship. Gate early as
    // defense-in-depth even though request-time gating should prevent the
    // backend from returning gasSponsored=true for HW accounts.
    if (isHardwareWalletAccount) {
      return false;
    }

    if (gasSponsored) {
      return true;
    }

    if (insufficientBal && isCurrentNetworkGasSponsored) {
      const isSameChain =
        fromToken?.chainId &&
        toToken?.chainId &&
        fromToken.chainId === toToken.chainId;
      return Boolean(isSameChain);
    }

    return false;
  }, [
    gasSponsored,
    isHardwareWalletAccount,
    insufficientBal,
    isCurrentNetworkGasSponsored,
    fromToken?.chainId,
    toToken?.chainId,
  ]);

  const nativeTokenSymbol = fromChain
    ? getNativeAssetForChainId(fromChain.chainId).symbol
    : '';

  const secondsUntilNextRefresh = useCountdownTimer();

  const {
    isLoading: isRewardsLoading,
    estimatedPoints,
    shouldShowRewardsRow,
    hasError: hasRewardsError,
    rewardsAccountScope,
    accountOptedIn: rewardsAccountOptedIn,
  } = useRewards({
    activeQuote: isQuoteLoading ? null : (activeQuote?.quote ?? null),
  });

  if (!activeQuote) {
    return null;
  }

  const includedTxFees = getIncludedTxFees(activeQuote);
  const gasFees = getGasFees(activeQuote);
  const totalNetworkFee = getTotalNetworkFee(activeQuote);
  const relayerFees = sumAmounts(activeQuote.quote.feeData.relayer);
  const isGasless = Boolean(
    activeQuote.quote.gasIncluded || activeQuote.quote.gasIncluded7702,
  );
  const networkFees =
    (isGasless
      ? activeQuote.quote.feeData.txFee
      : activeQuote.quote.feeData.network) ?? [];
  const networkFeeToken = networkFees.every(({ asset }) =>
    assetIdsMatch(asset.assetId, networkFees[0].asset.assetId),
  )
    ? networkFees[0]?.asset
    : undefined;
  const networkFeePercent = Math.round(
    (Number((isGasless ? includedTxFees : gasFees)?.usd) /
      Number(activeQuote.quote.dest.usd)) *
      100,
  );
  const showNetworkFeePercent =
    isEstimatedReturnLow && Number.isFinite(networkFeePercent);
  let networkFeeExplanation = showNetworkFeePercent
    ? t('networkFeeExplanationHighFee', [networkFeePercent])
    : t('networkFeeExplanation');
  if (isGasless && networkFeeToken) {
    networkFeeExplanation = showNetworkFeePercent
      ? t('networkFeeExplanationGaslessHighFee', [
          networkFeeToken.symbol,
          nativeTokenSymbol,
          networkFeePercent,
        ])
      : t('networkFeeExplanationGasless', [
          networkFeeToken.symbol,
          nativeTokenSymbol,
        ]);
  }

  return (
    <>
      {showAllQuotes && (
        <BridgeQuotesModal
          isOpen={showAllQuotes}
          onClose={() => setShowAllQuotes(false)}
        />
      )}
      <Column gap={2}>
        {/* Rate and timer */}
        <Row justifyContent={JustifyContent.spaceBetween}>
          <Row gap={2}>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
            >
              {t('multichainQuoteCardRateLabel')}
            </Text>

            {isQuoteGoingToRefresh && (
              <Text
                variant={TextVariant.bodySm}
                color={getTimerColor(secondsUntilNextRefresh)}
                style={{ width: 32 }}
              >
                {`0:${secondsUntilNextRefresh < 10 ? '0' : ''}${secondsUntilNextRefresh}`}
              </Text>
            )}

            <Tooltip
              title={t('multichainQuoteCardRateLabel')}
              position={PopoverPosition.TopStart}
              offset={[-16, 16]}
            >
              {t('multichainQuoteCardRateExplanation', [
                new BigNumber(
                  sumAmounts(activeQuote.quote.feeData.metabridge)?.amount ?? 0,
                ).gt(0)
                  ? (quoteFeePercentage ?? BRIDGE_MM_FEE_RATE)
                  : '0',
              ])}
            </Tooltip>
          </Row>
          <Row gap={1}>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
            >
              {activeQuote.quote.priceData?.swapRate
                ? `1 ${activeQuote.quote.src.asset.symbol} = ${formatTokenAmount(
                    locale,
                    activeQuote.quote.priceData.swapRate,
                  )} ${activeQuote.quote.dest.asset.symbol}`
                : ''}
            </Text>
            <ButtonIcon
              iconName={IconName.ArrowRight}
              size={ButtonIconSize.Sm}
              color={IconColor.iconAlternative}
              onClick={() => {
                activeQuote &&
                  dispatch(
                    trackUnifiedSwapBridgeEvent(
                      UnifiedSwapBridgeEventName.AllQuotesOpened,
                      {
                        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        can_submit: !insufficientBal,
                        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        stx_enabled: isStxEnabled,
                        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        token_symbol_source:
                          fromToken?.symbol ??
                          getNativeAssetForChainId(fromChain.chainId).symbol,
                        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        token_symbol_destination: toToken?.symbol ?? null,
                        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        price_impact: priceImpact ?? 0,
                        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        gas_included: Boolean(activeQuote.quote?.gasIncluded),
                        // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        gas_included_7702: Boolean(
                          activeQuote.quote?.gasIncluded7702,
                        ),
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        feature_id: FeatureId.UNIFIED_SWAP_BRIDGE,
                      },
                    ),
                  );
                setShowAllQuotes(true);
              }}
              ariaLabel={t('moreQuotes')}
            />
          </Row>
        </Row>

        {/* Network Fee - Hide if zero/undefined for non-EVM chains (e.g., Bitcoin with no gas.) */}
        {(!isToOrFromNonEvm || totalNetworkFee?.valueInCurrency) && (
          <Row justifyContent={JustifyContent.spaceBetween}>
            <Row gap={2}>
              <Text
                variant={TextVariant.bodySm}
                color={TextColor.textAlternative}
              >
                {t('networkFee')}
              </Text>
              <Tooltip
                title={t('networkFeeExplanationTitle')}
                position={PopoverPosition.TopStart}
                offset={[-16, 16]}
              >
                {shouldShowGasSponsored
                  ? t('swapGasFeesSponsoredExplanation', [nativeTokenSymbol])
                  : networkFeeExplanation}
              </Tooltip>
            </Row>
            {shouldShowGasSponsored && (
              <Row gap={1} data-testid="network-fees-sponsored">
                <SuccessPill label={t('swapGasFeesSponsored')} />
              </Row>
            )}
            {!shouldShowGasSponsored && (
              <Row
                gap={1}
                data-testid={isGasless ? 'network-fees-included' : undefined}
              >
                <Text
                  variant={TextVariant.bodySm}
                  color={
                    isEstimatedReturnLow
                      ? TextColor.warningDefault
                      : TextColor.textAlternative
                  }
                  data-testid={
                    isGasless
                      ? 'network-fees-included-original-amount'
                      : 'network-fees'
                  }
                >
                  {isGasless && includedTxFees?.valueInCurrency
                    ? formatNetworkFee(includedTxFees.valueInCurrency, currency)
                    : formatNetworkFee(gasFees?.valueInCurrency, currency)}
                </Text>
                {networkFeeToken && (
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    backgroundColor={BoxBackgroundColor.BackgroundMuted}
                    className="gap-0.5 rounded-md px-1.5"
                    data-testid="network-fees-included-token"
                  >
                    <AvatarToken
                      size={AvatarTokenSize.Xs}
                      src={
                        networkFeeToken.iconUrl ||
                        getAssetImageUrl(
                          networkFeeToken.assetId,
                          parseCaipAssetType(networkFeeToken.assetId).chainId,
                        )
                      }
                      name={networkFeeToken.symbol}
                    />
                    <DsText
                      variant={DsTextVariant.BodyXs}
                      fontWeight={FontWeight.Medium}
                      color={DsTextColor.TextAlternative}
                    >
                      {networkFeeToken.symbol}
                    </DsText>
                  </Box>
                )}
              </Row>
            )}
          </Row>
        )}

        {relayerFees && (
          <Row justifyContent={JustifyContent.spaceBetween}>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
            >
              {t('relayerFee')}
            </Text>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
              data-testid="relayer-fees"
            >
              {formatNetworkFee(relayerFees?.valueInCurrency, currency)}
            </Text>
          </Row>
        )}

        {/* Slippage */}
        <Row justifyContent={JustifyContent.spaceBetween}>
          <Row gap={2}>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
            >
              {t('slippage')}
            </Text>
            <Tooltip
              title={t('slippage')}
              position={PopoverPosition.TopStart}
              offset={[-16, 16]}
            >
              {t('slippageExplanation')}
            </Tooltip>
          </Row>
          <Row gap={1}>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
            >
              {slippageDisplay}
            </Text>
            <ButtonIcon
              iconName={IconName.Edit}
              size={ButtonIconSize.Sm}
              color={IconColor.iconAlternative}
              onClick={onOpenSlippageModal}
              ariaLabel={t('slippageEditAriaLabel')}
              data-testid="slippage-edit-button"
            />
          </Row>
        </Row>

        {/* Minimum Received */}
        {activeQuote.quote.dest?.minAmountNormalized && (
          <Row justifyContent={JustifyContent.spaceBetween}>
            <Row gap={2}>
              <Text
                variant={TextVariant.bodySm}
                color={TextColor.textAlternative}
              >
                {t('minimumReceivedLabel')}
              </Text>
              <Tooltip
                style={{ width: 350 }}
                title={t('minimumReceivedExplanationTitle')}
                position={PopoverPosition.TopStart}
                offset={[-48, 16]}
              >
                {t('minimumReceivedExplanation')}
              </Tooltip>
            </Row>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
              data-testid="minimum-received"
            >
              {formatTokenAmount(
                locale,
                activeQuote.quote.dest.minAmountNormalized,
                activeQuote.quote.dest.asset.symbol,
              )}
            </Text>
          </Row>
        )}

        <PriceImpactQuoteDetailsRow
          onOpenPriceImpactWarningModal={onOpenPriceImpactWarningModal}
        />

        {/* Recipient */}
        {isCrossChainBridge && selectedDestinationAccount && (
          <Row justifyContent={JustifyContent.spaceBetween}>
            <Text
              variant={TextVariant.bodySm}
              color={TextColor.textAlternative}
            >
              {t('recipient')}
            </Text>
            <Row gap={1}>
              <Text
                variant={TextVariant.bodySm}
                color={TextColor.textAlternative}
              >
                {`${selectedDestinationAccount.walletName ? `${selectedDestinationAccount.walletName} / ` : ''}${selectedDestinationAccount.displayName}`}
              </Text>
              <ButtonIcon
                iconName={IconName.Edit}
                size={ButtonIconSize.Sm}
                color={IconColor.iconAlternative}
                onClick={onOpenRecipientModal}
                ariaLabel={t('recipientEditAriaLabel')}
                data-testid="recipient-edit-button"
              />
            </Row>
          </Row>
        )}

        {/* Estimated Rewards Points */}
        {shouldShowRewardsRow && (
          <Row
            justifyContent={JustifyContent.spaceBetween}
            data-testid="rewards-row"
          >
            <Row gap={2}>
              <Text
                variant={TextVariant.bodySm}
                color={TextColor.textAlternative}
              >
                {t('bridgePoints')}
              </Text>
              <Tooltip
                title={t('bridgePoints_tooltip')}
                position={PopoverPosition.TopStart}
                offset={[-16, 16]}
              >
                {`${t('bridgePoints_tooltip_content_1')}\n\n${t('bridgePoints_tooltip_content_2')}`}
              </Tooltip>
            </Row>
            <Row gap={1}>
              {isRewardsLoading || isQuoteLoading ? (
                <Skeleton
                  width={100}
                  height={16}
                  data-testid="rewards-loading-skeleton"
                />
              ) : null}
              {!isRewardsLoading && !isQuoteLoading && hasRewardsError && (
                <Row data-testid="rewards-error-state">
                  <RewardsBadge
                    formattedPoints={t('bridgePoints_couldntLoad')}
                    withPointsSuffix={false}
                    boxClassName="gap-1 bg-background-transparent"
                    textClassName="text-alternative"
                    useAlternativeIconColor
                  />
                  <Tooltip
                    title={t('bridgePoints_error')}
                    iconName={IconName.Warning}
                    color={IconColor.warningDefault}
                    position={PopoverPosition.TopEnd}
                    offset={[-16, 16]}
                    style={{ width: 350 }}
                  >
                    {t('bridgePoints_error_content')}
                  </Tooltip>
                </Row>
              )}
              {!isRewardsLoading && !isQuoteLoading && !hasRewardsError && (
                <>
                  {rewardsAccountScope && rewardsAccountOptedIn === false ? (
                    <AddRewardsAccount account={rewardsAccountScope} />
                  ) : (
                    <RewardsBadge
                      formattedPoints={new Intl.NumberFormat(locale).format(
                        estimatedPoints ?? 0,
                      )}
                      withPointsSuffix={false}
                      boxClassName="gap-1 bg-background-transparent"
                      textClassName="text-alternative"
                      useAlternativeIconColor={!estimatedPoints}
                    />
                  )}
                </>
              )}
            </Row>
          </Row>
        )}
      </Column>
    </>
  );
};
