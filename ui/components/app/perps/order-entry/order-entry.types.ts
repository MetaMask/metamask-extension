import type {
  FeeCalculationResult,
  InputMethod,
  MarketInfo,
} from '@metamask/perps-controller';
import { OrderType } from '../types';

/**
 * Order direction for perps trading
 * - 'long': Betting the asset price will increase
 * - 'short': Betting the asset price will decrease
 */
export type OrderDirection = 'long' | 'short';

/**
 * Unit type for TP/SL values
 * - 'percent': Value as percentage gain/loss
 * - 'usd': Value as absolute USD amount
 */
export type TPSLUnit = 'percent' | 'usd';

/**
 * Order mode for the order entry component
 * - 'new': Creating a new position
 * - 'modify': Modifying an existing position (add margin, adjust TP/SL)
 * - 'close': Closing an existing position (partial or full)
 */
export type OrderMode = 'new' | 'modify' | 'close';

/**
 * Existing position data for pre-populating the order form
 * Used in 'modify' and 'close' modes
 */
export type ExistingPositionData = {
  /** Asset symbol (e.g., 'ETH', 'BTC') - used for tracking position identity */
  symbol?: string;
  /** Position size (signed: positive = long, negative = short) */
  size: string;
  /** Venue-reported leverage, absent when unavailable. */
  leverage?: number;
  /** Entry price for reference display */
  entryPrice: string;
  /** Take profit price (if set) */
  takeProfitPrice?: string;
  /** Stop loss price (if set) */
  stopLossPrice?: string;
};

/**
 * Form state for the order entry component
 * Manages all user inputs for creating a perps order
 */
export type OrderFormState = {
  /** Asset symbol (e.g., 'BTC', 'ETH') */
  asset: string;
  /** Order direction - long or short */
  direction: OrderDirection;
  /** Percentage of the existing position to close in close mode */
  closePercent: number;
  /** USD amount to trade (string for input handling) */
  amount: string;
  /** Leverage multiplier (1-50x typically) */
  leverage: number | undefined;
  /** Percentage of available balance (0-100) */
  balancePercent: number;
  /** Take profit price (optional) */
  takeProfitPrice: string;
  /** Stop loss price (optional) */
  stopLossPrice: string;
  /** Limit price for limit orders */
  limitPrice: string;
  /** Order type - market or limit */
  type: OrderType;
  /** Whether auto-close (TP/SL) section is enabled */
  autoCloseEnabled: boolean;
};

/**
 * Transient new-order fields persisted by PerpsController for a short return
 * window. Derived fields such as balancePercent and autoCloseEnabled are
 * reconstructed when the form is restored.
 */
export type OrderFormDraft = Pick<OrderFormState, 'type' | 'direction'> &
  Partial<
    Pick<
      OrderFormState,
      'amount' | 'leverage' | 'takeProfitPrice' | 'stopLossPrice' | 'limitPrice'
    >
  >;

/**
 * Calculated values derived from form state
 * These are read-only display values
 */
export type OrderCalculations = {
  /** Position size in asset units */
  positionSize: string | null;
  /** Margin required for the position */
  marginRequired: string | null;
  /** Estimated liquidation price (formatted) */
  liquidationPrice: string | null;
  /** Raw estimated liquidation price as a number (for comparisons) */
  liquidationPriceRaw: number | null;
  /** Total order value in USD */
  orderValue: string | null;
  /** Estimated trading fees (raw USD amount) */
  estimatedFees: number | null;
};

/**
 * Props for the main OrderEntry component
 */
