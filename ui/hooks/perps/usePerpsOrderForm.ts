import {
  DECIMAL_PRECISION_CONFIG,
  TRADING_DEFAULTS,
  getMaxAllowedAmount,
  type MarketInfo,
  type OrderType,
} from '@metamask/perps-controller';
import { useState, useCallback, useMemo, useEffect } from 'react';
import { useSelector } from 'react-redux';
import {
  calculateMarginRequired,
  calculatePositionSize,
  formatPerpsFiat,
  formatPositionSize,
  PRICE_RANGES_MINIMAL_VIEW,
  PRICE_RANGES_UNIVERSAL,
} from '../../../shared/lib/perps-formatters';

import { mockOrderFormDefaults } from '../../components/app/perps/order-entry/order-entry.mocks';
import { getDisplaySymbol } from '../../components/app/perps/utils';
import type {
  OrderFormDraft,
  OrderFormState,
  OrderMode,
  ExistingPositionData,
} from '../../components/app/perps/order-entry/order-entry.types';
import { selectPerpsIsTestnet } from '../../selectors/perps-controller';
import { usePerpsLiquidationPrice } from './usePerpsLiquidationPrice';
import { usePerpsOrderFees } from './usePerpsOrderFees';
import { getPerpsNotionalUsd } from './perps-fee-utils';

function calculateFallbackLiquidationPrice(
  entryPrice: number,
  leverage: number,
  direction: 'long' | 'short',
  maxLeverage: number,
): number {
  if (entryPrice <= 0 || leverage <= 0 || maxLeverage <= 0) {
    return 0;
  }

  const maintenanceMarginRate = 1 / (2 * maxLeverage);
  const side = direction === 'long' ? 1 : -1;
  const initialMarginRate = 1 / leverage;

  if (initialMarginRate < maintenanceMarginRate) {
    return 0;
  }

  const marginAvailable = initialMarginRate - maintenanceMarginRate;
  const denominator = 1 - maintenanceMarginRate * side;

  if (Math.abs(denominator) < 0.0001) {
    return entryPrice;
  }

  return Math.max(
    0,
    entryPrice - (side * marginAvailable * entryPrice) / denominator,
  );
}

/** Stable identity for markets the trader has not set a leverage on. */
const NO_LOCAL_LEVERAGE: number[] = [];

/**
 * Apply a leverage to the form, keeping the balance percentage it implies.
 *
 * @param state - Current form state.
 * @param leverage - Leverage to apply.
 * @param maxSize - Maximum USD order size for the new leverage, or undefined when balance is unknown.
 * @returns Form state with the leverage and its balance percentage.
 */
function withLeverage(
  state: OrderFormState,
  leverage: number,
  maxSize: number | undefined,
): OrderFormState {
  const amount = parseFloat(state.amount.replace(/,/gu, '')) || 0;
  const balancePercent =
    maxSize !== undefined && maxSize > 0
      ? Math.min(Math.round((amount / maxSize) * 100), 100)
      : 0;

  return { ...state, leverage, balancePercent };
}

function buildDefaultNewOrderAmountFields(
  amountValue: string,
  maxSize: number | undefined,
): Partial<Pick<OrderFormState, 'amount' | 'balancePercent'>> {
  if (!amountValue || amountValue === '0') {
    return {};
  }

  const parsedAmount = Number.parseFloat(amountValue);
  const initialBalancePercent =
    maxSize !== undefined && maxSize > 0
      ? Math.min((parsedAmount / maxSize) * 100, 100)
      : 0;

  return {
    amount: amountValue,
    // Round to a whole percent, not to 2 decimals. This value is rendered
    // verbatim in the narrow percentage pill next to the size slider and drives
    // that slider's `step={1}` thumb, so a fractional seed like 0.44 overflowed
    // the field and the user saw a clipped "0..." on initial load. Every other
    // writer of balancePercent (slider, size input, percent field, leverage)
    // already yields a whole number, which is why only initial load was wrong.
    balancePercent: Math.round(initialBalancePercent),
  };
}

