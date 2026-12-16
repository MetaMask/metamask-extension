import React from 'react';
import { act, screen } from '@testing-library/react';
import { Hex } from '@metamask/byte-utils';
import configureStore from '../../../../store/store';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import { enLocale as messages } from '../../../../../test/lib/i18n-helpers';
import { useHistoricalPrices } from '../../hooks/useHistoricalPrices';
import { getDynamicShortDate } from '../../util';
import {
  AdvancedChartSection,
  type AdvancedChartSectionProps,
} from './advanced-chart-section';
import { useAdvancedChartData } from './useAdvancedChartData';
import { useAdvancedChartPreferences } from './useAdvancedChartPreferences';
import { useChartAnalytics } from './useChartAnalytics';
import {
  CHART_TYPE_LINE,
  CHART_TYPE_CANDLE,
} from './advanced-chart-interval-bar';

jest.mock('../../hooks/useHistoricalPrices');
jest.mock('./useAdvancedChartData');
jest.mock('./useAdvancedChartPreferences');
jest.mock('./useChartAnalytics');

// The iframe loads a cross-origin chart engine that cannot run under jsdom, so
// stand in for it and expose the props the section is responsible for wiring.
jest.mock('./advanced-chart-iframe', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Jest ESM interop flag
  __esModule: true,
  default: ({
    assetId,
    selectedInterval,
    onError,
    onReady,
    onChartInteracted,
    onTradingViewClicked,
  }: {
    assetId: string;
    selectedInterval: string;
    onError: (error: string) => void;
    onReady: () => void;
    onChartInteracted: (type: 'zoom' | 'pan' | 'tooltip') => void;
    onTradingViewClicked: () => void;
  }) => (
    <div
      data-testid="chart-iframe"
      data-asset={assetId}
      data-interval={selectedInterval}
    >
      <button type="button" data-testid="simulate-ready" onClick={onReady} />
      <button
        type="button"
        data-testid="simulate-error"
        onClick={() => onError('boom')}
      />
      <button
        type="button"
        data-testid="simulate-gesture"
        onClick={() => onChartInteracted('zoom')}
      />
      <button
        type="button"
        data-testid="simulate-tradingview"
        onClick={() => onTradingViewClicked()}
      />
    </div>
  ),
}));

jest.mock('./asset-chart-body', () => ({
  AssetChartBody: ({
    prices,
    realtimePrice,
    onHoverPrice,
    lineColorVar,
  }: {
    prices: { x: number; y: number }[];
    realtimePrice?: number;
    onHoverPrice: (point: { price?: number; date?: number } | null) => void;
    lineColorVar?: string;
  }) => (
    <div
      data-testid="line-chart"
      data-points={prices.length}
      data-realtime={realtimePrice ?? ''}
      data-line-color={lineColorVar ?? ''}
    >
      <button
        type="button"
        data-testid="simulate-hover"
        onClick={() => onHoverPrice({ price: 42, date: 1_700_000_000_000 })}
      />
      <button
        type="button"
        data-testid="simulate-unhover"
        onClick={() => onHoverPrice(null)}
      />
    </div>
  ),
}));

const mockUseHistoricalPrices = jest.mocked(useHistoricalPrices);
const mockUseAdvancedChartData = jest.mocked(useAdvancedChartData);
const mockUseAdvancedChartPreferences = jest.mocked(
  useAdvancedChartPreferences,
);
const mockUseChartAnalytics = jest.mocked(useChartAnalytics);

const trackChartInteraction = jest.fn();
const trackChartEmptyDisplayed = jest.fn();

const setChartType = jest.fn();
const setCandleInterval = jest.fn();
const setLineTimeRange = jest.fn();

const PRICES = [
  { x: 1_699_000_000_000, y: 100 },
  { x: 1_700_000_000_000, y: 150 },
];

