import React from 'react';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import configureStore from '../../../../store/store';
import mockState from '../../../../../test/data/mock-state.json';
import type { Order } from '../types';
import { enLocale as messages } from '../../../../../test/lib/i18n-helpers';
import { OrderCard } from './order-card';

const mockStore = configureStore({
  metamask: {
    ...mockState.metamask,
  },
});

// Store with the perpsShowFullAssetNames flag enabled so full asset names render.
const mockStoreWithFullNames = configureStore({
  metamask: {
    ...mockState.metamask,
    remoteFeatureFlags: {
      ...mockState.metamask.remoteFeatureFlags,
      perpsShowFullAssetNames: { enabled: true, minimumVersion: '0.0.0' },
    },
  },
});

const createMockOrder = (overrides: Partial<Order> = {}): Order => ({
  orderId: 'test-order-001',
  symbol: 'ETH',
  side: 'buy',
  orderType: 'limit',
  size: '1.0',
  originalSize: '1.0',
  price: '3000.00',
  filledSize: '0',
  remainingSize: '1.0',
  status: 'open',
  timestamp: Date.now(),
  ...overrides,
});

describe('OrderCard', () => {
  it('renders the order card with correct data-testid', () => {
    const order = createMockOrder({ orderId: 'order-123' });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    expect(screen.getByTestId('order-card-order-123')).toBeInTheDocument();
  });

  it('displays the correct symbol name', () => {
    const order = createMockOrder({ symbol: 'BTC' });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    expect(screen.getByText('BTC')).toBeInTheDocument();
  });

  it('displays HIP-3 symbol without prefix', () => {
    const order = createMockOrder({ symbol: 'xyz:TSLA' });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    expect(screen.getByText('TSLA')).toBeInTheDocument();
  });

  it('displays the full asset name as the title while keeping the ticker next to the size when the flag is enabled', () => {
    const order = createMockOrder({ symbol: 'BTC', size: '2.5' });
    renderWithProvider(
      <OrderCard order={order} assetName="Bitcoin" />,
      mockStoreWithFullNames,
    );

    // Title shows the full name
    expect(
      screen.getByText(messages.networkNameBitcoin.message),
    ).toBeInTheDocument();
    // Size line keeps the ticker as its unit
    expect(screen.getByText('2.5 BTC')).toBeInTheDocument();
  });

  it('shows only the ticker as the title when the full asset names flag is disabled', () => {
    const order = createMockOrder({ symbol: 'BTC', size: '2.5' });
    renderWithProvider(
      <OrderCard order={order} assetName="Bitcoin" />,
      mockStore,
    );

    // Full name is not rendered when the flag is off
    expect(
      screen.queryByText(messages.networkNameBitcoin.message),
    ).not.toBeInTheDocument();
    // Ticker is used as the title instead
    expect(screen.getByText('BTC')).toBeInTheDocument();
    expect(screen.getByText('2.5 BTC')).toBeInTheDocument();
  });

  describe('order label (formatOrderLabel)', () => {
    it('displays "Limit long" for a plain buy limit order', () => {
      const order = createMockOrder({ side: 'buy', orderType: 'limit' });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(screen.getByText('Limit long')).toBeInTheDocument();
    });

    it('displays "Limit short" for a plain sell limit order', () => {
      const order = createMockOrder({ side: 'sell', orderType: 'limit' });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(screen.getByText('Limit short')).toBeInTheDocument();
    });

    it('displays "Market long" for a plain buy market order', () => {
      const order = createMockOrder({
        side: 'buy',
        orderType: 'market',
        price: '0',
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(screen.getByText('Market long')).toBeInTheDocument();
    });

    it('displays "Limit close long" for a reduce-only sell limit order', () => {
      const order = createMockOrder({
        side: 'sell',
        orderType: 'limit',
        reduceOnly: true,
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(screen.getByText('Limit close long')).toBeInTheDocument();
    });

    it('displays "Limit close short" for a reduce-only buy limit order', () => {
      const order = createMockOrder({
        side: 'buy',
        orderType: 'limit',
        reduceOnly: true,
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(screen.getByText('Limit close short')).toBeInTheDocument();
    });

    it('displays "Take profit limit close long" for a TP trigger (sell side)', () => {
      const order = createMockOrder({
        side: 'sell',
        orderType: 'limit',
        isTrigger: true,
        reduceOnly: true,
        detailedOrderType: 'Take Profit Limit',
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(
        screen.getByText('Take profit limit close long'),
      ).toBeInTheDocument();
    });

    it('shows market symbol only after size for TP/SL, not before the label', () => {
      const order = createMockOrder({
        side: 'sell',
        orderType: 'limit',
        symbol: 'ETH',
        size: '1.5',
        isTrigger: true,
        reduceOnly: true,
        detailedOrderType: 'Take Profit Limit',
        triggerPrice: '3200',
        price: '3200',
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(
        screen.getByText('Take profit limit close long'),
      ).toBeInTheDocument();
      expect(screen.getByText('1.5 ETH')).toBeInTheDocument();
      expect(screen.queryByText(/^ETH$/u)).not.toBeInTheDocument();
    });

    it('shows "Trigger price" subtitle for TP/SL orders', () => {
      const order = createMockOrder({
        side: 'sell',
        isTrigger: true,
        reduceOnly: true,
        detailedOrderType: 'Take Profit Limit',
        triggerPrice: '3200',
        price: '3200',
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(
        screen.getByText(messages.perpsTriggerPrice.message),
      ).toBeInTheDocument();
    });

    it('displays "Stop market close short" for a SL trigger (buy side)', () => {
      const order = createMockOrder({
        side: 'buy',
        orderType: 'market',
        isTrigger: true,
        reduceOnly: true,
        detailedOrderType: 'Stop Market',
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(screen.getByText('Stop market close short')).toBeInTheDocument();
    });
  });

  it('displays the order size with symbol', () => {
    const order = createMockOrder({ symbol: 'ETH', size: '2.5' });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    expect(screen.getByText('2.5 ETH')).toBeInTheDocument();
  });

  it('displays limit price with universal decimals for limit orders', () => {
    const order = createMockOrder({
      orderType: 'limit',
      size: '1.0',
      price: '3500.00',
    });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    // formatPerpsFiatUniversal: $1000-$10000 range, max 1 decimal, trailing zeros stripped
    expect(screen.getByText('$3,500')).toBeInTheDocument();
  });

  it('shows correct decimals for limit price based on universal ranges', () => {
    const order = createMockOrder({
      orderType: 'limit',
      size: '1.0',
      price: '3500.10',
    });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    // formatPerpsFiatUniversal: $1000-$10000 range allows max 1 decimal
    expect(screen.getByText('$3,500.1')).toBeInTheDocument();
  });

  it('shows zero decimals for BTC-range limit price (>$10,000)', () => {
    const order = createMockOrder({
      orderType: 'limit',
      size: '0.01',
      price: '95173.00',
    });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    // formatPerpsFiatUniversal: >$10,000 range, 0 decimals
    expect(screen.getByText('$95,173')).toBeInTheDocument();
  });

  it('displays TP/SL trigger price, not size × price notional', () => {
    const order = createMockOrder({
      orderType: 'limit',
      side: 'sell',
      isTrigger: true,
      reduceOnly: true,
      detailedOrderType: 'Take Profit Limit',
      triggerPrice: '3200.00',
      price: '3200.00',
      size: '2.0',
    });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    // formatPerpsFiatUniversal strips trailing zeros for whole-dollar prices
    expect(screen.getByText('$3,200')).toBeInTheDocument();
    expect(screen.queryByText('$6,400.00')).not.toBeInTheDocument();
  });

  it('renders sub-cent trigger prices (PUMP) with real decimals instead of "<$0.01"', () => {
    const order = createMockOrder({
      symbol: 'PUMP',
      orderType: 'limit',
      side: 'sell',
      isTrigger: true,
      detailedOrderType: 'Stop Market',
      triggerPrice: '0.001824',
      price: '0.001824',
      size: '6590',
    });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    expect(screen.getByText('$0.001824')).toBeInTheDocument();
    expect(screen.queryByText('<$0.01')).not.toBeInTheDocument();
  });

  it('displays Market label when order value is zero', () => {
    const order = createMockOrder({
      orderType: 'market',
      price: '0',
      size: '1.0',
    });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    expect(screen.getByText(messages.perpsMarket.message)).toBeInTheDocument();
  });

  it('renders the token logo', () => {
    const order = createMockOrder({ symbol: 'SOL' });
    renderWithProvider(<OrderCard order={order} />, mockStore);

    expect(screen.getByTestId('perps-token-logo-SOL')).toBeInTheDocument();
  });

  it('calls onClick when card is clicked', () => {
    const order = createMockOrder();
    const onClick = jest.fn();
    renderWithProvider(
      <OrderCard order={order} onClick={onClick} />,
      mockStore,
    );

    fireEvent.click(screen.getByTestId('order-card-test-order-001'));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledWith(order);
  });

  describe('privacy mode', () => {
    const privacyStore = configureStore({
      metamask: {
        ...mockState.metamask,
        preferences: {
          ...mockState.metamask.preferences,
          privacyMode: true,
        },
      },
    });

    it('masks the order size when privacy mode is enabled', () => {
      const order = createMockOrder({ symbol: 'ETH', size: '2.5' });
      renderWithProvider(<OrderCard order={order} />, privacyStore);

      expect(screen.queryByText('2.5 ETH')).not.toBeInTheDocument();
      expect(screen.getAllByText('••••••').length).toBeGreaterThan(0);
    });

    it('masks the order USD value when privacy mode is enabled', () => {
      const order = createMockOrder({
        orderType: 'limit',
        size: '1.0',
        price: '3500.00',
      });
      renderWithProvider(<OrderCard order={order} />, privacyStore);

      expect(screen.queryByText('$3,500')).not.toBeInTheDocument();
    });

    it('keeps the ticker visible on a TP/SL order while its size and trigger price are masked', () => {
      const order = createMockOrder({
        symbol: 'xyz:TSLA',
        side: 'sell',
        isTrigger: true,
        detailedOrderType: 'Take Profit Limit',
        size: '2.5',
        triggerPrice: '3500.00',
      });
      renderWithProvider(<OrderCard order={order} />, privacyStore);

      expect(screen.getByText('TSLA')).toBeInTheDocument();
      expect(screen.queryByText(/2\.5/u)).not.toBeInTheDocument();
      expect(screen.queryByText('$3,500')).not.toBeInTheDocument();
      expect(screen.getAllByText('••••••')).toHaveLength(2);
    });

    it('does not mask the "Market" label when the order has no price (privacy mode enabled)', () => {
      const order = createMockOrder({
        orderType: 'market',
        price: '0',
        size: '1.0',
      });
      renderWithProvider(<OrderCard order={order} />, privacyStore);

      expect(
        screen.getByText(messages.perpsMarket.message),
      ).toBeInTheDocument();
    });

    it('shows the order size and USD value when privacy mode is disabled', () => {
      const order = createMockOrder({
        symbol: 'ETH',
        size: '2.5',
        orderType: 'limit',
        price: '3500.00',
      });
      renderWithProvider(<OrderCard order={order} />, mockStore);

      expect(screen.getByText('2.5 ETH')).toBeInTheDocument();
      expect(screen.getByText('$3,500')).toBeInTheDocument();
    });
  });
});