export type UsePerpsOrderFormOptions = {
  /** Asset symbol */
  asset: string;
  /** Current asset price in USD */
  currentPrice: number;
  /** Initial order direction */
  initialDirection: 'long' | 'short';
  /** Order mode: 'new', 'modify', or 'close' */
  mode: OrderMode;
  /** Existing position data for pre-population */
  existingPosition?: ExistingPositionData;
  /**
   * Tradeable balance for the active account (used to compute balancePercent).
   * For HyperLiquid unified accounts this should be `withdrawableBalance`
   * (withdrawable + unreserved spot USDC), falling back to `spendableBalance`.
   * See `getTradeableBalance` helper.
   */
  availableBalance?: number;
  /** Callback when form state changes */
  onFormStateChange?: (formState: OrderFormState) => void;
  /** Callback when order is submitted */
  onSubmit?: (formState: OrderFormState) => void;
  /** Order type: 'market' or 'limit' (defaults to 'market') */
  orderType?: OrderType;
  /** Initial leverage for new orders (e.g. last used leverage for this market) */
  initialLeverage?: number;
  /** Unexpired same-market draft used to restore a new order. */
  initialDraft?: OrderFormDraft;
  /** Market size decimals for controller-backed size formatting */
  sizeDecimals?: number;
  /** Maximum leverage for the asset, used by the local liquidation fallback */
  maxLeverage?: number;
  /**
   * HyperLiquid size decimals for this asset (from MarketInfo.szDecimals).
   * Controls how position size is rounded before computing notional and margin,
   * mirroring mobile's calculatePositionSize → markPrice × roundedSize → / leverage chain.
   * Defaults to 0 (no rounding) when market info is unavailable.
   */
  szDecimals?: number;
  /**
   * Oracle mark price for this asset (oraclePx from HyperLiquid's activeAssetCtx feed).
   * Used exclusively for margin calculation (position-size rounding + notional + marginRequired).
   * This is the price HyperLiquid itself uses to assess margin requirements, so using it
   * here matches what mobile shows for pre-trade margin estimates.
   *
   * For limit orders the user-supplied limit price is used instead (that is the expected
   * fill price, making it more accurate than the oracle price for margin on limit orders).
   *
   * Falls back to currentPrice when not yet available.
   */
  markPrice?: number;
  /** Venue margin tiers used to cap leverage when sizing Max amount. */
  marginTiers?: MarketInfo['marginTiers'];
  /** Active market-order slippage tolerance in basis points for Max sizing. */
  maxSlippageBps?: number;
  /**
   * One-shot limit-price prefill (e.g. from tapping a price in the order book).
   * Applied whenever a new object reference is provided, so re-selecting the
   * same price after a manual edit still re-applies it. Wrap the value in a
   * fresh object per selection; a stable reference is ignored on re-render.
   */
  limitPricePrefill?: { price: string };
};

export type UsePerpsOrderFormReturn = {
  /** Current form state */
  formState: OrderFormState;
  /** Fee quote for the current form's USD notional. */
  orderFees: ReturnType<typeof usePerpsOrderFees>;
  /** Close percentage (for close mode) */
  closePercent: number;
  /** Calculated values (position size, margin, liquidation price, etc.) */
  calculations: {
    positionSize: string | null;
    marginRequired: string | null;
    liquidationPrice: string | null;
    liquidationPriceRaw: number | null;
    orderValue: string | null;
    estimatedFees: number | null;
  };
  /** Controller-calculated maximum USD order size, undefined when balance is unknown. */
  maxAllowedAmount: number | undefined;
  /** Handler for amount changes */
  handleAmountChange: (amount: string) => void;
  /** Handler for balance percent changes */
  handleBalancePercentChange: (balancePercent: number) => void;
  /** Handler for leverage changes */
  handleLeverageChange: (leverage: number) => void;
  /** Handler for auto-close enabled changes */
  handleAutoCloseEnabledChange: (enabled: boolean) => void;
  /** Handler for take profit price changes */
  handleTakeProfitPriceChange: (takeProfitPrice: string) => void;
  /** Handler for stop loss price changes */
  handleStopLossPriceChange: (stopLossPrice: string) => void;
  /** Handler for close percent changes (close mode only) */
  handleClosePercentChange: (percent: number) => void;
  /** Handler for limitPrice changes */
  handleLimitPriceChange: (limitPrice: string) => void;
  /** Handler for order type changes */
  handleOrderTypeChange: (type: OrderType) => void;
  /** Handler for form submission */
  handleSubmit: () => void;
};

