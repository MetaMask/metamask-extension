import { it } from '@jest/globals';
import { act, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MarketInfo } from '@metamask/perps-controller';
import React from 'react';

import mockState from '../../../../../test/data/mock-state.json';
import { enLocale as messages } from '../../../../../test/lib/i18n-helpers';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import configureStore from '../../../../store/store';
import { submitRequestToBackground } from '../../../../store/background-connection';
import { OrderEntry } from './order-entry';
import { resetSizeDenominations } from './components/amount-input/size-denomination-store';

jest.mock('../../../../hooks/perps/useUserHistory', () => ({
  useUserHistory: () => ({
    userHistory: [],
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

jest.mock('../../../../hooks/perps/usePerpsTransactionHistory', () => ({
  usePerpsTransactionHistory: () => ({
    transactions: [],
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

const BTC_MARKET_INFO: MarketInfo = {
  name: 'BTC',
  szDecimals: 5,
  maxLeverage: 40,
  marginTableId: 0,
};
let mockMarketInfo: MarketInfo | undefined;
jest.mock('../../../../hooks/perps/usePerpsMarketInfo', () => ({
  usePerpsMarketInfo: () => ({ market: mockMarketInfo, isLoading: false }),
}));

const mockUsePerpsOrderFees = jest.fn();
jest.mock('../../../../hooks/perps/usePerpsOrderFees', () => ({
  ...jest.requireActual('../../../../hooks/perps/usePerpsOrderFees'),
  usePerpsOrderFees: (options: Record<string, unknown>) => {
    mockUsePerpsOrderFees(options);
    return { feeRate: 0.00145, isLoading: false };
  },
}));

jest.mock('../../../../store/background-connection', () => ({
  submitRequestToBackground: jest.fn(),
}));

const mockStore = configureStore({
  metamask: {
    ...mockState.metamask,
  },
});

describe('OrderEntry', () => {
  const defaultProps = {
    asset: 'BTC',
    currentPrice: 45250.0,
    maxLeverage: 20,
    availableBalance: 10000.0,
    onSubmit: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    resetSizeDenominations();
    mockMarketInfo = undefined;
    jest.mocked(submitRequestToBackground).mockImplementation((method) => {
      function immediate<ResolvedValue>(
        value: ResolvedValue,
      ): Promise<ResolvedValue> {
        return {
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
        } as Promise<ResolvedValue>;
      }

      if (method === 'perpsCalculateLiquidationPrice') {
        return immediate('40000') as Promise<never>;
      }

      return immediate(undefined) as Promise<never>;
    });
  });

  describe('TP/SL fee resolution', () => {
    beforeEach(() => {
      mockMarketInfo = BTC_MARKET_INFO;
    });

    for (const [label, type, size, amount] of [
      ['new market', 'market', undefined, '100000'],
      ['attached limit', 'limit', undefined, '90000'],
      ['market adding to a long', 'market', '1', '90000'],
      ['market flipping a short', 'market', '-1', '50000'],
      // $90,000 at $45,000 is 2 BTC: it reduces the 3 BTC short, not a flip.
      ['market reducing a larger short', 'market', '-3', '90000'],
    ] as const) {
      it(`matches the ${label} TP/SL fee-resolution notional`, () => {
        renderWithProvider(
          <OrderEntry
            {...defaultProps}
            currentPrice={45000}
            orderType={type}
            existingPosition={
              size ? { size, leverage: 3, entryPrice: '45000' } : undefined
            }
            initialDraft={{
              type,
              direction: 'long',
              amount: '90000',
              leverage: 3,
              limitPrice: '45000',
              takeProfitPrice: '50000',
              stopLossPrice: '40000',
            }}
          />,
          mockStore,
        );
        expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
          symbol: 'BTC',
          orderType: 'market',
          amount,
        });
      });
    }
  });

  it('resolves the new-position TP/SL fee from the size placement rounds to', () => {
    mockMarketInfo = BTC_MARKET_INFO;
    renderWithProvider(
      <OrderEntry
        {...defaultProps}
        currentPrice={60000}
        orderType="market"
        initialDraft={{
          type: 'market',
          direction: 'long',
          amount: '100',
          leverage: 10,
          limitPrice: '',
          takeProfitPrice: '50000',
          stopLossPrice: '40000',
        }}
      />,
      mockStore,
    );
    // $100 at $60,000 is 0.0016667 BTC, placed as 0.00167 on the 5-decimal
    // grid; the fee notional uses 0.00167 * $50,000, not $83.33.
    expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '83.5',
    });
  });

  it('uses the page precision for the TP/SL fee once its lookup recovers', () => {
    // The form's own market lookup failed and stays empty; the page retried
    // and now passes the recovered precision down.
    mockMarketInfo = undefined;
    const props = {
      ...defaultProps,
      currentPrice: 60000,
      orderType: 'market' as const,
      initialDraft: {
        type: 'market' as const,
        direction: 'long' as const,
        amount: '100',
        leverage: 10,
        limitPrice: '',
        takeProfitPrice: '50000',
        stopLossPrice: '40000',
      },
    };
    const { rerender } = renderWithProvider(
      <OrderEntry {...props} sizeDecimals={undefined} />,
      mockStore,
    );
    expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '100',
    });

    rerender(<OrderEntry {...props} sizeDecimals={5} />);

    expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'BTC',
      orderType: 'market',
      amount: '83.5',
    });
  });

  it('sizes the margin from the page precision when its own lookup failed', () => {
    // $1 at $60,000 is 0.0000167 BTC, placed as 0.00002 on the 5-decimal grid.
    mockMarketInfo = undefined;
    const props = {
      ...defaultProps,
      currentPrice: 60000,
      orderType: 'market' as const,
      initialDraft: {
        type: 'market' as const,
        direction: 'long' as const,
        amount: '1',
        leverage: 1,
        limitPrice: '',
      },
    };
    const { rerender } = renderWithProvider(
      <OrderEntry {...props} sizeDecimals={undefined} />,
      mockStore,
    );
    expect(
      screen.getByTestId('perps-order-summary-margin-required'),
    ).not.toHaveTextContent('$1.2');

    rerender(<OrderEntry {...props} sizeDecimals={5} />);

    expect(
      screen.getByTestId('perps-order-summary-margin-required'),
    ).toHaveTextContent('$1.20');
  });

  it.each([NaN, Infinity])(
    'keeps order entry mounted until price %s becomes available',
    (currentPrice) => {
      mockMarketInfo = BTC_MARKET_INFO;
      const props = {
        ...defaultProps,
        initialDraft: {
          type: 'market' as const,
          direction: 'long' as const,
          amount: '90000',
          takeProfitPrice: '50000',
          stopLossPrice: '40000',
        },
      };
      const { rerender } = renderWithProvider(
        <OrderEntry {...props} currentPrice={currentPrice} />,
        mockStore,
      );

      expect(screen.getByTestId('order-entry')).toBeInTheDocument();
      expect(
        screen.getByTestId('auto-close-estimated-tp-pnl-row'),
      ).not.toHaveTextContent(messages.perpsEstimatedPnlAtTakeProfit.message);

      rerender(<OrderEntry {...props} currentPrice={45000} />);

      expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
        symbol: 'BTC',
        orderType: 'market',
        amount: '100000',
      });
      expect(
        screen.getByTestId('auto-close-estimated-tp-pnl-row'),
      ).toHaveTextContent(messages.perpsEstimatedPnlAtTakeProfit.message);
    },
  );

  describe('rendering', () => {
    it('renders the component with all sections', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      expect(screen.getByTestId('order-entry')).toBeInTheDocument();
      expect(screen.getByText(messages.perpsSize.message)).toBeInTheDocument();
      expect(screen.getByTestId('amount-input-field')).toBeInTheDocument();
      expect(screen.getByTestId('leverage-slider')).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsMargin.message),
      ).toBeInTheDocument();
      expect(screen.getByText(messages.perpsFees.message)).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsLiquidationPrice.message),
      ).toBeInTheDocument();
      expect(screen.getByTestId('auto-close-toggle')).toBeInTheDocument();
      expect(
        screen.getByTestId('order-entry-submit-button'),
      ).toBeInTheDocument();
    });

    it('displays available balance', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      expect(screen.getByText(/10,000\.00.*USDC/u)).toBeInTheDocument();
    });

    it('displays correct submit button text for long direction', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      expect(screen.getByTestId('order-entry-submit-button')).toHaveTextContent(
        'Open long BTC',
      );
    });

    it('respects initialDirection prop for short', () => {
      renderWithProvider(
        <OrderEntry {...defaultProps} initialDirection="short" />,
        mockStore,
      );

      expect(screen.getByTestId('order-entry-submit-button')).toHaveTextContent(
        'Open short BTC',
      );
    });

    it('strips the dex prefix from HIP-3 symbols in the submit button label', () => {
      renderWithProvider(
        <OrderEntry {...defaultProps} asset="xyz:BRENTOIL" />,
        mockStore,
      );

      expect(screen.getByTestId('order-entry-submit-button')).toHaveTextContent(
        'Open long BRENTOIL',
      );
      expect(
        screen.getByTestId('order-entry-submit-button'),
      ).not.toHaveTextContent('xyz:BRENTOIL');
    });
  });

  describe('amount input', () => {
    it('allows entering amount', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      const container = screen.getByTestId('amount-input-field');
      const input = container.querySelector('input');
      expect(input).not.toBeNull();
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      expect(input).toHaveValue('1000');
    });

    it('normalizes amount on blur', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      const container = screen.getByTestId('amount-input-field');
      const input = container.querySelector('input');
      expect(input).not.toBeNull();
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });
      fireEvent.blur(input as HTMLInputElement);

      expect(input).toHaveValue('1000.00');
    });

    it('shows token conversion when the denomination is toggled to the asset', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      const container = screen.getByTestId('amount-input-field');
      const input = container.querySelector('input');
      expect(input).not.toBeNull();
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '45250' },
      });

      // Toggle the single field into asset denomination to view the equivalent.
      fireEvent.click(screen.getByTestId('toggle-denomination'));

      // Amount is treated as position size (TAT-2684 fix), so token = size / price = $45250 / $45250 = 1 BTC
      expect(input).toHaveValue('1');
    });
  });

  describe('leverage slider', () => {
    it('defaults to 3x leverage', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      const container = screen.getByTestId('leverage-input');
      const input = container.querySelector('input');
      expect(input).toHaveValue('3');
    });
  });

  describe('order summary', () => {
    it('shows dash when no amount entered', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      const container = screen.getByTestId('amount-input-field');
      const input = container.querySelector('input');
      expect(input).not.toBeNull();
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '' },
      });

      const dashElements = screen.getAllByText('-');
      expect(dashElements.length).toBeGreaterThanOrEqual(3);
    });

    it('calculates values when amount is entered', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      const container = screen.getByTestId('amount-input-field');
      const input = container.querySelector('input');
      expect(input).not.toBeNull();
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      // Margin = notional / leverage = $1,000 / 3 = $333.33 (fees are a separate line item)
      expect(screen.getByText('$333.33')).toBeInTheDocument();
      // Fees = HyperLiquid taker (0.045%) + MetaMask builder (0.1%) = 0.145% of $1,000 = $1.45
      expect(screen.getByText('$1.45')).toBeInTheDocument();
    });
  });

  describe('auto close section', () => {
    it('is collapsed by default', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      expect(screen.queryByTestId('tp-price-input')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sl-price-input')).not.toBeInTheDocument();
    });

    it('renders the toggle button', () => {
      renderWithProvider(<OrderEntry {...defaultProps} />, mockStore);

      expect(screen.getByTestId('auto-close-toggle')).toBeInTheDocument();
    });
  });

  describe('form submission', () => {
    it('calls onSubmit with form state when submit button is clicked', () => {
      const onSubmit = jest.fn();
      renderWithProvider(
        <OrderEntry {...defaultProps} onSubmit={onSubmit} />,
        mockStore,
      );

      const submitButton = screen.getByTestId('order-entry-submit-button');
      fireEvent.click(submitButton);

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          asset: 'BTC',
          direction: 'long',
          type: 'market',
        }),
      );
    });
  });

  describe('modify mode', () => {
    const existingPosition = {
      size: '2.5',
      leverage: 3,
      entryPrice: '2850.00',
      takeProfitPrice: '3200.00',
      stopLossPrice: '2600.00',
    };

    it('displays modify button text', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="modify"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.getByTestId('order-entry-submit-button')).toHaveTextContent(
        'Modify Position',
      );
    });

    it('pre-populates leverage from existing position', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="modify"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      const container = screen.getByTestId('leverage-input');
      const input = container.querySelector('input');
      expect(input).toHaveValue('3');
    });

    it('shows amount input in modify mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="modify"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.getByTestId('amount-input-field')).toBeInTheDocument();
    });

    it('shows current position size in modify mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="modify"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(
        screen.getByTestId('perps-current-position-size-value'),
      ).toHaveTextContent('2.5 BTC');
    });

    it('shows leverage slider in modify mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="modify"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.getByTestId('leverage-slider')).toBeInTheDocument();
    });

    it('does not show auto-close section when TP/SL exists in modify mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="modify"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      // Auto-close is hidden in modify mode — existing TP/SL carries over untouched
      expect(screen.queryByTestId('auto-close-toggle')).not.toBeInTheDocument();
      expect(screen.queryByTestId('tp-price-input')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sl-price-input')).not.toBeInTheDocument();
    });
  });

  describe('close mode', () => {
    const existingPosition = {
      size: '2.5',
      leverage: 3,
      entryPrice: '2850.00',
    };

    it('displays close button text for long position', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          initialDirection="long"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.getByTestId('order-entry-submit-button')).toHaveTextContent(
        'Close long',
      );
    });

    it('displays close button text for short position', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          initialDirection="short"
          existingPosition={{ ...existingPosition, size: '-2.5' }}
        />,
        mockStore,
      );

      expect(screen.getByTestId('order-entry-submit-button')).toHaveTextContent(
        'Close short',
      );
    });

    it('reports the input method the trader used to size the close', async () => {
      const user = userEvent.setup();
      const onInputMethodChange = jest.fn();
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={existingPosition}
          onInputMethodChange={onInputMethodChange}
        />,
        mockStore,
      );

      await act(async () => {
        await user.click(screen.getByTestId('close-amount-mode-percent'));
      });
      const percentInput = screen
        .getByTestId('close-amount-percent')
        .querySelector('input') as HTMLInputElement;
      await act(async () => {
        await user.clear(percentInput);
        await user.type(percentInput, '50');
      });

      // Without the forward in the close branch this route reports nothing and
      // every close from it is attributed to 'default'.
      expect(onInputMethodChange).toHaveBeenCalledWith('percentage');
    });

    it('shows CloseAmountSection in close mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(
        screen.getByText(messages.perpsAvailableToClose.message),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).toBeInTheDocument();
    });

    it('hides amount input in close mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(
        screen.queryByTestId('amount-input-field'),
      ).not.toBeInTheDocument();
    });

    it('hides leverage slider in close mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.queryByTestId('leverage-slider')).not.toBeInTheDocument();
    });

    it('hides auto-close section in close mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.queryByTestId('auto-close-toggle')).not.toBeInTheDocument();
    });

    it('hides auto-close section in modify mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="modify"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.queryByTestId('auto-close-toggle')).not.toBeInTheDocument();
    });

    it('defaults to 100% close', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      // Close amount chip reflects default 100% close
      const percentElements = screen.getAllByText(/100.*%/u);
      expect(percentElements.length).toBeGreaterThanOrEqual(1);
    });

    it('does not render close percentage preset buttons', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(
        screen.queryByTestId('close-percent-preset-25'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('close-percent-preset-50'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('close-percent-preset-75'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('close-percent-preset-100'),
      ).not.toBeInTheDocument();
    });
  });

  describe('limit order mode', () => {
    it('uses the shared order type toggle to select Limit', () => {
      const onOrderTypeChange = jest.fn();
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          orderType="market"
          onOrderTypeChange={onOrderTypeChange}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('order-type-limit'));

      expect(onOrderTypeChange).toHaveBeenCalledWith('limit');
      expect(screen.getByTestId('limit-price-input')).toBeInTheDocument();
    });

    it('hides the order type toggle in close mode', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          existingPosition={{
            size: '2.5',
            leverage: 3,
            entryPrice: '2850.00',
          }}
        />,
        mockStore,
      );

      expect(screen.queryByTestId('order-type-toggle')).not.toBeInTheDocument();
    });

    it('shows limit price input when orderType is limit', () => {
      renderWithProvider(
        <OrderEntry {...defaultProps} orderType="limit" />,
        mockStore,
      );

      expect(screen.getByTestId('limit-price-input')).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsLimitPrice.message),
      ).toBeInTheDocument();
    });

    it('hides limit price input when orderType is market', () => {
      renderWithProvider(
        <OrderEntry {...defaultProps} orderType="market" />,
        mockStore,
      );

      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();
    });

    it('passes the USD placeholder override to market order amount input', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          orderType="market"
          usdPlaceholder="min $10"
        />,
        mockStore,
      );

      const container = screen.getByTestId('amount-input-field');
      const input = container.querySelector('input');
      expect(input).toHaveAttribute('placeholder', 'min $10');
    });

    it('keeps the default USD placeholder for limit orders when no override is provided', () => {
      renderWithProvider(
        <OrderEntry {...defaultProps} orderType="limit" />,
        mockStore,
      );

      const container = screen.getByTestId('amount-input-field');
      const input = container.querySelector('input');
      expect(input).toHaveAttribute('placeholder', '0.00');
    });

    it('hides limit price input in close mode even when orderType is limit', () => {
      const existingPosition = {
        size: '2.5',
        leverage: 3,
        entryPrice: '2850.00',
      };
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          mode="close"
          orderType="limit"
          existingPosition={existingPosition}
        />,
        mockStore,
      );

      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();
    });

    it('shows Mid button for long limit orders', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          orderType="limit"
          initialDirection="long"
        />,
        mockStore,
      );

      expect(screen.getByText(messages.perpsMid.message)).toBeInTheDocument();
      expect(screen.getByTestId('limit-price-mid-button')).toBeInTheDocument();
    });

    it('shows Mid button for short limit orders', () => {
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          orderType="limit"
          initialDirection="short"
        />,
        mockStore,
      );

      expect(screen.getByText(messages.perpsMid.message)).toBeInTheDocument();
      expect(screen.getByTestId('limit-price-mid-button')).toBeInTheDocument();
    });

    it('submits form with limit type when orderType is limit', () => {
      const onSubmit = jest.fn();
      renderWithProvider(
        <OrderEntry {...defaultProps} orderType="limit" onSubmit={onSubmit} />,
        mockStore,
      );

      const submitButton = screen.getByTestId('order-entry-submit-button');
      fireEvent.click(submitButton);

      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'limit',
        }),
      );
    });
  });

  describe('100% / Max venue-aware sizing (perps-controller 31.0.0)', () => {
    it('sets 100% market Long amount from getMaxAllowedAmount with buy-price cap instead of balance × leverage', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          currentPrice={100}
          sizeDecimals={2}
          initialDirection="long"
          initialLeverage={10}
          availableBalance={1000}
          maxSlippageBps={500}
          onSubmit={onSubmit}
        />,
        mockStore,
      );

      const percentInput = screen
        .getByTestId('balance-percent-input')
        .querySelector('input') as HTMLInputElement;
      await act(async () => {
        await user.clear(percentInput);
        await user.type(percentInput, '100');
        await user.click(screen.getByTestId('order-entry-submit-button'));
      });

      expect(onSubmit).toHaveBeenCalledTimes(1);
      const submittedAmount = Number.parseFloat(
        onSubmit.mock.calls[0][0].amount,
      );
      // 1000 * 10 = 10000 naive; 5% buy slippage cap reduces max below 9500.
      expect(submittedAmount).toBeGreaterThan(0);
      expect(submittedAmount).toBeLessThan(9500);
    });

    it('caps 100% amount using binding marginTiers instead of balance × leverage', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          currentPrice={100}
          sizeDecimals={2}
          initialDirection="short"
          initialLeverage={10}
          availableBalance={2000}
          marginTiers={[
            { lowerBound: 0, maxLeverage: 10 },
            { lowerBound: 5000, maxLeverage: 5 },
          ]}
          onSubmit={onSubmit}
        />,
        mockStore,
      );

      const percentInput = screen
        .getByTestId('balance-percent-input')
        .querySelector('input') as HTMLInputElement;
      await act(async () => {
        await user.clear(percentInput);
        await user.type(percentInput, '100');
        await user.click(screen.getByTestId('order-entry-submit-button'));
      });

      expect(onSubmit).toHaveBeenCalledTimes(1);
      const submittedAmount = Number.parseFloat(
        onSubmit.mock.calls[0][0].amount,
      );
      // 2000 * 10 = 20000 naive; tier cap (5x above $5k) pulls max below $12k.
      expect(submittedAmount).toBeGreaterThan(0);
      expect(submittedAmount).toBeLessThan(12000);
    });

    it('disables percent controls and displays fallback when availableBalance is undefined', () => {
      renderWithProvider(
        <OrderEntry {...defaultProps} availableBalance={undefined} />,
        mockStore,
      );

      const availableRow = screen.getByTestId(
        'amount-input-available-to-trade-row',
      );
      expect(availableRow).toHaveTextContent('--');

      const percentInput = screen
        .getByTestId('balance-percent-input')
        .querySelector('input') as HTMLInputElement;
      expect(percentInput).toBeDisabled();
    });

    it('falls back to availableBalance * leverage on 100% when price is not yet loaded instead of writing 0.00', async () => {
      const user = userEvent.setup();
      renderWithProvider(
        <OrderEntry
          {...defaultProps}
          currentPrice={0}
          initialLeverage={5}
          availableBalance={1000}
        />,
        mockStore,
      );

      const percentInput = screen
        .getByTestId('balance-percent-input')
        .querySelector('input') as HTMLInputElement;
      const amountInput = screen
        .getByTestId('amount-input-field')
        .querySelector('input') as HTMLInputElement;

      await act(async () => {
        await user.clear(percentInput);
        await user.type(percentInput, '100');
      });

      expect(amountInput).toHaveValue('5000.00');
    });
  });
});