function setupPreferences(
  chartType: number = CHART_TYPE_LINE,
  overrides: { interval?: string } = {},
) {
  const interval = overrides.interval ?? '15m';
  mockUseAdvancedChartPreferences.mockReturnValue({
    chartType,
    interval,
    displayInterval: interval,
    lineTimeRange: '1D',
    indicators: new Set<string>(),
    setChartType,
    setCandleInterval,
    applyToggleCandle: jest.fn(),
    setLineTimeRange,
    toggleIndicator: jest.fn(),
    isLineChart: chartType === CHART_TYPE_LINE,
  } as unknown as ReturnType<typeof useAdvancedChartPreferences>);
}

/** One candle, so the default candle-mode state is "has data" (shows chart). */
const MOCK_OHLCV_BAR = {
  time: 1_700_000_000,
  open: 1,
  high: 2,
  low: 0.5,
  close: 1.5,
  volume: 100,
};

function setupData(
  overrides: Partial<ReturnType<typeof useAdvancedChartData>> = {},
) {
  mockUseAdvancedChartData.mockReturnValue({
    ohlcvData: [MOCK_OHLCV_BAR],
    realtimeBar: undefined,
    realtimePrice: undefined,
    realtimeTimestamp: undefined,
    price: undefined,
    isLoading: false,
    error: null,
    resolvedCurrency: 'eur',
    fetchOlderBars: jest.fn().mockResolvedValue({ bars: [], noData: true }),
    resetPagination: jest.fn(),
    ...overrides,
  });
}

function setupHistorical(
  overrides: Partial<ReturnType<typeof useHistoricalPrices>> = {},
) {
  mockUseHistoricalPrices.mockReturnValue({
    data: { prices: PRICES, metadata: {} },
    loading: false,
    isFetching: false,
    isPlaceholderData: false,
    ...overrides,
  } as unknown as ReturnType<typeof useHistoricalPrices>);
}

const DEFAULT_PROPS = {
  chainId: '0x1' as Hex,
  address: '0x0000000000000000000000000000000000000000',
  caipAssetId: 'eip155:1/slip44:60',
  currency: 'EUR',
  currentPrice: 200,
};

/** Whether a stacked chart slot is the one currently on screen. */
function isSlotVisible(testId: string): boolean {
  return screen.getByTestId(testId).style.visibility !== 'hidden';
}

/** Visibility of the indicator bar's reserved slot in candle mode. */
function indicatorSlotVisibility(): string {
  return screen.getByTestId('advanced-chart-indicator-slot').style.visibility;
}

function render(
  props: Partial<typeof DEFAULT_PROPS> &
    Pick<Partial<AdvancedChartSectionProps>, 'percentChange1d'> = {},
  { themingEnabled = false }: { themingEnabled?: boolean } = {},
) {
  const store = configureStore({
    metamask: {
      currentLocale: 'en',
      remoteFeatureFlags: {
        tokenDetailsAdvancedChartsTheming: themingEnabled,
      },
    },
  });
  return renderWithProvider(
    <AdvancedChartSection {...DEFAULT_PROPS} {...props} />,
    store,
  );
}

/** The CSS variable the line chart was told to draw itself in. */
function lineColor(): string | null {
  return screen.getByTestId('line-chart').getAttribute('data-line-color');
}