/**
 * Custom hook for managing perps order form state.
 *
 * Encapsulates all form state, handlers, and calculations for the order entry form.
 * Supports three modes: 'new', 'modify', and 'close'.
 *
 * @param options - Hook configuration options
 * @param options.asset - Asset symbol
 * @param options.currentPrice - Current asset price in USD
 * @param options.initialDirection - Initial order direction
 * @param options.mode - Order mode: 'new', 'modify', or 'close'
 * @param options.existingPosition - Existing position data for pre-population
 * @param options.availableBalance - Available balance for trading
 * @param options.onFormStateChange - Callback when form state changes
 * @param options.onSubmit - Callback when order is submitted
 * @param options.orderType - Order type: 'market' or 'limit'
 * @param options.initialLeverage
 * @param options.sizeDecimals - Market size decimals for controller-backed size formatting
 * @param options.maxLeverage - Maximum leverage for the asset, used by the local liquidation fallback
 * @param options.szDecimals - HyperLiquid size decimals (used for position-size rounding in margin calc)
 * @param options.markPrice - Venue mark price for margin calculation (falls back to currentPrice)
 * @param options.marginTiers - Optional venue margin tiers used to cap leverage when sizing Max amount
 * @param options.maxSlippageBps - Active market-order slippage tolerance in basis points for Max sizing
 * @param options.limitPricePrefill - One-shot limit-price prefill (fresh object per selection)
 * @param options.initialDraft
 * @returns Form state, handlers, and calculated values
 */
