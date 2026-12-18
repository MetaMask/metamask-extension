import React, {
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from 'react';
import { useSelector } from 'react-redux';
import {
  twMerge,
  Box,
  BoxFlexDirection,
  Button,
  ButtonVariant,
  Text,
  TextVariant,
  ButtonSize,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { usePerpsOrderForm } from '../../../../hooks/perps';
import { getPerpsNotionalUsd } from '../../../../hooks/perps/perps-fee-utils';
import { usePerpsMarketInfo } from '../../../../hooks/perps/usePerpsMarketInfo';
import { selectPerpsActiveProvider } from '../../../../selectors/perps-controller';
import { getDisplaySymbol } from '../utils';
import type { OrderType } from '../types';
import type { OrderEntryProps, OrderCalculations } from './order-entry.types';
import { getOrderFormPositionSize } from './utils';

import { AmountInput } from './components/amount-input';
import { LimitPriceInput } from './components/limit-price-input';
import { LeverageSlider } from './components/leverage-slider';
import { OrderSummary } from './components/order-summary';
import { AutoCloseSection } from './components/auto-close-section';
import { CloseAmountSection } from './components/close-amount-section';
import { OrderTypeToggle } from './components/order-type-toggle';
/**
 * OrderEntry - Main component for creating perps orders
 *
 * This component provides a form interface for users to:
 * - Set order amount (USD)
 * - Adjust leverage
 * - Configure take profit and stop loss (auto-close)
 * - View order summary (liquidation price, order value)
 *
 * Supports three modes:
 * - 'new': Creating a new position (default)
 * - 'modify': Modifying an existing position (pre-populated values)
 * - 'close': Closing an existing position (partial or full)
 *
 * @param props - Component props
 * @param props.asset - Asset symbol to trade
 * @param props.currentPrice - Current asset price in USD
 * @param props.maxLeverage - Maximum leverage allowed for this asset
 * @param props.availableBalance - Available balance for trading
 * @param props.initialDirection - Initial order direction (defaults to 'long')
 * @param props.onSubmit - Callback when order is submitted
 * @param props.onFormStateChange - Callback when form state changes
 * @param props.showSubmitButton - Whether to show the internal submit button
 * @param props.showOrderSummary - Whether to show the order summary inside the form
 * @param props.mode - Order mode: 'new', 'modify', or 'close' (defaults to 'new')
 * @param props.existingPosition - Existing position data for pre-population
 * @param props.orderType
 * @param props.midPrice
 * @param props.onOrderTypeChange
 * @param props.onCalculationsChange
 * @param props.onAddFunds
 * @param props.initialLeverage
 * @param props.initialDraft
 * @param props.onLeverageChange
 * @param props.sizeDecimals
 * @param props.markPrice
 * @param props.marginTiers
 * @param props.maxSlippageBps
 * @param props.autoFocusUsd
 * @param props.autoFocusLimitPrice
 * @param props.usdPlaceholder
 * @param props.limitPricePrefill
 * @param props.onInputMethodChange
 * @param props.isLoadingAccount
 * @param props.hasNoAvailableBalance
 */
export const OrderEntry = ({
  asset,
  currentPrice,
  maxLeverage,
  availableBalance,
  initialDirection = 'long',
  onSubmit,
  onFormStateChange,
  onInputMethodChange,
  onCalculationsChange,
  showSubmitButton = true,
  showOrderSummary = true,
  mode = 'new',
  existingPosition,
  orderType = 'market',
  midPrice,
  onOrderTypeChange,
  onAddFunds,
  isLoadingAccount = false,
  hasNoAvailableBalance = false,
  initialLeverage,
  initialDraft,
  onLeverageChange,
  sizeDecimals,
  markPrice,
  marginTiers,
  maxSlippageBps,
  autoFocusUsd = false,
  autoFocusLimitPrice = false,
  usdPlaceholder,
  limitPricePrefill,
}: OrderEntryProps) => {
  const t = useI18nContext();
  const activeProvider = useSelector(selectPerpsActiveProvider);

  // Fetch full MarketInfo for szDecimals (used to round position size before margin calc)
  const { market: marketInfo } = usePerpsMarketInfo(asset);
  // Prefer the page's precision so the form, fee preview and placement all
  // recover together after a market-info retry.
  const szDecimals = sizeDecimals ?? marketInfo?.szDecimals;

  // Use custom hook for form state management
  const {
    formState,
    orderFees,
    closePercent,
    calculations,
    maxAllowedAmount,
    handleAmountChange,
    handleBalancePercentChange,
    handleLeverageChange,
    handleAutoCloseEnabledChange,
    handleTakeProfitPriceChange,
    handleStopLossPriceChange,
    handleClosePercentChange,
    handleLimitPriceChange,
    handleOrderTypeChange,
    handleSubmit,
  } = usePerpsOrderForm({
    asset,
    currentPrice,
    initialDirection,
    mode,
    existingPosition,
    availableBalance,
    onFormStateChange,
    onSubmit,
    orderType,
    initialLeverage,
    initialDraft,
    sizeDecimals,
    maxLeverage,
    szDecimals,
    markPrice,
    marginTiers: marginTiers ?? marketInfo?.marginTiers,
    maxSlippageBps,
    limitPricePrefill,
  });

  const {
    feeRate,
    undiscountedFeeRate,
    protocolFeeRate,
    metamaskFeeRate,
    originalMetamaskFeeRate,
    metamaskFeeRateDiscountPercentage,
    feeResult,
  } = orderFees;

  const handlePersistedLeverageChange = useCallback(
    (leverage: number) => {
      handleLeverageChange(leverage);
      onLeverageChange?.(leverage);
    },
    [handleLeverageChange, onLeverageChange],
  );

  const isLong = formState.direction === 'long';

  const originalEstimatedFees = useMemo(() => {
    if (
      calculations.estimatedFees === null ||
      feeRate === undefined ||
      feeRate === 0 ||
      undiscountedFeeRate === undefined
    ) {
      return null;
    }
    return calculations.estimatedFees * (undiscountedFeeRate / feeRate);
  }, [calculations.estimatedFees, feeRate, undiscountedFeeRate]);

  const protocolFeeLabel =
    activeProvider === 'hyperliquid'
      ? t('perpsFeesTooltipHyperliquidFee')
      : t('perpsFeesTooltipProviderFee');

  const onCalculationsChangeRef = useRef(onCalculationsChange);

  useLayoutEffect(() => {
    onCalculationsChangeRef.current = onCalculationsChange;
  }, [onCalculationsChange]);

  const prevCalculationsRef = useRef<OrderCalculations | null>(null);

  const hasCalculationsChanged = useCallback(
    (a: OrderCalculations | null, b: OrderCalculations): boolean => {
      if (a === null) {
        return true;
      }
      // `Object.is` rather than `!==`: a market price of 0 makes the fee and
      // liquidation figures NaN, and `NaN !== NaN` reports a change on every
      // render, so the effect below would re-notify the page without end.
      return (
        !Object.is(a.positionSize, b.positionSize) ||
        !Object.is(a.marginRequired, b.marginRequired) ||
        !Object.is(a.liquidationPrice, b.liquidationPrice) ||
        !Object.is(a.liquidationPriceRaw, b.liquidationPriceRaw) ||
        !Object.is(a.orderValue, b.orderValue) ||
        !Object.is(a.estimatedFees, b.estimatedFees)
      );
    },
    [],
  );

  useEffect(() => {
    if (hasCalculationsChanged(prevCalculationsRef.current, calculations)) {
      prevCalculationsRef.current = calculations;
      onCalculationsChangeRef.current?.(calculations);
    }
  }, [calculations, hasCalculationsChanged]);

  const handleOrderTypeClick = (type: OrderType) => {
    handleOrderTypeChange(type);
    onOrderTypeChange?.(type);
  };

  // Refocus the USD size input whenever the user switches back to market mode,
  // so the keyboard-first flow stays consistent across order-type toggles.
  const usdInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (
      autoFocusUsd &&
      mode !== 'close' &&
      formState.type === 'market' &&
      usdInputRef.current
    ) {
      usdInputRef.current.focus();
    }
  }, [autoFocusUsd, mode, formState.type]);

  // Determine submit button text based on mode
  const submitButtonText = useMemo(() => {
    switch (mode) {
      case 'modify':
        return t('perpsModifyPosition');
      case 'close':
        return isLong
          ? t('perpsConfirmCloseLong')
          : t('perpsConfirmCloseShort');
      default:
        return isLong
          ? t('perpsOpenLong', [getDisplaySymbol(asset)])
          : t('perpsOpenShort', [getDisplaySymbol(asset)]);
    }
  }, [mode, isLong, asset, t]);

  // Get position size for close mode
  const positionSize = existingPosition?.size ?? '0';

  // Same size the page submits: notional at the fill price, on the size grid.
  const estimatedSize = useMemo(() => {
    if (mode === 'modify' && existingPosition) {
      const parsed = Number.parseFloat(
        existingPosition.size.replaceAll(',', ''),
      );
      return Number.isFinite(parsed) ? parsed : undefined;
    }
    if (szDecimals === undefined) {
      return undefined;
    }
    const size = getOrderFormPositionSize(formState, currentPrice, szDecimals);
    if (size === undefined || !(Number.parseFloat(size) > 0)) {
      return undefined;
    }
    const absSize = Number.parseFloat(size);
    return formState.direction === 'long' ? absSize : -absSize;
  }, [mode, existingPosition, formState, currentPrice, szDecimals]);

  const existingSignedSize =
    Number.parseFloat(existingPosition?.size.replaceAll(',', '') ?? '0') || 0;
  // Match the page's new/flip market flow: attach after placement using the
  // resulting position size. Other orders share their order's fee resolution.
  const submitsTpslSeparately =
    formState.type === 'market' &&
    estimatedSize !== undefined &&
    (existingSignedSize === 0 ||
      (existingSignedSize * estimatedSize < 0 &&
        Math.abs(estimatedSize) > Math.abs(existingSignedSize)));
  const tpslFeeNotionalUsd = submitsTpslSeparately
    ? getPerpsNotionalUsd({
        size: existingSignedSize + estimatedSize,
        price: [formState.takeProfitPrice, formState.stopLossPrice],
      })
    : getPerpsNotionalUsd({ usdAmount: formState.amount });

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      className="w-full h-full overflow-x-hidden"
      data-testid="order-entry"
    >
      {/* Scrollable Form Content */}
      <Box
        flexDirection={BoxFlexDirection.Column}
        gap={4}
        className="flex-1 overflow-y-auto overflow-x-hidden pb-4"
      >
        {/* Order Type: Market and Limit as separate pills (Tag component) — hidden in close mode */}
        {mode !== 'close' && (
          <OrderTypeToggle
            orderType={formState.type}
            onOrderTypeChange={handleOrderTypeClick}
          />
        )}

        {/* Close Mode: Show CloseAmountSection */}
        {mode === 'close' && existingPosition && (
          <CloseAmountSection
            positionSize={positionSize}
            closePercent={closePercent}
            onClosePercentChange={handleClosePercentChange}
            onInputMethodChange={onInputMethodChange}
            asset={asset}
            currentPrice={currentPrice}
            sizeDecimals={sizeDecimals}
          />
        )}

        {/* Limit Orders: Show Limit Price Input before Size */}
        {mode !== 'close' && formState.type === 'limit' && (
          <LimitPriceInput
            limitPrice={formState.limitPrice}
            onLimitPriceChange={handleLimitPriceChange}
            currentPrice={currentPrice}
            midPrice={midPrice}
            direction={formState.direction}
            liquidationPrice={calculations.liquidationPriceRaw}
            autoFocus={autoFocusLimitPrice}
          />
        )}

        {mode === 'modify' && formState.leverage === undefined && (
          <Text variant={TextVariant.BodySm}>
            {t('perpsPositionLeverageUnavailable')}
          </Text>
        )}

        {/* New/Modify Modes: Show Amount Input Section (Size) */}
        {mode !== 'close' && formState.leverage !== undefined && (
          <AmountInput
            amount={formState.amount}
            onAmountChange={handleAmountChange}
            onInputMethodChange={onInputMethodChange}
            balancePercent={formState.balancePercent}
            onBalancePercentChange={handleBalancePercentChange}
            availableBalance={availableBalance}
            maxAllowedAmount={
              availableBalance === undefined
                ? undefined
                : (maxAllowedAmount ?? 0)
            }
            leverage={formState.leverage}
            asset={asset}
            currentPrice={currentPrice}
            szDecimals={szDecimals}
            currentPositionSize={
              mode === 'modify' ? existingPosition?.size : undefined
            }
            onAddFunds={onAddFunds}
            isLoadingAccount={isLoadingAccount}
            hasNoAvailableBalance={hasNoAvailableBalance}
            autoFocus={autoFocusUsd && formState.type === 'market'}
            usdPlaceholder={usdPlaceholder}
            usdInputRef={usdInputRef}
          />
        )}

        {/* New/Modify Modes: Show Leverage Slider Section */}
        {mode !== 'close' && formState.leverage !== undefined && (
          <LeverageSlider
            leverage={formState.leverage}
            onLeverageChange={handlePersistedLeverageChange}
            maxLeverage={maxLeverage}
            minLeverage={
              mode === 'modify' && existingPosition
                ? existingPosition.leverage
                : undefined
            }
          />
        )}

        {/* New Mode Only: Show Auto Close (TP/SL) Section */}
        {mode === 'new' && formState.leverage !== undefined && (
          <AutoCloseSection
            enabled={formState.autoCloseEnabled}
            onEnabledChange={handleAutoCloseEnabledChange}
            takeProfitPrice={formState.takeProfitPrice}
            onTakeProfitPriceChange={handleTakeProfitPriceChange}
            stopLossPrice={formState.stopLossPrice}
            onStopLossPriceChange={handleStopLossPriceChange}
            direction={formState.direction}
            currentPrice={currentPrice}
            leverage={formState.leverage}
            entryPrice={undefined}
            estimatedSize={estimatedSize}
            feeNotionalUsd={tpslFeeNotionalUsd}
            orderType={formState.type}
            limitPrice={formState.limitPrice}
            liquidationPrice={calculations.liquidationPriceRaw}
            asset={asset}
          />
        )}

        {/* Order Summary Section */}
        {showOrderSummary && (
          <OrderSummary
            marginRequired={calculations.marginRequired}
            estimatedFees={calculations.estimatedFees}
            originalEstimatedFees={originalEstimatedFees}
            liquidationPrice={calculations.liquidationPrice}
            metamaskFeeRateDiscountPercentage={
              metamaskFeeRateDiscountPercentage
            }
            feeSource={feeResult?.feeSource}
            metamaskFeeRate={metamaskFeeRate}
            originalMetamaskFeeRate={originalMetamaskFeeRate}
            protocolFeeRate={protocolFeeRate}
            protocolFeeLabel={protocolFeeLabel}
          />
        )}
      </Box>

      {/* Submit Button - shown only when showSubmitButton is true */}
      {showSubmitButton && (
        <Box
          className="sticky bottom-0 left-0 right-0 bg-default border-t border-muted"
          paddingTop={3}
          paddingBottom={4}
        >
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Md}
            disabled={mode === 'modify' && formState.leverage === undefined}
            onClick={handleSubmit}
            className={twMerge(
              'w-full',
              isLong
                ? 'bg-success-default hover:bg-success-hover active:bg-success-pressed'
                : 'bg-error-default hover:bg-error-hover active:bg-error-pressed',
            )}
            data-testid="order-entry-submit-button"
          >
            {submitButtonText}
          </Button>
        </Box>
      )}
    </Box>
  );
};

export default OrderEntry;