describe('AdvancedChartSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupPreferences();
    setupData();
    setupHistorical();
    mockUseChartAnalytics.mockReturnValue({
      trackChartInteraction,
      trackChartEmptyDisplayed,
    });
  });

  describe('line mode', () => {
    it('renders the legacy chart on historical prices, not the candle iframe', () => {
      render();

      expect(screen.getByTestId('line-chart')).toHaveAttribute(
        'data-points',
        '2',
      );
      expect(screen.queryByTestId('chart-iframe')).not.toBeInTheDocument();
    });

    it('fetches historical prices for the selected range and skips the candle history', () => {
      render();

      expect(mockUseHistoricalPrices).toHaveBeenCalledWith(
        expect.objectContaining({ timeRange: 'P1D' }),
      );
      expect(mockUseAdvancedChartData).toHaveBeenCalledWith(
        expect.objectContaining({ needsHistory: false }),
      );
    });

    it('offers the line time ranges rather than the candle intervals', () => {
      render();

      expect(screen.getByText('1H')).toBeInTheDocument();
      expect(screen.getByText('1Y')).toBeInTheDocument();
      expect(screen.queryByText('4h')).not.toBeInTheDocument();
    });

    it('feeds the live price into the legacy chart', () => {
      setupData({ realtimePrice: 175, realtimeTimestamp: 1_700_000_100_000 });
      render();

      expect(screen.getByTestId('line-chart')).toHaveAttribute(
        'data-realtime',
        '175',
      );
    });

    it('hides the indicator bar, since studies are candlestick-only', () => {
      render();

      expect(
        screen.queryByTestId('advanced-chart-indicator-slot'),
      ).not.toBeInTheDocument();
    });
  });

  describe('line mode header', () => {
    it('anchors the change to the first price of the displayed range', () => {
      // Opened at 100, live at 150: the header must agree with the plotted line
      // rather than with the shared 1d change.
      setupData({ realtimePrice: 150 });
      render({ percentChange1d: -4.5 });

      expect(screen.getByText('+50.00%')).toBeInTheDocument();
      expect(screen.queryByText('-4.50%')).not.toBeInTheDocument();
    });

    it('prefers the live price over the wallet-wide current price', () => {
      setupData({ realtimePrice: 150 });
      render();

      expect(screen.queryByText('+100.00%')).not.toBeInTheDocument();
    });

    it('shows the hovered point while hovering and the live price after', () => {
      setupData({ realtimePrice: 150 });
      render({ percentChange1d: 1.8 });

      act(() => {
        screen.getByTestId('simulate-hover').click();
      });
      // Hovered at 42 against an opening price of 100.
      expect(screen.getByText('-58.00%')).toBeInTheDocument();

      act(() => {
        screen.getByTestId('simulate-unhover').click();
      });
      expect(screen.getByText('+50.00%')).toBeInTheDocument();
      expect(screen.queryByText('+1.80%')).not.toBeInTheDocument();
    });

    it('does not anchor to placeholder data from the previous range', () => {
      setupHistorical({ isPlaceholderData: true });
      setupData({ realtimePrice: 150 });
      render();

      expect(screen.queryByText('+50.00%')).not.toBeInTheDocument();
    });

    it('keeps the price undimmed while the range refetches', () => {
      setupHistorical({ isPlaceholderData: true });
      setupData({ realtimePrice: 150 });
      render();

      expect(
        screen.getByTestId('asset-hovered-price').parentElement,
      ).toHaveStyle({ opacity: '1' });
    });

    it('keeps the range change while hovering with a live quote', () => {
      setupData({ realtimePrice: 150 });
      render({ percentChange1d: -4.5 });

      act(() => {
        screen.getByTestId('simulate-hover').click();
      });

      // Hovered at 42 against an opening price of 100.
      expect(screen.getByText('-58.00%')).toBeInTheDocument();
    });
  });

  describe('line mode header timestamp', () => {
    const NOW = Date.parse('2026-12-03T13:07:00.000Z');
    const CANDLE_OPEN_TIME = Date.parse('2026-12-03T00:00:00.000Z');
    const HOVERED_TIME = 1_700_000_000_000;

    beforeEach(() => {
      jest.useFakeTimers({ now: NOW });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows the current time at rest instead of the realtime candle open time', () => {
      setupData({
        realtimePrice: 150,
        realtimeTimestamp: CANDLE_OPEN_TIME,
      });
      render();

      expect(screen.getByText(getDynamicShortDate(NOW))).toBeInTheDocument();
      expect(
        screen.queryByText(getDynamicShortDate(CANDLE_OPEN_TIME)),
      ).not.toBeInTheDocument();
    });

    it('shows the current time at rest before any realtime bar arrives', () => {
      setupData({ realtimePrice: undefined, realtimeTimestamp: undefined });
      render();

      expect(screen.getByText(getDynamicShortDate(NOW))).toBeInTheDocument();
    });

    it('shows the hovered point time while hovering and the current time after', () => {
      setupData({
        realtimePrice: 150,
        realtimeTimestamp: CANDLE_OPEN_TIME,
      });
      render();

      act(() => {
        screen.getByTestId('simulate-hover').click();
      });
      expect(
        screen.getByText(getDynamicShortDate(HOVERED_TIME)),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(getDynamicShortDate(NOW)),
      ).not.toBeInTheDocument();

      act(() => {
        screen.getByTestId('simulate-unhover').click();
      });
      expect(screen.getByText(getDynamicShortDate(NOW))).toBeInTheDocument();
      expect(
        screen.queryByText(getDynamicShortDate(HOVERED_TIME)),
      ).not.toBeInTheDocument();
    });
  });

  describe('line color', () => {
    it('always draws the line green when the theming flag is off', () => {
      // Range is down (live 50 against an opening price of 100) but the flag is
      // off, so the colour must not change.
      setupData({ realtimePrice: 50 });
      render();

      expect(lineColor()).toBe('--color-success-default');
    });

    it('draws the line green for an up range when the flag is on', () => {
      setupData({ realtimePrice: 150 });
      render({}, { themingEnabled: true });

      expect(lineColor()).toBe('--color-success-default');
    });

    it('draws the line red for a down range when the flag is on', () => {
      setupData({ realtimePrice: 50 });
      render({}, { themingEnabled: true });

      expect(lineColor()).toBe('--color-error-default');
    });

    it('falls back to green when the direction is unknown', () => {
      // Placeholder data has no trustworthy opening price to compare against.
      setupHistorical({ isPlaceholderData: true });
      setupData({ realtimePrice: 50 });
      render({}, { themingEnabled: true });

      expect(lineColor()).toBe('--color-success-default');
    });

    it('colors by the range direction, not the hovered point', () => {
      // Hovering a point below the opening price must not flip an up range red.
      setupData({ realtimePrice: 150 });
      render({}, { themingEnabled: true });

      act(() => {
        screen.getByTestId('simulate-hover').click();
      });

      expect(lineColor()).toBe('--color-success-default');
    });
  });

  describe('analytics', () => {
    const click = (element: Element) =>
      act(() => (element as HTMLElement).click());

    it('reports a chart type change with the newly selected type', () => {
      render();

      click(
        screen.getByRole('button', {
          name: messages.chartTypeCandlestick.message,
        }),
      );

      expect(trackChartInteraction).toHaveBeenCalledWith({
        interactionType: 'chart_type_changed',
        chartType: CHART_TYPE_CANDLE,
      });
    });

    it('reports a line timeframe change', () => {
      render();

      click(screen.getByText('1W'));

      expect(trackChartInteraction).toHaveBeenCalledWith({
        interactionType: 'timeframe_changed',
        chartTimeframe: '1W',
      });
    });

    it('reports a candle granularity change, lowercased', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      render();

      click(screen.getByText('4h'));

      expect(trackChartInteraction).toHaveBeenCalledWith({
        interactionType: 'granularity_changed',
        chartGranularity: '4h',
      });
    });

    it('reports an indicator toggle with the post-toggle set', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      render();

      click(screen.getByText('RSI'));

      expect(trackChartInteraction).toHaveBeenCalledWith({
        interactionType: 'indicator_toggled',
        indicatorType: 'RSI',
        indicatorAction: 'on',
        indicatorsActive: ['RSI'],
      });
    });

    it('reports the moving-average selector opening', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      render();

      // The moving-average dropdown trigger is the only button that opens a menu.
      click(screen.getByTestId('advanced-chart-ma-trigger'));

      expect(trackChartInteraction).toHaveBeenCalledWith({
        interactionType: 'indicator_selector_opened',
        selectorType: 'moving_averages',
      });
    });

    it('reports gesture interactions forwarded by the iframe', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      render();

      click(screen.getByTestId('simulate-gesture'));

      expect(trackChartInteraction).toHaveBeenCalledWith({
        interactionType: 'zoom',
      });
    });

    it('reports a TradingView attribution click', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      render();

      click(screen.getByTestId('simulate-tradingview'));

      expect(trackChartInteraction).toHaveBeenCalledWith({
        interactionType: 'tradingview_clicked',
      });
    });

    it('reports an empty chart once candle data loads with no bars', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      setupData({ ohlcvData: [] });
      render();

      expect(trackChartEmptyDisplayed).toHaveBeenCalledTimes(1);
    });

    it('does not report empty while the candle data is still loading', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      setupData({ ohlcvData: [], isLoading: true });
      render();

      expect(trackChartEmptyDisplayed).not.toHaveBeenCalled();
    });

    it('does not report empty when the candle chart errored', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      setupData({ ohlcvData: [], error: 'boom' });
      render();

      expect(trackChartEmptyDisplayed).not.toHaveBeenCalled();
    });

    it('does not report empty in line mode, where candles are not shown', () => {
      setupData({ ohlcvData: [] });
      render();

      expect(trackChartEmptyDisplayed).not.toHaveBeenCalled();
    });
  });

  describe('candle mode', () => {
    beforeEach(() => {
      setupPreferences(CHART_TYPE_CANDLE);
    });

    it('shows the iframe and hides the legacy chart', () => {
      render();

      expect(screen.getByTestId('chart-iframe')).toBeInTheDocument();
      expect(isSlotVisible('advanced-chart-frame')).toBe(true);
      expect(isSlotVisible('legacy-chart-slot')).toBe(false);
    });

    it('fetches the candle history and keeps the hidden line chart on P1D', () => {
      render();

      expect(mockUseAdvancedChartData).toHaveBeenCalledWith(
        expect.objectContaining({ needsHistory: true }),
      );
      // The hidden line body stays on P1D so toggling back is immediate. The
      // header percent does not come from that series.
      expect(mockUseHistoricalPrices).toHaveBeenCalledWith(
        expect.objectContaining({ timeRange: 'P1D' }),
      );
    });

    it('offers the candle intervals', () => {
      render();

      expect(screen.getByText('4h')).toBeInTheDocument();
      expect(screen.queryByText('1Y')).not.toBeInTheDocument();
    });

    it('labels the header with the currency the data actually came back in', () => {
      // The price API does not quote every fiat, so a request in one currency
      // can legitimately come back in another.
      setupData({ price: 1234, resolvedCurrency: 'usd' });
      render({ currency: 'XYZ' });

      expect(screen.getByText(/\$1,234/u)).toBeInTheDocument();
    });

    it('keeps the OHLCV price and shows the shared 1d change at rest', () => {
      setupData({ price: 1234, resolvedCurrency: 'usd' });
      render({ percentChange1d: -2 });

      expect(screen.getByText(/\$1,234/u)).toBeInTheDocument();
      expect(screen.queryByText(/\$1,500/u)).not.toBeInTheDocument();
      expect(screen.getByText('-2.00%')).toBeInTheDocument();
      expect(screen.queryByText('+100.00%')).not.toBeInTheDocument();
    });

    it('keeps the candle price and shows no percent when there is no 1d change', () => {
      setupData({ price: 1234, resolvedCurrency: 'usd' });
      render();

      expect(screen.getByText(/\$1,234/u)).toBeInTheDocument();
      expect(screen.queryByText(/\$1,500/u)).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('asset-price-percent-change'),
      ).not.toBeInTheDocument();
    });

    it('reveals the indicator bar only once the engine reports ready', () => {
      render();

      expect(indicatorSlotVisibility()).toBe('hidden');

      act(() => {
        screen.getByTestId('simulate-ready').click();
      });

      expect(indicatorSlotVisibility()).toBe('visible');
    });

    it('keeps the indicator bar in the layout while hidden, so the chart above it does not resize', () => {
      render();

      expect(
        screen.getByTestId('advanced-chart-indicator-bar'),
      ).toBeInTheDocument();
      expect(indicatorSlotVisibility()).toBe('hidden');
    });

    it('shows a placeholder instead of the iframe for an unidentifiable asset', () => {
      render({ caipAssetId: undefined });

      expect(screen.queryByTestId('chart-iframe')).not.toBeInTheDocument();
    });
  });

  describe('candle mode header', () => {
    beforeEach(() => {
      setupPreferences(CHART_TYPE_CANDLE);
    });

    it('labels the shared 1d change with "Today" rather than a date', () => {
      setupData({ price: 150 });
      render({ percentChange1d: 1.8 });

      expect(
        screen.getByTestId('asset-price-percent-change'),
      ).toHaveTextContent('+1.80%');
      expect(screen.getByText(messages.today.message)).toBeInTheDocument();
    });

    it('keeps the candle price in its resolved currency and the shared 1d change', () => {
      setupData({ price: 150, resolvedCurrency: 'usd' });
      render({ currency: 'EUR', currentPrice: 200, percentChange1d: 1.8 });

      expect(
        screen.getByTestId('asset-price-percent-change'),
      ).toHaveTextContent('+1.80%');
      expect(screen.getByText(/\$150/u)).toBeInTheDocument();
    });

    it('keeps the 1d change identical across candle intervals', () => {
      setupData({ price: 150 });

      setupPreferences(CHART_TYPE_CANDLE, { interval: '15m' });
      const { rerender } = render({ percentChange1d: 1.8 });
      expect(
        screen.getByTestId('asset-price-percent-change'),
      ).toHaveTextContent('+1.80%');

      setupPreferences(CHART_TYPE_CANDLE, { interval: '1w' });
      rerender(
        <AdvancedChartSection {...DEFAULT_PROPS} percentChange1d={1.8} />,
      );
      expect(
        screen.getByTestId('asset-price-percent-change'),
      ).toHaveTextContent('+1.80%');
    });
  });

  describe('deferring the iframe', () => {
    it('does not mount the chart engine for users who stay in line mode', () => {
      render();

      expect(screen.queryByTestId('chart-iframe')).not.toBeInTheDocument();
    });

    it('keeps the engine mounted across a round trip through line mode', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      const { rerender } = render();
      const engine = screen.getByTestId('chart-iframe');

      setupPreferences(CHART_TYPE_LINE);
      rerender(<AdvancedChartSection {...DEFAULT_PROPS} />);
      expect(isSlotVisible('advanced-chart-frame')).toBe(false);

      setupPreferences(CHART_TYPE_CANDLE);
      rerender(<AdvancedChartSection {...DEFAULT_PROPS} />);
      expect(isSlotVisible('advanced-chart-frame')).toBe(true);
      // Same node throughout: a remount would replay the whole TradingView
      // boot and put the loading skeleton back on screen.
      expect(screen.getByTestId('chart-iframe')).toBe(engine);
    });

    it('hides the indicator bar in line mode even though the frame stays mounted', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      const { rerender } = render();
      act(() => {
        screen.getByTestId('simulate-ready').click();
      });
      expect(indicatorSlotVisibility()).toBe('visible');

      setupPreferences(CHART_TYPE_LINE);
      rerender(<AdvancedChartSection {...DEFAULT_PROPS} />);

      // Studies are candlestick-only, and `visible` on a descendant beats
      // `hidden` on the frame, so this has to be switched off explicitly.
      expect(indicatorSlotVisibility()).toBe('hidden');
    });
  });

  describe('following the panel width', () => {
    it('lets the shared cell shrink past the width the charts last measured', () => {
      setupPreferences(CHART_TYPE_CANDLE);
      render();

      const legacySlot = screen.getByTestId('legacy-chart-slot');
      const frame = screen.getByTestId('advanced-chart-frame');

      // Without these the cell is floored at its items' min-content, and
      // Chart.js writes a pixel width onto its canvas, so narrowing the side
      // panel would push the whole page wider instead of resizing the chart.
      expect(legacySlot.parentElement?.style.gridTemplateColumns).toBe(
        'minmax(0, 1fr)',
      );
      expect(legacySlot.style.minWidth).toBe('0');
      expect(frame.style.minWidth).toBe('0');
    });
  });

  describe('failure handling', () => {
    beforeEach(() => {
      setupPreferences(CHART_TYPE_CANDLE);
    });

    it('replaces the chart with an error state when the engine fails', () => {
      render();

      act(() => {
        screen.getByTestId('simulate-error').click();
      });

      expect(screen.queryByTestId('chart-iframe')).not.toBeInTheDocument();
      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();
    });

    it('shows the error state when the candle data fails to load', () => {
      setupData({ error: 'OHLCV API error: 500' });
      render();

      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();
    });

    it('falls back to the live price and keeps the shared 1d change when candle data fails', () => {
      setupData({
        price: undefined,
        realtimePrice: 175,
        error: 'OHLCV API error: 500',
      });
      render({ percentChange1d: 1.8 });

      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();
      expect(screen.getByTestId('asset-hovered-price')).toHaveTextContent(
        '175',
      );
      expect(
        screen.getByTestId('asset-price-percent-change'),
      ).toHaveTextContent('+1.80%');
      expect(screen.getByText(messages.today.message)).toBeInTheDocument();
    });

    it('falls back to the live price when candle data succeeds but returns no bars', () => {
      // OHLCV API succeeds (no error) but returns 0 bars (e.g. WBTC on 4h).
      // The header must still show the live price, not be blank.
      setupData({
        ohlcvData: [],
        price: undefined,
        realtimePrice: 175,
        isLoading: false,
        error: null,
      });
      render();

      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();
      expect(screen.getByTestId('asset-hovered-price')).toHaveTextContent(
        '175',
      );
    });

    it('falls back to the wallet-wide current price when candle data is empty and there is no live price', () => {
      setupData({
        ohlcvData: [],
        price: undefined,
        realtimePrice: undefined,
        isLoading: false,
        error: null,
      });
      render({ currentPrice: 200 });

      expect(screen.getByTestId('asset-hovered-price')).toHaveTextContent(
        '200',
      );
    });

    it('keeps the P1D historical series for the 24H change when the candle API fails', () => {
      setupData({ error: 'OHLCV API error: 500' });
      render();

      expect(mockUseHistoricalPrices).toHaveBeenCalledWith(
        expect.objectContaining({ timeRange: 'P1D' }),
      );
    });

    it('shows no percent when candle data fails and there is no 1d change', () => {
      setupHistorical({ isPlaceholderData: true });
      setupData({
        price: undefined,
        realtimePrice: 175,
        error: 'OHLCV API error: 500',
      });
      render();

      // The price is shown. With no 1d change there is no percent to show.
      expect(screen.getByTestId('asset-hovered-price')).toHaveTextContent(
        '175',
      );
      expect(
        screen.queryByTestId('asset-price-percent-change'),
      ).not.toBeInTheDocument();
    });

    it('falls back to the wallet-wide current price when there is no live price', () => {
      setupData({
        price: undefined,
        realtimePrice: undefined,
        error: 'OHLCV API error: 500',
      });
      render({ currentPrice: 200 });

      expect(screen.getByTestId('asset-hovered-price')).toHaveTextContent(
        '200',
      );
    });

    it('hides the indicator bar while the chart is failed', () => {
      render();

      act(() => {
        screen.getByTestId('simulate-ready').click();
      });
      expect(indicatorSlotVisibility()).toBe('visible');

      act(() => {
        screen.getByTestId('simulate-error').click();
      });
      expect(indicatorSlotVisibility()).toBe('hidden');
    });

    it('retries on a new token rather than pinning the error for the session', () => {
      const { rerender } = render();

      act(() => {
        screen.getByTestId('simulate-error').click();
      });
      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();

      rerender(
        <AdvancedChartSection
          {...DEFAULT_PROPS}
          caipAssetId="eip155:1/erc20:0xabc"
        />,
      );

      expect(screen.getByTestId('chart-iframe')).toBeInTheDocument();
      expect(screen.queryByTestId('chart-error-state')).not.toBeInTheDocument();
    });

    it('retries on a new interval rather than pinning the error for the session', () => {
      const { rerender } = render();

      act(() => {
        screen.getByTestId('simulate-error').click();
      });
      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();

      setupPreferences(CHART_TYPE_CANDLE, { interval: '1d' });
      rerender(<AdvancedChartSection {...DEFAULT_PROPS} />);

      expect(screen.getByTestId('chart-iframe')).toBeInTheDocument();
      expect(screen.queryByTestId('chart-error-state')).not.toBeInTheDocument();
    });

    it('keeps the indicator bar visible after switching token', () => {
      // The iframe is not reloaded on a token change (its src is theme-only),
      // so the engine never re-emits CHART_READY. Readiness is a one-way latch,
      // mirroring mobile's `hasChartBeenRevealed`: once revealed, the bar stays
      // up across token/interval changes. Resetting it would hide the bar with
      // nothing to turn it back on.
      const { rerender } = render();
      act(() => {
        screen.getByTestId('simulate-ready').click();
      });
      expect(indicatorSlotVisibility()).toBe('visible');

      rerender(
        <AdvancedChartSection
          {...DEFAULT_PROPS}
          caipAssetId="eip155:1/erc20:0xabc"
        />,
      );

      expect(indicatorSlotVisibility()).toBe('visible');
    });
  });

  describe('empty candle history', () => {
    beforeEach(() => {
      setupPreferences(CHART_TYPE_CANDLE);
    });

    // `useOHLCVChart` holds `isLoading` true from the moment the series changes
    // until the fetch settles, so the section never sees an empty `ohlcvData`
    // with loading already false unless the fetch genuinely returned no candles
    // (covered by useOHLCVChart.test.ts). A settled-empty state here therefore
    // represents real "no data", not the idle pre-fetch frame.
    it('shows the no-data placeholder when a finished fetch returns no candles', () => {
      setupData({ ohlcvData: [], isLoading: false, error: null });
      render();

      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();
      expect(screen.queryByTestId('chart-iframe')).not.toBeInTheDocument();
    });

    it('keeps showing the chart while the fetch is still loading, so the placeholder does not flash', () => {
      setupData({ ohlcvData: [], isLoading: true, error: null });
      render();

      expect(screen.getByTestId('chart-iframe')).toBeInTheDocument();
      expect(screen.queryByTestId('chart-error-state')).not.toBeInTheDocument();
    });

    it('hides the indicator bar when there is no data', () => {
      setupData({ ohlcvData: [], isLoading: false, error: null });
      render();

      expect(indicatorSlotVisibility()).toBe('hidden');
    });

    it('recovers to the chart once candles arrive', () => {
      setupData({ ohlcvData: [], isLoading: false, error: null });
      const { rerender } = render();
      expect(screen.getByTestId('chart-error-state')).toBeInTheDocument();

      setupData({ ohlcvData: [MOCK_OHLCV_BAR], isLoading: false, error: null });
      rerender(<AdvancedChartSection {...DEFAULT_PROPS} />);

      expect(screen.getByTestId('chart-iframe')).toBeInTheDocument();
      expect(screen.queryByTestId('chart-error-state')).not.toBeInTheDocument();
    });
  });
});