export function usePerpsOrderForm({
  asset,
  currentPrice,
  initialDirection,
  mode,
  existingPosition,
  availableBalance,
  onFormStateChange,
  onSubmit,
  orderType = 'market',
  initialLeverage,
  initialDraft,
  sizeDecimals,
  szDecimals,
  maxLeverage = 50,
  markPrice,
  marginTiers,
  maxSlippageBps,
  limitPricePrefill,
}: UsePerpsOrderFormOptions): UsePerpsOrderFormReturn {
  const displayAssetSymbol = getDisplaySymbol(asset);
  const isTestnet = useSelector(selectPerpsIsTestnet);
  const defaultLeverage =
    initialDraft?.leverage ?? initialLeverage ?? TRADING_DEFAULTS.leverage;
  const [hasUserEditedAmount, setHasUserEditedAmount] = useState(
    Boolean(initialDraft?.amount),
  );

  const computeMaxAmount = useCallback(
    (params: {
      leverage: number;
      type: OrderType;
      direction: 'long' | 'short';
      limitPrice?: string;
      feeRate?: number;
    }): number | undefined => {
      const isLimitOrder = params.type === 'limit';
      const parsedLimit =
        isLimitOrder && params.limitPrice
          ? Number.parseFloat(params.limitPrice.replace(/[$,]/gu, ''))
          : undefined;
      const validLimitPrice =
        parsedLimit !== undefined &&
        Number.isFinite(parsedLimit) &&
        parsedLimit > 0
          ? parsedLimit
          : undefined;
      const sizingPrice =
        isLimitOrder && validLimitPrice !== undefined
          ? validLimitPrice
          : currentPrice;

      if (
        availableBalance === undefined ||
        !Number.isFinite(availableBalance) ||
        params.leverage <= 0 ||
        !sizingPrice ||
        sizingPrice <= 0
      ) {
        return undefined;
      }

      return getMaxAllowedAmount({
        spendableBalance: availableBalance,
        // Extension sizes limit orders directly in limit-price USD
        // (`getOrderFormPositionSize` divides `amount` by `limitPrice`), so
        // size Max on the prospective limit price rather than applying a second
        // `limitPrice / currentPrice` discount.
        assetPrice: sizingPrice,
        assetSzDecimals:
          szDecimals ?? DECIMAL_PRECISION_CONFIG.FallbackSizeDecimals,
        leverage: params.leverage,
        orderType: isLimitOrder ? 'limit' : 'market',
        ...(validLimitPrice === undefined
          ? {}
          : { limitPrice: validLimitPrice }),
        isBuy: params.direction === 'long',
        ...(maxSlippageBps === undefined ? {} : { maxSlippageBps }),
        ...(params.feeRate === undefined ? {} : { feeRate: params.feeRate }),
        ...(marginTiers ? { marginTiers } : {}),
      });
    },
    [availableBalance, currentPrice, szDecimals, maxSlippageBps, marginTiers],
  );

  const computeInitialAmountValue = useCallback(
    (
      leverage: number,
      options?: { limitPrice?: string; feeRate?: number },
    ): string => {
      if (mode !== 'new') {
        return '';
      }

      const defaultAmount = isTestnet
        ? TRADING_DEFAULTS.amount.testnet
        : TRADING_DEFAULTS.amount.mainnet;

      if (availableBalance === undefined) {
        return '';
      }

      if (!currentPrice || currentPrice <= 0) {
        return defaultAmount.toString();
      }

      const tempMaxAmount = computeMaxAmount({
        leverage,
        type: orderType,
        direction: initialDirection,
        limitPrice: options?.limitPrice,
        feeRate: options?.feeRate,
      });

      if (tempMaxAmount === undefined) {
        return '';
      }

      return tempMaxAmount < defaultAmount
        ? tempMaxAmount.toString()
        : defaultAmount.toString();
    },
    [
      mode,
      availableBalance,
      isTestnet,
      currentPrice,
      computeMaxAmount,
      orderType,
      initialDirection,
    ],
  );

  const initialAmountValue = useMemo(
    () => computeInitialAmountValue(defaultLeverage),
    [computeInitialAmountValue, defaultLeverage],
  );

  // Only the fields this hook restores belong in the digest. `type` is excluded
  // because order type is applied through the `orderType` prop sync below, so
  // including it would turn a Market/Limit toggle into a full form reset once
  // the preference round-trips through the controller.
  const initialDraftDigest =
    initialDraft === undefined
      ? undefined
      : JSON.stringify({
          direction: initialDraft.direction,
          amount: initialDraft.amount ?? null,
          leverage: initialDraft.leverage ?? null,
          takeProfitPrice: initialDraft.takeProfitPrice ?? null,
          stopLossPrice: initialDraft.stopLossPrice ?? null,
          limitPrice: initialDraft.limitPrice ?? null,
        });

  const buildNewOrderState = useCallback((): OrderFormState => {
    const amount = initialDraft?.amount ?? initialAmountValue;
    const leverage = initialDraft?.leverage ?? defaultLeverage;
    const takeProfitPrice = initialDraft?.takeProfitPrice ?? '';
    const stopLossPrice = initialDraft?.stopLossPrice ?? '';
    const maxSize = computeMaxAmount({
      leverage,
      type: orderType,
      direction: initialDirection,
      limitPrice: initialDraft?.limitPrice,
    });

    return {
      ...mockOrderFormDefaults,
      asset,
      direction: initialDirection,
      type: orderType,
      leverage,
      ...buildDefaultNewOrderAmountFields(amount, maxSize),
      limitPrice: initialDraft?.limitPrice ?? '',
      takeProfitPrice,
      stopLossPrice,
      autoCloseEnabled: Boolean(takeProfitPrice || stopLossPrice),
    };
  }, [
    asset,
    initialDirection,
    initialDraft?.amount,
    initialDraft?.leverage,
    initialDraft?.limitPrice,
    initialDraft?.stopLossPrice,
    initialDraft?.takeProfitPrice,
    initialAmountValue,
    defaultLeverage,
    orderType,
    computeMaxAmount,
  ]);

  /**
   * Compute TP/SL and leverage from an existing position for modify mode.
   * Amount is left empty so the user enters the size INCREASE (additional margin
   * to add), not the total position size.
   *
   * @param pos - Existing position data
   */
  function deriveModifyFields(
    pos?: ExistingPositionData,
  ): Partial<OrderFormState> {
    return {
      amount: '',
      balancePercent: 0,
      leverage: pos?.leverage,
      takeProfitPrice: pos?.takeProfitPrice ?? '',
      stopLossPrice: pos?.stopLossPrice ?? '',
      autoCloseEnabled: Boolean(pos?.takeProfitPrice || pos?.stopLossPrice),
    };
  }

  // Initialize form state based on mode
  const [formState, setFormState] = useState<OrderFormState>(() => {
    if (mode === 'modify') {
      return {
        ...mockOrderFormDefaults,
        asset,
        direction: initialDirection,
        type: orderType,
        ...deriveModifyFields(existingPosition),
      };
    }
    return buildNewOrderState();
  });

  // Update order type when prop changes (from dropdown)
  const [prevOrderType, setPrevOrderType] = useState(orderType);
  if (orderType !== prevOrderType) {
    setPrevOrderType(orderType);
    setFormState((prev) => ({ ...prev, type: orderType }));
  }

  // Track which deps trigger a full form reset. orderType changes should NOT
  // reset amount/leverage—only the sync above updates formState.type.
  // `existingPosition` uses undefined vs JSON digest so async hydration cannot
  // collide with a size string like "none" the way a single concatenated key could.
  const existingPositionDigest =
    existingPosition === undefined
      ? undefined
      : JSON.stringify({
          size: existingPosition.size,
          entryPrice: existingPosition.entryPrice,
          leverage: existingPosition.leverage,
          takeProfitPrice: existingPosition.takeProfitPrice ?? null,
          stopLossPrice: existingPosition.stopLossPrice ?? null,
        });

  const [prevResetDeps, setPrevResetDeps] = useState<{
    mode: OrderMode;
    asset: string;
    initialDirection: 'long' | 'short';
    existingPositionDigest: string | undefined;
    initialLeverage: number | undefined;
    initialDraftDigest: string | undefined;
  } | null>(null);
  // Leverage values the trader has picked for this market. The controller
  // echoes every save back through `initialLeverage`, so a change matching one
  // of these is an acknowledgment of the trader's own edit. They are kept per
  // asset and mode rather than cleared on reset, because leverage belongs to
  // the market and an in-flight save outlives a direction switch.
  const [localLeverage, setLocalLeverage] = useState<{
    asset: string;
    mode: OrderMode;
    values: number[];
  } | null>(null);
  const localLeverageValues =
    localLeverage &&
    localLeverage.asset === asset &&
    localLeverage.mode === mode
      ? localLeverage.values
      : NO_LOCAL_LEVERAGE;
  const latestLocalLeverage = localLeverageValues.at(-1);

  const resetDependenciesChanged =
    prevResetDeps === null ||
    prevResetDeps.mode !== mode ||
    prevResetDeps.asset !== asset ||
    prevResetDeps.initialDirection !== initialDirection ||
    prevResetDeps.existingPositionDigest !== existingPositionDigest ||
    prevResetDeps.initialLeverage !== initialLeverage ||
    prevResetDeps.initialDraftDigest !== initialDraftDigest;
  // Hydrate leverage that the form does not already have, unless the incoming
  // value is one the trader picked: an in-flight save of 5 must not reset a
  // form that has already moved on to 6. Values the trader never chose stay
  // authoritative, so a lower market maximum replacing stale metadata applies.
  const isLeverageAcknowledgment =
    initialLeverage !== undefined &&
    localLeverageValues.includes(initialLeverage);
  const shouldResetForLeverageChange =
    prevResetDeps?.initialLeverage !== initialLeverage &&
    !isLeverageAcknowledgment &&
    formState.leverage !== initialLeverage;
  const shouldResetForm =
    prevResetDeps === null ||
    prevResetDeps.mode !== mode ||
    prevResetDeps.asset !== asset ||
    prevResetDeps.initialDirection !== initialDirection ||
    prevResetDeps.existingPositionDigest !== existingPositionDigest ||
    prevResetDeps.initialDraftDigest !== initialDraftDigest ||
    shouldResetForLeverageChange;

  if (resetDependenciesChanged) {
    setPrevResetDeps({
      mode,
      asset,
      initialDirection,
      existingPositionDigest,
      initialLeverage,
      initialDraftDigest,
    });

    if (shouldResetForm) {
      // A direction switch keeps the leverage the trader picked: it belongs to
      // the market, not the side, and its save may still be in flight. When the
      // leverage itself is what changed, the incoming value is the newer one.
      const resetLeverageSource =
        initialDraft?.leverage ??
        (shouldResetForLeverageChange
          ? initialLeverage
          : latestLocalLeverage) ??
        initialLeverage;
      const resetLeverage = resetLeverageSource ?? TRADING_DEFAULTS.leverage;
      const defaultAmountFields =
        mode === 'new'
          ? buildDefaultNewOrderAmountFields(
              initialAmountValue,
              computeMaxAmount({
                leverage: resetLeverage,
                type: orderType,
                direction: initialDirection,
              }),
            )
          : {};

      setHasUserEditedAmount(Boolean(initialDraft?.amount));
      if (mode === 'modify') {
        setFormState({
          ...mockOrderFormDefaults,
          asset,
          direction: initialDirection,
          type: orderType,
          ...deriveModifyFields(existingPosition),
        });
      } else {
        setFormState(
          initialDraft
            ? buildNewOrderState()
            : {
                ...mockOrderFormDefaults,
                asset,
                direction: initialDirection,
                type: orderType,
                ...(resetLeverageSource !== undefined && {
                  leverage: resetLeverage,
                }),
                ...defaultAmountFields,
              },
        );
      }
    }
  }

  // A stale cached market can advertise a higher maximum than the fresh
  // metadata that replaces it, leaving the trader on a leverage the provider
  // will reject. Only new orders are pulled back: in modify mode the leverage
  // describes an existing position the provider already accepted.
  if (
    mode === 'new' &&
    formState.leverage !== undefined &&
    formState.leverage > maxLeverage
  ) {
    setFormState((prev) =>
      prev.leverage !== undefined && prev.leverage > maxLeverage
        ? withLeverage(
            prev,
            maxLeverage,
            computeMaxAmount({
              leverage: maxLeverage,
              type: prev.type,
              direction: prev.direction,
              limitPrice: prev.limitPrice,
            }),
          )
        : prev,
    );
  }

  // Apply an external one-shot limit-price prefill (e.g. an order-book price
  // tap). Declared after the reset sync so a mount-time prefill wins over the
  // form reset. Keyed on the object reference so each selection re-applies,
  // while manual edits between selections are preserved.
  // `false` sentinel ensures the initial prefill is applied on first render.
  const [prevLimitPricePrefill, setPrevLimitPricePrefill] = useState<
    typeof limitPricePrefill | false
  >(false);
  if (limitPricePrefill !== prevLimitPricePrefill) {
    setPrevLimitPricePrefill(limitPricePrefill);
    if (limitPricePrefill?.price) {
      setFormState((prev) => ({
        ...prev,
        limitPrice: limitPricePrefill.price,
      }));
    }
  }

  const parsedAmount =
    Number.parseFloat(formState.amount.replace(/,/gu, '')) || 0;
  let feeNotional: number | undefined;
  try {
    feeNotional = getPerpsNotionalUsd(
      mode === 'close' && existingPosition
        ? {
            size: existingPosition.size,
            price: currentPrice,
            closePercent: formState.closePercent,
          }
        : { usdAmount: formState.amount },
    );
  } catch (notionalError) {
    if (!(notionalError instanceof RangeError)) {
      throw notionalError;
    }
    // Invalid live values leave calculations unavailable until the next update.
  }
  const orderFees = usePerpsOrderFees({
    symbol: asset,
    orderType: formState.type,
    amount: feeNotional?.toString(),
  });
  const { feeRate } = orderFees;

  const defaultAmountFieldsForBalance =
    mode === 'new' && formState.leverage !== undefined
      ? buildDefaultNewOrderAmountFields(
          computeInitialAmountValue(formState.leverage, {
            limitPrice: formState.limitPrice,
            feeRate,
          }),
          computeMaxAmount({
            leverage: formState.leverage,
            type: formState.type,
            direction: formState.direction,
            limitPrice: formState.limitPrice,
            feeRate,
          }),
        )
      : {};
  const [prevDefaultAmountKey, setPrevDefaultAmountKey] = useState(
    `${mode}|${formState.leverage}|${availableBalance}|${feeRate}|${defaultAmountFieldsForBalance.amount}|${defaultAmountFieldsForBalance.balancePercent}`,
  );
  const defaultAmountKey = `${mode}|${formState.leverage}|${availableBalance}|${feeRate}|${defaultAmountFieldsForBalance.amount}|${defaultAmountFieldsForBalance.balancePercent}`;

  // `hasUserEditedAmount` state updates asynchronously; on the same render as a
  // form reset, derive the flag from the incoming draft so default-amount sync
  // does not clobber a restored amount when `defaultAmountKey` also changes.
  const userHasEditedAmount =
    resetDependenciesChanged && shouldResetForm
      ? Boolean(initialDraft?.amount)
      : hasUserEditedAmount;

  if (
    defaultAmountKey !== prevDefaultAmountKey &&
    mode === 'new' &&
    !userHasEditedAmount &&
    defaultAmountFieldsForBalance.amount &&
    (formState.amount !== defaultAmountFieldsForBalance.amount ||
      formState.balancePercent !== defaultAmountFieldsForBalance.balancePercent)
  ) {
    setPrevDefaultAmountKey(defaultAmountKey);
    setFormState((prev) => ({
      ...prev,
      ...defaultAmountFieldsForBalance,
    }));
  } else if (defaultAmountKey !== prevDefaultAmountKey) {
    setPrevDefaultAmountKey(defaultAmountKey);
  }

  // Notify parent of form state changes
  useEffect(() => {
    onFormStateChange?.(formState);
  }, [formState, onFormStateChange]);

  const maxAllowedAmount = useMemo<number | undefined>(() => {
    if (formState.leverage === undefined) {
      return undefined;
    }
    return computeMaxAmount({
      leverage: formState.leverage,
      type: formState.type,
      direction: formState.direction,
      limitPrice: formState.limitPrice,
      feeRate,
    });
  }, [
    computeMaxAmount,
    formState.leverage,
    formState.type,
    formState.direction,
    formState.limitPrice,
    feeRate,
  ]);
  const parsedLimitPrice = formState.limitPrice
    ? Number.parseFloat(formState.limitPrice.replace(/,/gu, ''))
    : NaN;
  const liquidationEntryPrice =
    formState.type === 'limit' &&
    Number.isFinite(parsedLimitPrice) &&
    parsedLimitPrice > 0
      ? parsedLimitPrice
      : currentPrice;
  const { liquidationPrice: controllerLiquidationPrice } =
    usePerpsLiquidationPrice({
      asset,
      direction: formState.direction,
      entryPrice: liquidationEntryPrice,
      leverage: formState.leverage,
      enabled:
        mode !== 'close' && parsedAmount > 0 && liquidationEntryPrice > 0,
    });

  // Calculate derived values
  const calculations = useMemo(() => {
    const displaySizeDecimals = sizeDecimals ?? szDecimals;

    if (feeNotional === undefined) {
      return {
        positionSize: null,
        marginRequired: null,
        liquidationPrice: null,
        liquidationPriceRaw: null,
        orderValue: null,
        estimatedFees: null,
      };
    }

    // For close mode, calculate based on close amount
    if (mode === 'close' && existingPosition) {
      const positionSize = Math.abs(parseFloat(existingPosition.size)) || 0;
      const closeAmount = (positionSize * formState.closePercent) / 100;
      const closeValueUsd = closeAmount * currentPrice;

      const estimatedFees = closeValueUsd * (feeRate ?? 0);

      return {
        positionSize: `${formatPositionSize(closeAmount, displaySizeDecimals)} ${displayAssetSymbol}`,
        marginRequired: null, // Not relevant for closing
        liquidationPrice: null, // Not relevant for closing
        liquidationPriceRaw: null,
        orderValue: formatPerpsFiat(closeValueUsd, {
          ranges: PRICE_RANGES_UNIVERSAL,
        }),
        estimatedFees,
      };
    }

    // For new/modify modes, calculate based on form amount.
    // Strip commas because amount can be programmatically set via formatNumber
    // (e.g. from slider / token input / percent input) which includes locale
    // grouping separators.
    const amount = parsedAmount;

    if (amount === 0 || formState.leverage === undefined) {
      return {
        positionSize: null,
        marginRequired: null,
        liquidationPrice: null,
        liquidationPriceRaw: null,
        orderValue: null,
        estimatedFees: null,
      };
    }

    // For limit orders, use the user-specified limit price for calculations.
    // Fall back to current market price if limit price is empty/invalid.
    let effectivePrice = currentPrice;
    if (formState.type === 'limit' && formState.limitPrice) {
      const parsedLimitOrderPrice = Number.parseFloat(
        formState.limitPrice.replace(/,/gu, ''),
      );
      if (Number.isFinite(parsedLimitOrderPrice) && parsedLimitOrderPrice > 0) {
        effectivePrice = parsedLimitOrderPrice;
      }
    }

    // For margin/position-size calculation, prefer the oracle mark price (oraclePx
    // from HyperLiquid's activeAssetCtx) because that is what the exchange uses to
    // assess margin requirements — matching what mobile shows for pre-trade estimates.
    // Limit orders use the limit price (the expected fill price) for accuracy.
    // Falls back to effectivePrice when the oracle price is not yet available.
    const safeMarkPrice =
      markPrice !== undefined && Number.isFinite(markPrice) && markPrice > 0
        ? markPrice
        : undefined;
    const effectiveMarginPrice =
      formState.type === 'limit'
        ? effectivePrice
        : (safeMarkPrice ?? effectivePrice);

    const positionSize =
      szDecimals === undefined
        ? amount / effectivePrice
        : Number(
            calculatePositionSize({
              amount: amount.toString(),
              price: effectivePrice,
              szDecimals,
            }),
          );
    // Match mobile: margin is based on mark/oracle price times the rounded position size.
    const notional = positionSize * effectiveMarginPrice;
    const marginRequired = Number(
      calculateMarginRequired({
        amount: notional.toString(),
        leverage: formState.leverage,
      }),
    );
    // Fees are charged on the actual execution notional, matching the close-mode path
    // and the exchange's own calculation.
    const estimatedFees = notional * (feeRate ?? 0);
    const controllerLiquidationPriceValue =
      Number.parseFloat(controllerLiquidationPrice) || 0;
    const liquidationPriceValue =
      controllerLiquidationPriceValue ||
      calculateFallbackLiquidationPrice(
        effectivePrice,
        formState.leverage,
        formState.direction,
        maxLeverage,
      );

    return {
      positionSize: `${formatPositionSize(positionSize, displaySizeDecimals)} ${displayAssetSymbol}`,
      marginRequired: formatPerpsFiat(marginRequired, {
        ranges: PRICE_RANGES_MINIMAL_VIEW,
      }),
      liquidationPrice:
        liquidationPriceValue > 0
          ? formatPerpsFiat(liquidationPriceValue, {
              ranges: PRICE_RANGES_UNIVERSAL,
            })
          : null,
      liquidationPriceRaw: liquidationPriceValue,
      orderValue: formatPerpsFiat(amount, {
        ranges: PRICE_RANGES_UNIVERSAL,
      }),
      estimatedFees,
    };
  }, [
    formState.leverage,
    formState.direction,
    formState.type,
    formState.limitPrice,
    currentPrice,
    mode,
    existingPosition,
    formState.closePercent,
    displayAssetSymbol,
    sizeDecimals,
    szDecimals,
    markPrice,
    feeRate,
    feeNotional,
    parsedAmount,
    controllerLiquidationPrice,
    maxLeverage,
  ]);

  // Form state update handlers
  const handleAmountChange = useCallback((amount: string) => {
    setHasUserEditedAmount(true);
    setFormState((prev) => ({ ...prev, amount }));
  }, []);

  const handleBalancePercentChange = useCallback((balancePercent: number) => {
    setFormState((prev) => ({ ...prev, balancePercent }));
  }, []);

  const handleLeverageChange = useCallback(
    (leverage: number) => {
      setLocalLeverage((prev) => {
        const picked =
          prev && prev.asset === asset && prev.mode === mode ? prev.values : [];
        // Newest last: the slider emits every step of a drag, so a value the
        // trader returns to has to move to the end rather than keep the place
        // it took on the way up.
        return {
          asset,
          mode,
          values: [...picked.filter((value) => value !== leverage), leverage],
        };
      });
      setFormState((prev) =>
        withLeverage(
          prev,
          leverage,
          computeMaxAmount({
            leverage,
            type: prev.type,
            direction: prev.direction,
            limitPrice: prev.limitPrice,
            feeRate,
          }),
        ),
      );
    },
    [asset, computeMaxAmount, feeRate, mode],
  );

  const handleAutoCloseEnabledChange = useCallback((enabled: boolean) => {
    setFormState((prev) => ({ ...prev, autoCloseEnabled: enabled }));
  }, []);

  const handleTakeProfitPriceChange = useCallback((takeProfitPrice: string) => {
    setFormState((prev) => ({ ...prev, takeProfitPrice }));
  }, []);

  const handleStopLossPriceChange = useCallback((stopLossPrice: string) => {
    setFormState((prev) => ({ ...prev, stopLossPrice }));
  }, []);

  // Close percent change handler (for close mode)
  const handleClosePercentChange = useCallback((percent: number) => {
    setFormState((prev) => ({ ...prev, closePercent: percent }));
  }, []);

  // Limit price change handler (for limit order mode)
  const handleLimitPriceChange = useCallback((limitPrice: string) => {
    setFormState((prev) => ({ ...prev, limitPrice }));
  }, []);

  const handleOrderTypeChange = useCallback((type: OrderType) => {
    setFormState((prev) => ({ ...prev, type }));
  }, []);

  // Submit handler
  const handleSubmit = useCallback(() => {
    onSubmit?.(formState);
  }, [formState, onSubmit]);

  return {
    formState,
    orderFees,
    closePercent: formState.closePercent,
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
  };
}
