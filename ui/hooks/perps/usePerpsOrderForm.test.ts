import { it } from '@jest/globals';
import { getMaxAllowedAmount } from '@metamask/perps-controller';
import { act } from '@testing-library/react';

import mockState from '../../../test/data/mock-state.json';
import { renderHookWithProvider } from '../../../test/lib/render-helpers-navigate';
import { submitRequestToBackground } from '../../store/background-connection';
import { usePerpsOrderFees } from './usePerpsOrderFees';
import { usePerpsOrderForm } from './usePerpsOrderForm';

jest.mock('./usePerpsOrderFees');

jest.mock('../../store/background-connection', () => ({
  submitRequestToBackground: jest.fn(),
}));

describe('usePerpsOrderForm', () => {
  const defaultOptions = {
    asset: 'BTC',
    currentPrice: 45000,
    initialDirection: 'long' as const,
    mode: 'new' as const,
  };

  const mockStateWithLocale = {
    metamask: {
      ...mockState.metamask,
    },
  };

  beforeEach(() => {
    jest.mocked(usePerpsOrderFees).mockReturnValue({
      feeRate: undefined,
      undiscountedFeeRate: undefined,
      metamaskFeeRateDiscountPercentage: undefined,
      isLoading: false,
      hasError: false,
    });
    jest.mocked(submitRequestToBackground).mockImplementation((method) => {
      const immediate = <ResolvedValue>(
        value: ResolvedValue,
      ): Promise<ResolvedValue> =>
        ({
          then(onFulfilled: (resolved: ResolvedValue) => unknown) {
            const result = onFulfilled(value);
            return immediate(result as ResolvedValue);
          },
          catch() {
            return immediate(value);
          },
          finally(onFinally: () => void) {
            onFinally();
            return immediate(value);
          },
        }) as Promise<ResolvedValue>;

      if (method === 'perpsCalculateLiquidationPrice') {
        return immediate('40000');
      }
      return immediate(undefined);
    });
  });

  it('quotes the latest USD amount without multiplying it by leverage', () => {
    const { result } = renderHookWithProvider(
      () => usePerpsOrderForm(defaultOptions),
      mockStateWithLocale,
    );
    act(() => result.current.handleAmountChange('1,000'));
    expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '1000',
    });
    act(() => result.current.handleAmountChange('200'));
    expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '200',
    });
  });

  it('quotes the current partial close notional', () => {
    const props = {
      ...defaultOptions,
      mode: 'close' as const,
      existingPosition: { size: '-2', entryPrice: '45000', leverage: 3 },
    };
    const { result, rerender } = renderHookWithProvider(
      () => usePerpsOrderForm(props),
      mockStateWithLocale,
    );
    act(() => result.current.handleClosePercentChange(25));
    expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '22500',
    });
    props.currentPrice = 46000;
    rerender();
    expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '23000',
    });
  });

  it('quotes the full USD notional for a formatted close position size', () => {
    renderHookWithProvider(
      () =>
        usePerpsOrderForm({
          ...defaultOptions,
          currentPrice: 20,
          mode: 'close',
          existingPosition: { size: '-1,000', entryPrice: '20', leverage: 3 },
        }),
      mockStateWithLocale,
    );
    expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '20000',
    });
  });

  it.each(['', '   ', '.', '2 ETH', 'Infinity'])(
    'leaves close calculations unavailable for live size %p and recovers',
    (size) => {
      const props = {
        ...defaultOptions,
        mode: 'close' as const,
        existingPosition: { size, entryPrice: '45000', leverage: 3 },
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      expect(result.current.calculations).toMatchObject({
        positionSize: null,
        orderValue: null,
        estimatedFees: null,
      });
      expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
        symbol: 'BTC',
        orderType: 'market',
        amount: undefined,
      });

      props.existingPosition = { ...props.existingPosition, size: '-2' };
      rerender();

      expect(result.current.calculations.estimatedFees).toBe(0);
      expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
        symbol: 'BTC',
        orderType: 'market',
        amount: '90000',
      });

      props.existingPosition = { ...props.existingPosition, size: '0' };
      rerender();

      expect(result.current.calculations.estimatedFees).toBe(0);
      expect(usePerpsOrderFees).toHaveBeenLastCalledWith({
        symbol: 'BTC',
        orderType: 'market',
        amount: '0',
      });
    },
  );

  describe('initialization', () => {
    it('initializes with default form state', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      expect(result.current.formState).toMatchObject({
        asset: 'BTC',
        direction: 'long',
        amount: '',
        leverage: 3,
        type: 'market',
        autoCloseEnabled: false,
        takeProfitPrice: '',
        stopLossPrice: '',
      });
    });

    it('initializes closePercent to 100', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      expect(result.current.closePercent).toBe(100);
    });

    it('pre-fills default order amount for new orders when balance is available', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            availableBalance: 100,
            szDecimals: 6,
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.amount).toBe('10');
    });

    // Regression: TAT-3763. The initial balancePercent used to be rounded to 2
    // decimals, so it rendered as a long decimal in the narrow percentage pill
    // next to the size slider and was visibly clipped ("22..."). It must be a
    // whole percent, matching every other writer of balancePercent.
    it('rounds the initial balancePercent to a whole number for new orders', () => {
      // 756.36 reproduces the reported defect: (10 / 3) / 756.36 * 100 is
      // 0.4407…, which the old 2-decimal rounding surfaced as 0.44.
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            availableBalance: 756.36,
            szDecimals: 6,
          }),
        mockStateWithLocale,
      );

      const { balancePercent } = result.current.formState;
      expect(balancePercent).toBe(0);
      expect(Number.isInteger(balancePercent)).toBe(true);
    });

    it('rounds a non-zero initial balancePercent to a whole number', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            availableBalance: 15,
            szDecimals: 6,
          }),
        mockStateWithLocale,
      );

      const { balancePercent } = result.current.formState;
      const expectedPercent = Math.round(
        (10 / (result.current.maxAllowedAmount as number)) * 100,
      );
      expect(balancePercent).toBe(expectedPercent);
      expect(Number.isInteger(balancePercent)).toBe(true);
    });

    it('recaps default order amount when price resolves after mount', () => {
      const props = {
        ...defaultOptions,
        currentPrice: 0,
        availableBalance: 1,
        szDecimals: 6,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      expect(result.current.formState.amount).toBe('10');

      props.currentPrice = 45000;
      act(() => {
        rerender();
      });

      expect(result.current.formState.amount).not.toBe('10');
      expect(Number.parseFloat(result.current.formState.amount)).toBeLessThan(
        10,
      );
    });

    it('recaps default order amount using current leverage after balance increases', () => {
      const props = {
        ...defaultOptions,
        currentPrice: 45000,
        availableBalance: 10,
        szDecimals: 6,
        initialLeverage: 3,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleLeverageChange(10);
      });

      // 100 rather than a larger balance so the 10x and 3x percentages stay
      // distinguishable once rounded to whole percents (1% vs 3%).
      props.availableBalance = 100;
      act(() => {
        rerender();
      });

      expect(result.current.formState.amount).toBe('10');
      const marginAtTenX = 10 / 10;
      const expectedBalancePercent = Math.round((marginAtTenX / 100) * 100);
      expect(result.current.formState.balancePercent).toBe(
        expectedBalancePercent,
      );
      const marginAtDefaultLeverage = 10 / 3;
      const balancePercentAtDefaultLeverage = Math.round(
        (marginAtDefaultLeverage / 100) * 100,
      );
      expect(result.current.formState.balancePercent).not.toBe(
        balancePercentAtDefaultLeverage,
      );
    });

    it('recaps default order amount when tradeable balance increases', () => {
      const props = {
        ...defaultOptions,
        currentPrice: 45000,
        availableBalance: 1,
        szDecimals: 6,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      const cappedAmount = Number.parseFloat(result.current.formState.amount);
      expect(cappedAmount).toBeLessThan(10);

      props.availableBalance = 1000;
      act(() => {
        rerender();
      });

      expect(result.current.formState.amount).toBe('10');
    });

    it('preserves user-edited amount when price resolves after mount', () => {
      const props = {
        ...defaultOptions,
        currentPrice: 0,
        availableBalance: 1,
        szDecimals: 6,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('5');
      });
      expect(result.current.formState.amount).toBe('5');

      props.currentPrice = 45000;
      act(() => {
        rerender();
      });

      expect(result.current.formState.amount).toBe('5');
    });

    it('uses initialLeverage when provided for new orders', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            initialLeverage: 7,
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.leverage).toBe(7);
    });

    it('restores transient fields from an unexpired order draft', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            availableBalance: 100,
            orderType: 'limit',
            initialDraft: {
              amount: '25',
              leverage: 5,
              type: 'limit',
              direction: 'long',
              limitPrice: '44000',
              takeProfitPrice: '50000',
              stopLossPrice: '40000',
            },
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState).toMatchObject({
        amount: '25',
        leverage: 5,
        type: 'limit',
        limitPrice: '44000',
        takeProfitPrice: '50000',
        stopLossPrice: '40000',
        autoCloseEnabled: true,
      });
    });

    it('preserves a restored amount when the available balance changes', () => {
      const props = {
        ...defaultOptions,
        availableBalance: 10,
        initialDraft: {
          amount: '25',
          leverage: 5,
          type: 'market' as const,
          direction: 'long' as const,
        },
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      props.availableBalance = 100;
      act(() => {
        rerender();
      });

      expect(result.current.formState.amount).toBe('25');
    });

    it('preserves a restored amount when the asset changes on a reused order page', () => {
      const props = {
        ...defaultOptions,
        asset: 'BTC',
        availableBalance: 100,
        initialDraft: {
          amount: '25',
          leverage: 5,
          type: 'market' as const,
          direction: 'long' as const,
        },
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      props.asset = 'ETH';
      act(() => {
        rerender();
      });

      expect(result.current.formState.amount).toBe('25');
    });

    it('applies initialLeverage when it changes after initial render (async hydration)', () => {
      const props = {
        ...defaultOptions,
        initialLeverage: undefined as number | undefined,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      expect(result.current.formState.leverage).toBe(3);

      props.initialLeverage = 8;
      act(() => {
        rerender();
      });

      expect(result.current.formState.leverage).toBe(8);
    });

    it('applies a persisted leverage that replaces the seeded default', () => {
      const props = {
        ...defaultOptions,
        initialLeverage: 3,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      expect(result.current.formState.leverage).toBe(3);

      props.initialLeverage = 10;
      act(() => {
        rerender();
      });

      expect(result.current.formState.leverage).toBe(10);
    });

    it('applies a lower market maximum that replaces a stale cached one', () => {
      const props = {
        ...defaultOptions,
        availableBalance: 100,
        initialLeverage: 25,
        maxLeverage: 40,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleLeverageChange(30);
      });
      expect(result.current.formState.leverage).toBe(30);

      // Fresh metadata replaces the cached market with a lower maximum, so the
      // page re-clamps the leverage it seeds.
      props.maxLeverage = 10;
      props.initialLeverage = 10;
      act(() => {
        rerender();
      });

      expect(result.current.formState.leverage).toBe(10);
    });

    it('clamps a locally picked leverage when the maximum drops before the save lands', () => {
      const props = {
        ...defaultOptions,
        availableBalance: 100,
        initialLeverage: 3,
        maxLeverage: 40,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleLeverageChange(30);
      });

      // The save is still in flight, so `initialLeverage` stays at the persisted
      // 3 and only the maximum moves.
      props.maxLeverage = 10;
      act(() => {
        rerender();
      });

      expect(result.current.formState.leverage).toBe(10);
    });

    it('carries the last picked leverage rather than an earlier peak of the drag', () => {
      const props = {
        ...defaultOptions,
        availableBalance: 100,
        initialLeverage: 3,
        initialDirection: 'long' as 'long' | 'short',
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      // The slider emits every step, so dragging up to 6 and back down to 4
      // revisits values already seen.
      act(() => {
        result.current.handleLeverageChange(4);
        result.current.handleLeverageChange(5);
        result.current.handleLeverageChange(6);
        result.current.handleLeverageChange(5);
        result.current.handleLeverageChange(4);
      });
      expect(result.current.formState.leverage).toBe(4);

      props.initialDirection = 'short';
      act(() => {
        rerender();
      });

      expect(result.current.formState).toMatchObject({
        direction: 'short',
        leverage: 4,
      });
    });

    it('keeps a pending leverage edit and ignores its stale acknowledgment across a direction switch', () => {
      const props = {
        ...defaultOptions,
        availableBalance: 100,
        initialLeverage: 3,
        initialDirection: 'long' as 'long' | 'short',
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleLeverageChange(5);
        result.current.handleLeverageChange(6);
      });

      // Switching side before either save is acknowledged rebuilds the form,
      // which must keep the market's leverage rather than the stale persisted 3.
      props.initialDirection = 'short';
      act(() => {
        rerender();
      });
      expect(result.current.formState).toMatchObject({
        direction: 'short',
        leverage: 6,
      });

      act(() => {
        result.current.handleAmountChange('25');
      });

      props.initialLeverage = 5;
      act(() => {
        rerender();
      });

      expect(result.current.formState).toMatchObject({
        amount: '25',
        direction: 'short',
        leverage: 6,
      });
    });

    it('does not reset edited fields when a delayed leverage acknowledgment is stale', () => {
      const props = {
        ...defaultOptions,
        availableBalance: 100,
        initialLeverage: 3,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('25');
        result.current.handleOrderTypeChange('limit');
        result.current.handleLimitPriceChange('44000');
        result.current.handleTakeProfitPriceChange('50000');
        result.current.handleStopLossPriceChange('40000');
        result.current.handleLeverageChange(5);
        result.current.handleLeverageChange(6);
      });

      props.initialLeverage = 5;
      act(() => {
        rerender();
      });

      expect(result.current.formState).toMatchObject({
        amount: '25',
        leverage: 6,
        type: 'limit',
        limitPrice: '44000',
        takeProfitPrice: '50000',
        stopLossPrice: '40000',
      });
    });

    it('does not reset edited fields when persisted leverage catches up', () => {
      const props = {
        ...defaultOptions,
        availableBalance: 100,
        initialLeverage: 3,
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('25');
        result.current.handleOrderTypeChange('limit');
        result.current.handleLimitPriceChange('44000');
        result.current.handleTakeProfitPriceChange('50000');
        result.current.handleStopLossPriceChange('40000');
        result.current.handleLeverageChange(5);
      });

      props.initialLeverage = 5;
      act(() => {
        rerender();
      });

      expect(result.current.formState).toMatchObject({
        amount: '25',
        leverage: 5,
        type: 'limit',
        limitPrice: '44000',
        takeProfitPrice: '50000',
        stopLossPrice: '40000',
      });
    });

    it('ignores initialLeverage in modify mode (uses position leverage)', () => {
      const existingPosition = {
        size: '1.0',
        leverage: 5,
        entryPrice: '44000',
      };
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'modify',
            existingPosition,
            initialLeverage: 10,
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.leverage).toBe(5);
    });

    it('initializes with short direction when specified', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            initialDirection: 'short',
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.direction).toBe('short');
    });
  });

  describe('modify mode', () => {
    const existingPosition = {
      size: '2.5',
      leverage: 5,
      entryPrice: '44000',
      takeProfitPrice: '50000',
      stopLossPrice: '40000',
    };

    it('does not use a new-order default to calculate missing position margin', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'modify',
            initialLeverage: 10,
            existingPosition: { ...existingPosition, leverage: undefined },
          }),
        mockStateWithLocale,
      );

      act(() => result.current.handleAmountChange('100'));
      expect(result.current.formState.leverage).toBeUndefined();
      expect(result.current.calculations.marginRequired).toBeNull();
    });

    it('pre-populates leverage from existing position', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'modify',
            existingPosition,
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.leverage).toBe(5);
    });

    it('pre-populates TP/SL from existing position', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'modify',
            existingPosition,
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.takeProfitPrice).toBe('50000');
      expect(result.current.formState.stopLossPrice).toBe('40000');
    });

    it('enables auto-close when TP/SL exists', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'modify',
            existingPosition,
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.autoCloseEnabled).toBe(true);
    });

    it('initializes amount empty so user enters size increase, not total', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'modify',
            existingPosition,
          }),
        mockStateWithLocale,
      );

      expect(result.current.formState.amount).toBe('');
      expect(result.current.formState.balancePercent).toBe(0);
    });
  });

  describe('handlers', () => {
    it('handleAmountChange updates amount', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('1000');
      });

      expect(result.current.formState.amount).toBe('1000');
    });

    it('handleBalancePercentChange updates balancePercent', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleBalancePercentChange(50);
      });

      expect(result.current.formState.balancePercent).toBe(50);
    });

    it('handleLeverageChange updates leverage', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleLeverageChange(10);
      });

      expect(result.current.formState.leverage).toBe(10);
    });

    it('handleAutoCloseEnabledChange updates autoCloseEnabled', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAutoCloseEnabledChange(true);
      });

      expect(result.current.formState.autoCloseEnabled).toBe(true);
    });

    it('handleTakeProfitPriceChange updates takeProfitPrice', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleTakeProfitPriceChange('50000');
      });

      expect(result.current.formState.takeProfitPrice).toBe('50000');
    });

    it('handleStopLossPriceChange updates stopLossPrice', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleStopLossPriceChange('40000');
      });

      expect(result.current.formState.stopLossPrice).toBe('40000');
    });

    it('handleClosePercentChange updates closePercent', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleClosePercentChange(50);
      });

      expect(result.current.closePercent).toBe(50);
    });

    it('handleSubmit calls onSubmit with form state', () => {
      const onSubmit = jest.fn();
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            onSubmit,
          }),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('1000');
      });

      act(() => {
        result.current.handleSubmit();
      });

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          asset: 'BTC',
          amount: '1000',
        }),
      );
    });
  });

  describe('calculations', () => {
    it('returns null values when amount is 0', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      expect(result.current.calculations.positionSize).toBeNull();
      expect(result.current.calculations.marginRequired).toBeNull();
      expect(result.current.calculations.liquidationPrice).toBeNull();
      expect(result.current.calculations.orderValue).toBeNull();
      expect(result.current.calculations.estimatedFees).toBeNull();
    });

    it('calculates values when amount is entered', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('1000');
      });

      expect(result.current.calculations.positionSize).toBeDefined();
      expect(result.current.calculations.marginRequired).toBeDefined();
      expect(result.current.calculations.liquidationPrice).toBeDefined();
      expect(result.current.calculations.orderValue).toBeDefined();
      expect(result.current.calculations.estimatedFees).toBeDefined();
    });

    it('calculates close values in close mode', () => {
      const existingPosition = {
        size: '2.0',
        leverage: 5,
        entryPrice: '45000',
      };

      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'close',
            existingPosition,
          }),
        mockStateWithLocale,
      );

      // Default 100% close of 2.0 BTC at $45000
      expect(result.current.calculations.positionSize).toBeDefined();
      expect(result.current.calculations.orderValue).toBeDefined();
      expect(result.current.calculations.marginRequired).toBeNull();
      expect(result.current.calculations.liquidationPrice).toBeNull();
    });

    it('uses markPrice (oracle) for margin calculation when provided', () => {
      // amount=$15, leverage=3x, currentPrice=$24.95, markPrice=$25.65, szDecimals=1
      // positionSize = round(15/24.95, 1) = 0.6, but 0.6 * 24.95 = 14.97 < 15,
      // so calculatePositionSize bumps up to 0.7.
      // notional = 0.7 × 25.65 = $17.955, margin = $17.955 / 3 ≈ $5.98 (float truncation)
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            currentPrice: 24.95, // mid/candle price — different from oracle
            markPrice: 25.65, // oracle price — what mobile uses for margin
            szDecimals: 1,
          }),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('15');
        result.current.handleLeverageChange(3);
      });

      // Assertion verified: '5.98' matches the bumped-position-size calculation above.
      expect(result.current.calculations.marginRequired).toContain('5.98');
    });

    it('falls back to currentPrice for margin when markPrice is not provided', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            currentPrice: 45000,
            // markPrice omitted — should fall back
          }),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('9000');
        result.current.handleLeverageChange(3);
      });

      // margin = 9000 / 3 = $3,000 using currentPrice as fallback
      expect(result.current.calculations.marginRequired).toContain('3,000');
    });

    it('uses limit price (not markPrice) for margin on limit orders', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            currentPrice: 45000,
            markPrice: 44000, // oracle — should be ignored for limit orders
            orderType: 'limit',
          }),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('9000');
        result.current.handleLimitPriceChange('45000');
        result.current.handleLeverageChange(3);
      });

      // margin = 9000 / 3 = $3,000 using the limit price, not markPrice
      expect(result.current.calculations.marginRequired).toContain('3,000');
    });

    it('calculates margin as notional divided by leverage (no fee included)', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('10000');
        result.current.handleLeverageChange(10);
      });

      // Size = $10,000, leverage = 10x → margin = $10,000 / 10 = $1,000
      // Fees are a separate line item and are NOT included in margin
      expect(result.current.calculations.marginRequired).not.toBeNull();
      expect(result.current.calculations.marginRequired).toContain('1,000');
      expect(result.current.calculations.marginRequired).not.toContain(
        '10,000',
      );
    });

    it('sets orderValue equal to size (not size × leverage)', () => {
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(defaultOptions),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('5000');
        result.current.handleLeverageChange(5);
      });

      // orderValue should be $5000 (the size), not $25000 (size × leverage)
      expect(result.current.calculations.orderValue).toContain('5,000');
      expect(result.current.calculations.orderValue).not.toContain('25,000');
    });

    it('recalculates balancePercent when leverage changes', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            availableBalance: 1000,
          }),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('5000');
        result.current.handleLeverageChange(10);
      });

      // Size $5000 relative to venue-aware maxAllowedAmount at 10x leverage
      const expectedAt10x = Math.round(
        (5000 / (result.current.maxAllowedAmount as number)) * 100,
      );
      expect(result.current.formState.balancePercent).toBe(expectedAt10x);

      act(() => {
        result.current.handleLeverageChange(5);
      });

      // Same size $5000 now exceeds venue-aware max at 5x → capped at 100%
      expect(result.current.formState.balancePercent).toBe(100);
    });

    it('recalculates when closePercent changes', () => {
      const existingPosition = {
        size: '2.0',
        leverage: 5,
        entryPrice: '45000',
      };

      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            mode: 'close',
            existingPosition,
          }),
        mockStateWithLocale,
      );

      const initialPositionSize = result.current.calculations.positionSize;

      act(() => {
        result.current.handleClosePercentChange(50);
      });

      // 50% close should give different position size than 100%
      expect(result.current.calculations.positionSize).not.toBe(
        initialPositionSize,
      );
    });

    it('uses dot-decimal limit price correctly in calculations', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            orderType: 'limit',
          }),
        mockState,
      );

      act(() => {
        result.current.handleAmountChange('1000');
      });

      act(() => {
        result.current.handleLimitPriceChange('45050.00');
      });

      expect(result.current.calculations.positionSize).toContain('BTC');
      // Amount is treated as notional position size (TAT-2684 fix), so
      // orderValue equals the entered amount ($1000) regardless of leverage.
      expect(result.current.calculations.orderValue).toBe('$1,000');
    });
  });

  describe('order type prop', () => {
    it('preserves amount and leverage when orderType prop changes', () => {
      let orderType: 'market' | 'limit' = 'market';
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm({ ...defaultOptions, orderType }),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleAmountChange('1000');
        result.current.handleLeverageChange(10);
      });

      orderType = 'limit';
      act(() => {
        rerender();
      });

      expect(result.current.formState.amount).toBe('1000');
      expect(result.current.formState.leverage).toBe(10);
      expect(result.current.formState.type).toBe('limit');
    });
  });

  describe('limit price prefill', () => {
    it('applies the prefilled limit price', () => {
      const props = {
        ...defaultOptions,
        orderType: 'limit' as const,
        limitPricePrefill: { price: '73790' },
      };
      const { result } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      expect(result.current.formState.limitPrice).toBe('73790');
    });

    it('re-applies when a new prefill object is provided', () => {
      const props = {
        ...defaultOptions,
        orderType: 'limit' as const,
        limitPricePrefill: { price: '73790' } as { price: string },
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      // User manually overrides the prefilled value.
      act(() => {
        result.current.handleLimitPriceChange('70000');
      });
      expect(result.current.formState.limitPrice).toBe('70000');

      // A fresh object (new tap) re-applies even for the same price.
      props.limitPricePrefill = { price: '73790' };
      act(() => {
        rerender();
      });

      expect(result.current.formState.limitPrice).toBe('73790');
    });

    it('does not overwrite manual edits without a new prefill object', () => {
      const props = {
        ...defaultOptions,
        orderType: 'limit' as const,
        limitPricePrefill: { price: '73790' } as { price: string },
      };
      const { result, rerender } = renderHookWithProvider(
        () => usePerpsOrderForm(props),
        mockStateWithLocale,
      );

      act(() => {
        result.current.handleLimitPriceChange('70000');
      });

      // Re-render without changing the prefill reference must not clobber edits.
      act(() => {
        rerender();
      });

      expect(result.current.formState.limitPrice).toBe('70000');
    });
  });

  describe('form state change callback', () => {
    it('calls onFormStateChange when form state changes', () => {
      const onFormStateChange = jest.fn();
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            onFormStateChange,
          }),
        mockStateWithLocale,
      );

      // Clear initial call
      onFormStateChange.mockClear();

      act(() => {
        result.current.handleAmountChange('500');
      });

      expect(onFormStateChange).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: '500',
        }),
      );
    });
  });

  describe('getMaxAllowedAmount sizing (perps-controller 31.0.0)', () => {
    it('computes maxAllowedAmount below balance × leverage under a market Long buy-price cap', () => {
      const { result: longResult } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            currentPrice: 100,
            szDecimals: 2,
            initialDirection: 'long',
            initialLeverage: 10,
            availableBalance: 1000,
            maxSlippageBps: 500,
          }),
        mockStateWithLocale,
      );

      const expectedLongMax = getMaxAllowedAmount({
        spendableBalance: 1000,
        assetPrice: 100,
        assetSzDecimals: 2,
        leverage: 10,
        orderType: 'market',
        isBuy: true,
        maxSlippageBps: 500,
      });

      expect(longResult.current.maxAllowedAmount).toBe(expectedLongMax);
      expect(longResult.current.maxAllowedAmount).toBeLessThan(1000 * 10);

      const { result: shortResult } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            currentPrice: 100,
            szDecimals: 2,
            initialDirection: 'short',
            initialLeverage: 10,
            availableBalance: 1000,
            maxSlippageBps: 500,
          }),
        mockStateWithLocale,
      );

      expect(longResult.current.maxAllowedAmount).toBeLessThan(
        shortResult.current.maxAllowedAmount as number,
      );
    });

    it('caps maxAllowedAmount when marginTiers constrain leverage', () => {
      const marginTiers = [
        { lowerBound: 0, maxLeverage: 10 },
        { lowerBound: 5000, maxLeverage: 5 },
      ];

      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            currentPrice: 100,
            szDecimals: 2,
            initialDirection: 'short',
            initialLeverage: 10,
            availableBalance: 2000,
            marginTiers,
          }),
        mockStateWithLocale,
      );

      const expectedTieredMax = getMaxAllowedAmount({
        spendableBalance: 2000,
        assetPrice: 100,
        assetSzDecimals: 2,
        leverage: 10,
        orderType: 'market',
        isBuy: false,
        marginTiers,
      });

      expect(result.current.maxAllowedAmount).toBe(expectedTieredMax);
      expect(result.current.maxAllowedAmount).toBeLessThan(2000 * 10);
    });

    it('sizes limit Max on the limit execution price instead of double-discounting above market', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            asset: 'ETH',
            currentPrice: 3000,
            szDecimals: 4,
            orderType: 'limit',
            initialDirection: 'short',
            initialLeverage: 1,
            availableBalance: 12,
            initialDraft: {
              direction: 'short',
              type: 'limit',
              leverage: 1,
              limitPrice: '3600',
            },
          }),
        mockStateWithLocale,
      );

      const expectedLimitMax = getMaxAllowedAmount({
        spendableBalance: 12,
        assetPrice: 3600,
        assetSzDecimals: 4,
        leverage: 1,
        orderType: 'limit',
        limitPrice: 3600,
        isBuy: false,
      });

      expect(result.current.maxAllowedAmount).toBe(expectedLimitMax);
      expect(result.current.maxAllowedAmount).toBeGreaterThanOrEqual(10);
    });

    it('leaves maxAllowedAmount undefined when availableBalance is unknown', () => {
      const { result } = renderHookWithProvider(
        () =>
          usePerpsOrderForm({
            ...defaultOptions,
            currentPrice: 100,
            availableBalance: undefined,
          }),
        mockStateWithLocale,
      );

      expect(result.current.maxAllowedAmount).toBeUndefined();
    });
  });
});