export type OrderEntryProps = {
  /** Asset symbol to trade (e.g., 'BTC', 'ETH') */
  asset: string;
  /** Current asset price in USD */
  currentPrice: number;
  /** Maximum leverage allowed for this asset */
  maxLeverage: number;
  /** Available balance for trading, undefined when per-market buying power is unknown. */
  availableBalance?: number;
  /** Initial order direction (defaults to 'long') */
  initialDirection?: OrderDirection;
  /** Callback when order is submitted (used when showSubmitButton is true) */
  onSubmit?: (formState: OrderFormState) => void;
  /** Callback when form state changes (used when showSubmitButton is false) */
  onFormStateChange?: (formState: OrderFormState) => void;
  /** Callback when the user changes the size via a specific input control */
  onInputMethodChange?: (inputMethod: InputMethod) => void;
  /** Callback when calculated values change (liquidation price, margin, fees) */
  onCalculationsChange?: (calculations: OrderCalculations) => void;
  /** Whether to show the internal submit button (defaults to true) */
  showSubmitButton?: boolean;
  /** Whether to show the order summary inside the form (defaults to true) */
  showOrderSummary?: boolean;
  /** Order mode: 'new' for opening, 'modify' for adjusting, 'close' for closing (defaults to 'new') */
  mode?: OrderMode;
  /** Existing position data for pre-populating form in modify/close modes */
  existingPosition?: ExistingPositionData;
  /** Order type: 'market' or 'limit' (defaults to 'market') */
  orderType?: OrderType;
  /** Mid price from top-of-book for limit order Mid button */
  midPrice?: number;
  /** Callback when user changes order type (Market/Limit) */
  onOrderTypeChange?: (orderType: OrderType) => void;
  /** Callback when add-funds icon is pressed in the amount input */
  onAddFunds?: () => void;
  /** True while the live perps account stream is still hydrating */
  isLoadingAccount?: boolean;
  /** True when the account is known to hold no tradeable collateral */
  hasNoAvailableBalance?: boolean;
  /** Initial leverage override for new orders (e.g. last used leverage for this market) */
  initialLeverage?: number;
  /** Unexpired same-market draft used to restore a new-order form. */
  initialDraft?: OrderFormDraft;
  /** Called when the user selects a leverage value. */
  onLeverageChange?: (leverage: number) => void;
  /** Market size decimals for controller-based position-size formatting */
  sizeDecimals?: number;
  /**
   * Venue mark price (markPx from HyperLiquid's activeAssetCtx feed).
   * Used for margin calculation to match mobile's source of truth.
   * Falls back to currentPrice when not yet available.
   */
  markPrice?: number;
  /** Venue margin tiers used to cap leverage when sizing Max amount. */
  marginTiers?: MarketInfo['marginTiers'];
  /** Active market-order slippage tolerance in basis points for Max sizing. */
  maxSlippageBps?: number;
  /** Auto-focus the USD size input on mount / when market order type is active */
  autoFocusUsd?: boolean;
  /** Auto-focus the limit price input on mount / when switching to limit order type */
  autoFocusLimitPrice?: boolean;
  /** Placeholder override for the USD input. Defaults to AmountInput's '0.00'. */
  usdPlaceholder?: string;
  /**
   * One-shot limit-price prefill (e.g. from tapping a price in the order book).
   * Provide a fresh object per selection; the value is applied to the limit
   * price input while manual edits between selections are preserved.
   */
  limitPricePrefill?: { price: string };
};

/**
 * Props for DirectionTabs component
 */
export type DirectionTabsProps = {
  /** Currently selected direction */
  direction: OrderDirection;
  /** Callback when direction changes */
  onDirectionChange: (direction: OrderDirection) => void;
};

/**
 * Props for AmountInput component
 */
export type AmountInputProps = {
  /** Current amount value (USD) */
  amount: string;
  /** Callback when amount changes */
  onAmountChange: (amount: string) => void;
  /**
   * Callback reporting which control the user used to set the size
   * (keypad/slider/percentage/max), for analytics attribution.
   */
  onInputMethodChange?: (inputMethod: InputMethod) => void;
  /** Current balance percentage (0-100) */
  balancePercent: number;
  /** Callback when balance percentage changes */
  onBalancePercentChange: (percent: number) => void;
  /** Available balance for calculating percentages, undefined when per-market buying power is unknown. */
  availableBalance?: number;
  /** Controller-calculated maximum USD order size for 100% / Max controls. */
  maxAllowedAmount?: number;
  /** Current leverage (affects max amount) */
  leverage: number;
  /** Asset symbol for token conversion display */
  asset: string;
  /** Current asset price for token conversion */
  currentPrice: number;
  /**
   * HyperLiquid size decimals for the asset (from MarketInfo.szDecimals). Used
   * to cap the token-input display precision so PUMP (szDecimals=0) never shows
   * fractional token counts and ETH (szDecimals=4) stops at 4 decimals instead
   * of the previous hard-coded 6.
   */
  szDecimals?: number;
  /** Current open position size in asset units, shown when increasing exposure */
  currentPositionSize?: string;
  /** Callback when add-funds icon is pressed */
  onAddFunds?: () => void;
  /** True while the live perps account stream is still hydrating */
  isLoadingAccount?: boolean;
  /** True when the account is known to hold no tradeable collateral */
  hasNoAvailableBalance?: boolean;
  /** Auto-focus the USD input on mount (used for keyboard-first order entry) */
  autoFocus?: boolean;
  /** Placeholder override for the USD input. Defaults to '0.00'. */
  usdPlaceholder?: string;
  /** Ref to the USD input element so parents can imperatively refocus it on order-type changes */
  usdInputRef?:
    | React.MutableRefObject<HTMLInputElement | null>
    | ((instance: HTMLInputElement | null) => void);
};

/**
 * Props for LeverageSlider component
 */
export type LeverageSliderProps = {
  /** Current leverage value */
  leverage: number;
  /** Callback when leverage changes */
  onLeverageChange: (leverage: number) => void;
  /** Maximum allowed leverage */
  maxLeverage: number;
  /** Minimum allowed leverage (default: 1) */
  minLeverage?: number;
};

/**
 * Props for OrderSummary component
 */
export type OrderSummaryProps = {
  /** Margin required for the position */
  marginRequired: string | null;
  /** Estimated trading fees (raw USD amount, after discount) */
  estimatedFees: number | null;
  /** Estimated trading fees before any VIP discount (raw USD amount) */
  originalEstimatedFees?: number | null;
  /** Estimated liquidation price */
  liquidationPrice: string | null;
  /**
   * MetaMask fee discount percentage (whole numbers). When provided and
   * positive, the fees row renders a Member or VIP badge alongside the fee value.
   */
  metamaskFeeRateDiscountPercentage?: number;
  /**
   * Source that priced this fee. `subscription` shows the orange Member badge.
   */
  feeSource?: FeeCalculationResult['feeSource'];
  /** MetaMask fee rate used in the fees tooltip. */
  metamaskFeeRate?: number;
  /** MetaMask fee rate before any VIP discount. */
  originalMetamaskFeeRate?: number;
  /** Protocol/provider fee rate used in the fees tooltip. */
  protocolFeeRate?: number;
  /** Label for the protocol/provider fee rate in the fees tooltip. */
  protocolFeeLabel?: string;
  /** Whether to show the slippage row (market orders only). */
  showSlippageRow?: boolean;
  /** Formatted slippage value, e.g. "Est: 0.12% / Max: 3%" */
  slippageDisplay?: string | null;
  /** True when estimated slippage exceeds the configured max. */
  exceedsMaxSlippage?: boolean;
  /** Opens the max-slippage configuration modal. */
  onSlippageClick?: () => void;
  /** Disables slippage row interaction while the persisted cap is still loading. */
  isSlippageRowDisabled?: boolean;
};

/**
 * Props for AutoCloseSection component
 */
export type AutoCloseSectionProps = {
  /** Whether auto-close is enabled */
  enabled: boolean;
  /** Callback when enabled state changes */
  onEnabledChange: (enabled: boolean) => void;
  /** Take profit price */
  takeProfitPrice: string;
  /** Callback when TP price changes */
  onTakeProfitPriceChange: (price: string) => void;
  /** Stop loss price */
  stopLossPrice: string;
  /** Callback when SL price changes */
  onStopLossPriceChange: (price: string) => void;
  /** Current order direction (affects TP/SL validation) */
  direction: OrderDirection;
  /** Current asset price (for TP/SL calculations and new orders) */
  currentPrice: number;
  /** Position entry price (for modify mode - use instead of currentPrice for accurate % calc) */
  entryPrice?: number;
  /** Signed position size in asset units (positive=long, negative=short) for estimated PnL */
  estimatedSize?: number;
  /** Shared notional used to resolve the builder rate for both triggers. */
  feeNotionalUsd?: number;
  /** Order type – used to pick the correct validation reference price */
  orderType?: OrderType;
  /** Limit price string – used as the reference price for limit-order TP/SL validation */
  limitPrice?: string;
  /** Estimated liquidation price – used for stop-loss safety validation */
  liquidationPrice?: number | null;
  /** Leverage multiplier - used to convert RoE % to price change % (RoE% = priceChange% * leverage) */
  leverage: number;
  /** Asset symbol (e.g. 'BTC', 'ETH') – used to fetch dynamic closing fee rates */
  asset: string;
};

/**
 * Props for CloseAmountSection component
 * Used in 'close' mode to select how much of the position to close
 */
export type CloseAmountSectionProps = {
  /** Total position size (absolute value) */
  positionSize: string;
  /** Percentage of position to close (0-100, default 100) */
  closePercent: number;
  /** Callback when close percentage changes */
  onClosePercentChange: (percent: number) => void;
  /** Asset symbol for display */
  asset: string;
  /** Current asset price for USD value calculation */
  currentPrice: number;
  /** Market size decimals for controller-based position-size formatting */
  sizeDecimals?: number;
  /**
   * Callback when the user changes the close amount via a specific input
   * control (keypad/slider/percentage/max), for analytics attribution.
   */
  onInputMethodChange?: (inputMethod: InputMethod) => void;
};
