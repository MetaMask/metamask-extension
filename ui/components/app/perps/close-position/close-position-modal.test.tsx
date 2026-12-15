/* eslint-disable @typescript-eslint/naming-convention -- MetaMetrics event properties use snake_case */
import React from 'react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FeeCalculationResult } from '@metamask/perps-controller';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import { tEn } from '../../../../../test/lib/i18n-helpers';
import configureStore from '../../../../store/store';
import mockState from '../../../../../test/data/mock-state.json';
import { mockPositions } from '../mocks';
import { ClosePositionModal } from './close-position-modal';

jest.mock('../../../../hooks/useFormatters', () => ({
  useFormatters: () => ({
    formatNumber: (value: number) =>
      value.toLocaleString('en-US', {
        maximumFractionDigits: 6,
      }),
    formatPercentWithMinThreshold: (value: number) =>
      `${(value * 100).toFixed(2)}%`,
  }),
}));

// Mobile test convention: mock the Compliance barrel so the gate hook never runs
// (and never reaches the now-strict AccessRestrictedProvider context throw). The
// gate is a passthrough here; real gating behavior is covered in
// useComplianceGate.test.tsx.
jest.mock('../../modals/visit-support-data-consent-modal', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { createPortal } =
    jest.requireActual<typeof import('react-dom')>('react-dom');

  return {
    __esModule: true,
    default: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) =>
      isOpen
        ? createPortal(
            ReactActual.createElement('button', {
              type: 'button',
              'data-testid': 'visit-support-data-consent-modal',
              onClick: onClose,
            }),
            globalThis.document.body,
          )
        : null,
  };
});

jest.mock('../../compliance', () => {
  // Stable references so components that put `gate` in effect/callback deps
  // don't re-run on every render.
  const gate = async (action: () => unknown) => action();
  const value = {
    gate,
    isComplianceEnabled: false,
    isBlocked: false,
    checkCompliance: jest.fn(),
  };
  return {
    useComplianceGate: () => value,
    useSelectedAccountComplianceGate: () => value,
  };
});

jest.mock('../../../../../shared/lib/perps-formatters', () => {
  const actual = jest.requireActual<
    typeof import('../../../../../shared/lib/perps-formatters')
  >('../../../../../shared/lib/perps-formatters');
  return {
    PRICE_RANGES_UNIVERSAL: [],
    PRICE_RANGES_MINIMAL_VIEW: actual.PRICE_RANGES_MINIMAL_VIEW,
    // Close cash rows use the real cents formatter; other values keep the stub.
    formatPerpsFiat: (
      value: number | string,
      options?: Parameters<typeof actual.formatPerpsFiat>[1],
    ) => {
      if (options?.ranges === actual.PRICE_RANGES_MINIMAL_VIEW) {
        return actual.formatPerpsFiat(value, options);
      }
      const amount = Number(value);
      return `$${amount
        .toLocaleString('en-US', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 6,
        })
        .replace(/(\.\d*?[1-9])0+$/u, '$1')
        .replace(/\.0+$/u, '')}`;
    },
    formatPnl: (value: number | string) => {
      const amount = Number(value);
      const abs = Math.abs(amount).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return amount >= 0 ? `+$${abs}` : `-$${abs}`;
    },
    formatPositionSize: (value: number, decimals?: number) =>
      Number(value).toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: decimals ?? 4,
      }),
  };
});

jest.mock('@metamask/perps-controller', () => ({
  ...jest.requireActual('@metamask/perps-controller'),
  PERPS_ERROR_CODES: {
    CLIENT_NOT_INITIALIZED: 'CLIENT_NOT_INITIALIZED',
    CLIENT_REINITIALIZING: 'CLIENT_REINITIALIZING',
    PROVIDER_NOT_AVAILABLE: 'PROVIDER_NOT_AVAILABLE',
    TOKEN_NOT_SUPPORTED: 'TOKEN_NOT_SUPPORTED',
    BRIDGE_CONTRACT_NOT_FOUND: 'BRIDGE_CONTRACT_NOT_FOUND',
    WITHDRAW_FAILED: 'WITHDRAW_FAILED',
    POSITIONS_FAILED: 'POSITIONS_FAILED',
    POSITION_NOT_FOUND: 'POSITION_NOT_FOUND',
    ACCOUNT_STATE_FAILED: 'ACCOUNT_STATE_FAILED',
    MARKETS_FAILED: 'MARKETS_FAILED',
    UNKNOWN_ERROR: 'UNKNOWN_ERROR',
    ORDER_LEVERAGE_REDUCTION_FAILED: 'ORDER_LEVERAGE_REDUCTION_FAILED',
    IOC_CANCEL: 'IOC_CANCEL',
    CONNECTION_TIMEOUT: 'CONNECTION_TIMEOUT',
    WITHDRAW_ASSET_ID_REQUIRED: 'WITHDRAW_ASSET_ID_REQUIRED',
    WITHDRAW_AMOUNT_REQUIRED: 'WITHDRAW_AMOUNT_REQUIRED',
    WITHDRAW_AMOUNT_POSITIVE: 'WITHDRAW_AMOUNT_POSITIVE',
    WITHDRAW_INVALID_DESTINATION: 'WITHDRAW_INVALID_DESTINATION',
    WITHDRAW_ASSET_NOT_SUPPORTED: 'WITHDRAW_ASSET_NOT_SUPPORTED',
    WITHDRAW_INSUFFICIENT_BALANCE: 'WITHDRAW_INSUFFICIENT_BALANCE',
    DEPOSIT_ASSET_ID_REQUIRED: 'DEPOSIT_ASSET_ID_REQUIRED',
    DEPOSIT_AMOUNT_REQUIRED: 'DEPOSIT_AMOUNT_REQUIRED',
    DEPOSIT_AMOUNT_POSITIVE: 'DEPOSIT_AMOUNT_POSITIVE',
    DEPOSIT_MINIMUM_AMOUNT: 'DEPOSIT_MINIMUM_AMOUNT',
    ORDER_COIN_REQUIRED: 'ORDER_COIN_REQUIRED',
    ORDER_LIMIT_PRICE_REQUIRED: 'ORDER_LIMIT_PRICE_REQUIRED',
    ORDER_PRICE_POSITIVE: 'ORDER_PRICE_POSITIVE',
    ORDER_UNKNOWN_COIN: 'ORDER_UNKNOWN_COIN',
    ORDER_SIZE_POSITIVE: 'ORDER_SIZE_POSITIVE',
    ORDER_PRICE_REQUIRED: 'ORDER_PRICE_REQUIRED',
    ORDER_SIZE_MIN: 'ORDER_SIZE_MIN',
    ORDER_LEVERAGE_INVALID: 'ORDER_LEVERAGE_INVALID',
    ORDER_LEVERAGE_BELOW_POSITION: 'ORDER_LEVERAGE_BELOW_POSITION',
    ORDER_MAX_VALUE_EXCEEDED: 'ORDER_MAX_VALUE_EXCEEDED',
    EXCHANGE_CLIENT_NOT_AVAILABLE: 'EXCHANGE_CLIENT_NOT_AVAILABLE',
    INFO_CLIENT_NOT_AVAILABLE: 'INFO_CLIENT_NOT_AVAILABLE',
    SUBSCRIPTION_CLIENT_NOT_AVAILABLE: 'SUBSCRIPTION_CLIENT_NOT_AVAILABLE',
    NO_ACCOUNT_SELECTED: 'NO_ACCOUNT_SELECTED',
    KEYRING_LOCKED: 'KEYRING_LOCKED',
    INVALID_ADDRESS_FORMAT: 'INVALID_ADDRESS_FORMAT',
    TRANSFER_FAILED: 'TRANSFER_FAILED',
    SWAP_FAILED: 'SWAP_FAILED',
    SPOT_PAIR_NOT_FOUND: 'SPOT_PAIR_NOT_FOUND',
    PRICE_UNAVAILABLE: 'PRICE_UNAVAILABLE',
    BATCH_CANCEL_FAILED: 'BATCH_CANCEL_FAILED',
    BATCH_CLOSE_FAILED: 'BATCH_CLOSE_FAILED',
    INSUFFICIENT_MARGIN: 'INSUFFICIENT_MARGIN',
    INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',
    REDUCE_ONLY_VIOLATION: 'REDUCE_ONLY_VIOLATION',
    POSITION_WOULD_FLIP: 'POSITION_WOULD_FLIP',
    MARGIN_ADJUSTMENT_FAILED: 'MARGIN_ADJUSTMENT_FAILED',
    TPSL_UPDATE_FAILED: 'TPSL_UPDATE_FAILED',
    ORDER_REJECTED: 'ORDER_REJECTED',
    SLIPPAGE_EXCEEDED: 'SLIPPAGE_EXCEEDED',
    PRICE_MOVED: 'PRICE_MOVED',
    RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
    SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
    NETWORK_ERROR: 'NETWORK_ERROR',
  },
}));

const PARTIAL_MIN_NOTIONAL_AMOUNT = '$10';
const PARTIAL_MIN_NOTIONAL_MESSAGE = tEn('perpsClosePartialMinNotional', [
  PARTIAL_MIN_NOTIONAL_AMOUNT,
]);

const mockSubmitRequestToBackground = jest.fn();
const mockReplacePerpsToastByKey = jest.fn();
const mockRefreshPositions = jest.fn();

jest.mock('../../../../store/background-connection', () => ({
  submitRequestToBackground: (...args: unknown[]) =>
    mockSubmitRequestToBackground(...args),
}));

jest.mock('../../../../providers/perps', () => ({
  ...jest.requireActual('../../../../providers/perps'),
  getPerpsStreamManager: () => ({ refreshPositions: mockRefreshPositions }),
}));

jest.mock('../../rewards/MembershipVipBadge', () => ({
  MembershipVipBadge: () => null,
}));

const mockUsePerpsEligibility = jest.fn(() => ({ isEligible: true }));
jest.mock('../../../../hooks/perps/usePerpsEligibility', () => ({
  usePerpsEligibility: () => mockUsePerpsEligibility(),
}));

type MockedUsePerpsOrderFeesReturn = {
  feeRate: number | undefined;
  undiscountedFeeRate: number | undefined;
  isLoading: boolean;
  metamaskFeeRateDiscountPercentage: number | undefined;
  feeResult?: FeeCalculationResult;
};
const mockUsePerpsOrderFees = jest.fn<
  MockedUsePerpsOrderFeesReturn,
  [Record<string, unknown>]
>(() => ({
  feeRate: 0.00145,
  undiscountedFeeRate: 0.00145,
  isLoading: false,
  metamaskFeeRateDiscountPercentage: undefined,
}));
jest.mock('../../../../hooks/perps/usePerpsOrderFees', () => ({
  usePerpsOrderFees: (options: Record<string, unknown>) =>
    mockUsePerpsOrderFees(options),
}));

jest.mock('../../../../hooks/perps/usePerpsAttribution', () => ({
  usePerpsAttribution: () => ({
    buildTrackingData: ({
      feeSource,
      vipDiscount,
      ...input
    }: Record<string, unknown>) =>
      feeSource === 'subscription' || feeSource === 'grant'
        ? input
        : { ...input, ...(vipDiscount === undefined ? {} : { vipDiscount }) },
  }),
}));

// Captures the declarative PERPS_SCREEN_VIEWED options so tests can assert the
// button_clicked / button_location props the modal forwards.
const mockCloseScreenViewedOptions: {
  eventName?: unknown;
  properties?: Record<string, unknown>;
}[] = [];
const mockCloseImperativeTrack = jest.fn();
jest.mock('../../../../hooks/perps/usePerpsEventTracking', () => ({
  usePerpsEventTracking: (options?: {
    eventName?: unknown;
    properties?: Record<string, unknown>;
  }) => {
    if (options) {
      mockCloseScreenViewedOptions.push(options);
      return undefined;
    }
    return { track: mockCloseImperativeTrack };
  },
}));

jest.mock('../perps-toast', () => ({
  PERPS_TOAST_KEYS: {
    CLOSE_FAILED: 'perpsToastCloseFailed',
    CLOSE_IN_PROGRESS: 'perpsToastCloseInProgress',
    LIMIT_CLOSE_FAILED: 'perpsToastLimitCloseFailed',
    PARTIAL_CLOSE_FAILED: 'perpsToastPartialCloseFailed',
    PARTIAL_CLOSE_IN_PROGRESS: 'perpsToastPartialCloseInProgress',
    PARTIAL_CLOSE_SUCCESS: 'perpsToastPartialCloseSuccess',
    PARTIAL_LIMIT_CLOSE_FAILED: 'perpsToastPartialLimitCloseFailed',
    POSITION_ALREADY_CLOSED: 'perpsToastPositionAlreadyClosed',
    ORDER_PLACED: 'perpsToastOrderPlaced',
    ORDER_SUBMITTED: 'perpsToastOrderSubmitted',
    TRADE_SUCCESS: 'perpsToastTradeSuccess',
  },
  usePerpsToast: () => ({
    replacePerpsToastByKey: mockReplacePerpsToastByKey,
  }),
}));

/**
 * Runs realistic user interactions with their React updates contained.
 *
 * `userEvent` resolves between keystrokes, so the re-renders it triggers land
 * outside React's test scope and are reported as act warnings. Wrapping the
 * whole interaction keeps the realistic input behaviour without adding noise.
 *
 * @param interact - Callback issuing the userEvent calls.
 */
const interactAs = async (
  interact: (user: ReturnType<typeof userEvent.setup>) => Promise<void>,
) => {
  const user = userEvent.setup();
  await act(async () => {
    await interact(user);
  });
};

const mockStore = configureStore({
  metamask: {
    ...mockState.metamask,
  },
});

const createCloseLimitEnabledStore = () =>
  configureStore({
    metamask: {
      ...mockState.metamask,
      remoteFeatureFlags: {
        ...mockState.metamask.remoteFeatureFlags,
        perpsClosePositionLimitOrderEnabled: true,
      },
    },
  });

const basePosition = mockPositions[0];

describe('ClosePositionModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCloseScreenViewedOptions.length = 0;
    mockUsePerpsEligibility.mockReturnValue({ isEligible: true });
    mockUsePerpsOrderFees.mockReturnValue({
      feeRate: 0.00145,
      undiscountedFeeRate: 0.00145,
      isLoading: false,
      metamaskFeeRateDiscountPercentage: undefined,
    });
    mockSubmitRequestToBackground.mockResolvedValue({ success: true });
  });

  describe('header', () => {
    it('renders the market identity, price, and 24-hour change', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          displayPrice="$2,901.25"
          displayChange="-0.91%"
        />,
        mockStore,
      );

      expect(
        screen.getByTestId('perps-close-position-asset-symbol'),
      ).toHaveTextContent('ETH');
      expect(
        screen.getByTestId('perps-close-position-price'),
      ).toHaveTextContent('$2,901.25');
      expect(
        screen.getByTestId('perps-close-position-change'),
      ).toHaveTextContent('-0.91%');
    });

    it('closes the modal when the back control is clicked', () => {
      const onClose = jest.fn();
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={onClose}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-back-button'));

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('service interruption support consent', () => {
    const renderWithOutageBanner = (onClose: () => void) => {
      const store = configureStore({
        metamask: {
          ...mockState.metamask,
          remoteFeatureFlags: {
            ...mockState.metamask.remoteFeatureFlags,
            perpsPerpTradingServiceInterruptionBannerEnabled: true,
          },
        },
      });

      return renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={onClose}
          position={basePosition}
          currentPrice={2900}
        />,
        store,
      );
    };

    it('keeps the close flow open when the support consent action is pressed', () => {
      const onClose = jest.fn();
      renderWithOutageBanner(onClose);

      fireEvent.click(
        screen.getByTestId('perps-service-interruption-banner-support-link'),
      );
      const consentButton = screen.getByTestId(
        'visit-support-data-consent-modal',
      );

      // Consent is portaled outside this dialog. Parent ModalContent treats
      // that mousedown as an outside click unless the host ignores it.
      fireEvent.mouseDown(consentButton);

      expect(onClose).not.toHaveBeenCalled();
      expect(
        screen.getByTestId('perps-close-position-modal'),
      ).toBeInTheDocument();

      fireEvent.click(consentButton);

      expect(onClose).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId('visit-support-data-consent-modal'),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal'),
      ).toBeInTheDocument();
    });

    it('still dismisses the close flow from an outside click after consent closes', () => {
      const onClose = jest.fn();
      renderWithOutageBanner(onClose);

      fireEvent.click(
        screen.getByTestId('perps-service-interruption-banner-support-link'),
      );
      fireEvent.click(screen.getByTestId('visit-support-data-consent-modal'));
      fireEvent.mouseDown(document.body);

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('abandon tracking', () => {
    it('reports leverage_used when the modal is dismissed without submitting', async () => {
      const { unmount } = renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      // Dismissing without submitting is the real abandonment path: the host
      // unmounts the modal and the hook's cleanup emits (deferred one macrotask
      // so a StrictMode probe can cancel it).
      unmount();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const abandonCall = mockCloseImperativeTrack.mock.calls.find(
        ([event, properties]) =>
          event === 'Perp UI Interaction' &&
          properties?.action === 'abandon_order',
      );
      expect(abandonCall?.[1]).toEqual(
        expect.objectContaining({
          asset: basePosition.symbol,
          leverage_used: basePosition.leverage.value,
        }),
      );
    });
  });

  describe('position_close screen view', () => {
    it('surfaces button_clicked and button_location from props', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          buttonClicked="reduce_exposure"
          buttonLocation="asset_details"
        />,
        mockStore,
      );

      const screenView = mockCloseScreenViewedOptions.find(
        (option) => option.properties?.screen_type === 'position_close',
      );

      expect(screenView?.properties).toEqual(
        expect.objectContaining({
          button_clicked: 'reduce_exposure',
          button_location: 'asset_details',
        }),
      );
    });

    it('defaults button_clicked to close when no trigger prop is passed', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const screenView = mockCloseScreenViewedOptions.find(
        (option) => option.properties?.screen_type === 'position_close',
      );

      expect(screenView?.properties?.button_clicked).toBe('close');
    });
  });

  describe('perpsClosePosition call', () => {
    it('preserves the full market close request shape', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              symbol: basePosition.symbol,
              orderType: 'market',
              currentPrice: 2900,
              position: basePosition,
            }),
          ],
        );
      });
      const params = mockSubmitRequestToBackground.mock.calls.find(
        ([method]) => method === 'perpsClosePosition',
      )?.[1][0];
      expect(params).not.toHaveProperty('size');
      expect(params).not.toHaveProperty('price');
    });

    it('preserves formatted partial market close sizes', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '50' } });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              orderType: 'market',
              currentPrice: 2900,
              size: '1.2500',
            }),
          ],
        );
      });
    });

    it('includes trackingData with totalFee and marketPrice', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                totalFee: expect.any(Number),
                marketPrice: 2900,
              }),
            }),
          ],
        );
      });
    });

    it('omits vipDiscount when the discount source is a subscription', async () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.00045 + 0.0005,
        undiscountedFeeRate: 0.00145,
        isLoading: false,
        metamaskFeeRateDiscountPercentage: 50,
        feeResult: { feeSource: 'subscription' },
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                totalFee: expect.any(Number),
                marketPrice: 2900,
              }),
            }),
          ],
        );
      });
      const trackingData = mockSubmitRequestToBackground.mock.calls
        .find(([method]) => method === 'perpsClosePosition')?.[1][0]
        .trackingData as Record<string, unknown>;
      expect(trackingData).not.toHaveProperty('vipDiscount');
      expect(trackingData).not.toHaveProperty('feeSource');
    });
  });

  describe('close amount input modes', () => {
    it('submits the token quantity equivalent to a typed dollar amount', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      const usdInput = within(
        screen.getByTestId('close-amount-value'),
      ).getByRole('textbox');
      // Half of the 2.5 ETH position at 2,900 is 3,625 USD.
      await interactAs(async (user) => {
        await user.clear(usdInput);
        await user.paste('3625');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [expect.objectContaining({ size: '1.2500' })],
        );
      });
    });

    it('submits the token quantity equivalent to a typed percentage', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      await interactAs((user) =>
        user.click(screen.getByTestId('close-amount-mode-percent')),
      );
      const percentInput = within(
        screen.getByTestId('close-amount-percent'),
      ).getByRole('textbox');
      await interactAs(async (user) => {
        await user.clear(percentInput);
        await user.paste('50');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [expect.objectContaining({ size: '1.2500' })],
        );
      });
    });

    it('never sends the whole position size on a partial close', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={45000}
          sizeDecimals={4}
        />,
        mockStore,
      );

      const usdInput = within(
        screen.getByTestId('close-amount-value'),
      ).getByRole('textbox');
      // A hair under the 112,500 position. Rounding the size to 4 decimals
      // formats 99.99999% of 2.5 as "2.5000", so without a floor this partial
      // close would carry the trader's entire position.
      await interactAs(async (user) => {
        await user.clear(usdInput);
        await user.paste('112499.995');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalled();
      });
      const [, [request]] = mockSubmitRequestToBackground.mock.calls[0];
      expect(request.size).toBe('2.4999');
      expect(Number.parseFloat(request.size)).toBeLessThan(
        Math.abs(Number.parseFloat(basePosition.size)),
      );
    });

    it('sends a full close when the size floor would reach zero', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={{ ...basePosition, size: '1' }}
          currentPrice={50000}
          sizeDecimals={0}
        />,
        mockStore,
      );

      const usdInput = within(
        screen.getByTestId('close-amount-value'),
      ).getByRole('textbox');
      // A 1-unit position on an integer-size market: the smallest step is the
      // whole position, so stepping back off a rounded-up size lands on zero.
      await interactAs(async (user) => {
        await user.clear(usdInput);
        await user.paste('49999.99');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalled();
      });
      const [, [request]] = mockSubmitRequestToBackground.mock.calls[0];
      // Omitting size is the full-close shape. A "0" size is a no-op the venue
      // rejects, which is worse than the rounded-up size it replaced.
      expect(request.size).toBeUndefined();
    });

    it('still floors a partial size on a market with room to step back', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={{ ...basePosition, size: '5' }}
          currentPrice={50000}
          sizeDecimals={0}
        />,
        mockStore,
      );

      const usdInput = within(
        screen.getByTestId('close-amount-value'),
      ).getByRole('textbox');
      await interactAs(async (user) => {
        await user.clear(usdInput);
        await user.paste('249999.99');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [expect.objectContaining({ size: '4' })],
        );
      });
    });

    it('leaves an ordinary partial size untouched', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={45000}
          sizeDecimals={4}
        />,
        mockStore,
      );

      const usdInput = within(
        screen.getByTestId('close-amount-value'),
      ).getByRole('textbox');
      await interactAs(async (user) => {
        await user.clear(usdInput);
        await user.paste('56250');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [expect.objectContaining({ size: '1.2500' })],
        );
      });
    });

    it('caps a dollar amount above the position at a full close', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      const usdInput = within(
        screen.getByTestId('close-amount-value'),
      ).getByRole('textbox');
      await interactAs(async (user) => {
        await user.clear(usdInput);
        await user.paste('999999');
      });

      expect(
        screen.getByTestId('close-amount-over-close-error'),
      ).toBeInTheDocument();

      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalled();
      });
      // A full close omits size entirely, so no over-sized order can be sent.
      const [, [request]] = mockSubmitRequestToBackground.mock.calls[0];
      expect(request.size).toBeUndefined();
    });

    it('caps a percentage above 100 at a full close', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      await interactAs((user) =>
        user.click(screen.getByTestId('close-amount-mode-percent')),
      );
      const percentInput = within(
        screen.getByTestId('close-amount-percent'),
      ).getByRole('textbox');
      await interactAs(async (user) => {
        await user.clear(percentInput);
        await user.paste('150');
      });

      expect(
        screen.getByTestId('close-amount-over-close-error'),
      ).toBeInTheDocument();

      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalled();
      });
      const [, [request]] = mockSubmitRequestToBackground.mock.calls[0];
      expect(request.size).toBeUndefined();
    });

    it('reports the percentage input method on the close request', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      await interactAs((user) =>
        user.click(screen.getByTestId('close-amount-mode-percent')),
      );
      const percentInput = within(
        screen.getByTestId('close-amount-percent'),
      ).getByRole('textbox');
      await interactAs(async (user) => {
        await user.clear(percentInput);
        await user.paste('50');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                inputMethod: 'percentage',
              }),
            }),
          ],
        );
      });
    });

    it('reports the keypad input method for a typed dollar amount', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      const usdInput = within(
        screen.getByTestId('close-amount-value'),
      ).getByRole('textbox');
      await interactAs(async (user) => {
        await user.clear(usdInput);
        await user.paste('3625');
      });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                inputMethod: 'keypad',
              }),
            }),
          ],
        );
      });
    });

    it('reports the slider input method when the slider sets the amount', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '50' } });
      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                inputMethod: 'slider',
              }),
            }),
          ],
        );
      });
    });

    it('reports the default input method when the amount is untouched', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          sizeDecimals={4}
        />,
        mockStore,
      );

      await interactAs((user) =>
        user.click(screen.getByTestId('perps-close-position-modal-submit')),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                inputMethod: 'default',
              }),
            }),
          ],
        );
      });
    });
  });

  describe('auto-focus', () => {
    it('auto-focuses the Close Position submit button on mount', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-close-position-modal-submit'),
        ).toHaveFocus();
      });
    });
  });

  describe('ORDER_SIZE_MIN from background', () => {
    it('shows localized min-notional message when close rejects with ORDER_SIZE_MIN', async () => {
      const user = userEvent.setup();
      mockSubmitRequestToBackground.mockRejectedValue(
        new Error('ORDER_SIZE_MIN'),
      );

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      await user.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(
          screen.getByText(PARTIAL_MIN_NOTIONAL_MESSAGE),
        ).toBeInTheDocument();
      });
    });

    it('shows localized min-notional message when close returns success false with ORDER_SIZE_MIN', async () => {
      const user = userEvent.setup();
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'ORDER_SIZE_MIN',
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      await user.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(
          screen.getByText(PARTIAL_MIN_NOTIONAL_MESSAGE),
        ).toBeInTheDocument();
      });

      // The error is DISPLAYED on the success:false path, so the error screen
      // view must fire there too — not only in the throw/catch path.
      expect(mockCloseImperativeTrack).toHaveBeenCalledWith(
        'Perp Screen Viewed',
        expect.objectContaining({
          screen_type: 'error',
          error_type: 'backend',
          screen_name: 'perps_market_details',
        }),
      );
    });
  });

  describe('invalid current price', () => {
    it('disables submit when currentPrice is zero even at 100% close', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={0}
        />,
        mockStore,
      );

      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });

    it('disables submit when currentPrice is NaN', async () => {
      const user = userEvent.setup();
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={NaN}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      await act(async () => {
        slider.focus();
      });
      await user.keyboard('{ArrowLeft}');

      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });
  });

  describe('toast emission', () => {
    it('emits close in-progress toast on full close submit', async () => {
      // Delay resolution so we can assert the in-progress toast fires first
      mockSubmitRequestToBackground.mockReturnValue(
        new Promise(() => undefined),
      );

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastCloseInProgress',
      });
    });

    it('emits partial close in-progress toast with position subtitle', async () => {
      mockSubmitRequestToBackground.mockReturnValue(
        new Promise(() => undefined),
      );

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastPartialCloseInProgress',
          description: expect.stringMatching(/long .* ETH/u),
        }),
      );
    });

    it('emits trade success toast on full close (100%)', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
          expect.objectContaining({ key: 'perpsToastTradeSuccess' }),
        );
      });
    });

    it('includes the PnL subtitle when computable', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        const successCall = mockReplacePerpsToastByKey.mock.calls.find(
          ([arg]: [{ key: string }]) => arg.key === 'perpsToastTradeSuccess',
        );
        expect(successCall).toBeDefined();
        expect(successCall[0].description).toBeDefined();
      });
    });

    it('emits partial close success toast when closePercent < 100', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      // Move slider left to get a partial close
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
          expect.objectContaining({
            key: 'perpsToastPartialCloseSuccess',
          }),
        );
      });
    });

    it('does not emit trade success toast on partial close', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
          expect.objectContaining({
            key: 'perpsToastPartialCloseSuccess',
          }),
        );
      });

      // Verify TRADE_SUCCESS was NOT called (only in-progress and partial success)
      const tradeSuccessCall = mockReplacePerpsToastByKey.mock.calls.find(
        ([arg]: [{ key: string }]) => arg.key === 'perpsToastTradeSuccess',
      );
      expect(tradeSuccessCall).toBeUndefined();
    });

    it('includes PnL subtitle on partial close when computable', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        const successCall = mockReplacePerpsToastByKey.mock.calls.find(
          ([arg]: [{ key: string }]) =>
            arg.key === 'perpsToastPartialCloseSuccess',
        );
        expect(successCall).toBeDefined();
        expect(successCall[0].description).toBeDefined();
      });
    });

    it('reports an already-closed position and refreshes positions', async () => {
      mockRefreshPositions.mockResolvedValue(undefined);
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'POSITION_NOT_FOUND',
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastPositionAlreadyClosed',
        });
      });
      expect(mockRefreshPositions).toHaveBeenCalledTimes(1);
      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({ key: 'perpsToastCloseFailed' }),
      );
    });

    it('emits close failed toast on full close background failure', async () => {
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'Insufficient balance',
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastCloseFailed',
          description: tEn('perpsInsufficientBalance'),
        });
      });
    });

    it('emits partial close failed toast with active-position subtitle', async () => {
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'Insufficient balance',
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastPartialCloseFailed',
          description: 'Your position is still active',
        });
      });
    });

    it('explains IOC cancellation on a full market close', async () => {
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'IOC_CANCEL',
        errorCode: 'IOC_CANCEL',
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastCloseFailed',
          description: tEn('perpsIocCancel', ['3']),
        });
      });
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsClosePosition',
        [
          expect.objectContaining({
            maxSlippageBps: 300,
            trackingData: expect.objectContaining({
              maxSlippageBps: 300,
              maxSlippageSource: 'default',
            }),
          }),
        ],
      );
    });

    it('explains a thrown IOC cancellation using the close tolerance', async () => {
      mockSubmitRequestToBackground.mockRejectedValue(
        Object.assign(new Error('IOC_CANCEL'), { code: 'IOC_CANCEL' }),
      );

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastCloseFailed',
          description: tEn('perpsIocCancel', ['3']),
        });
      });
    });

    it('explains structured price movement on a partial market close', async () => {
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'Price moved too much',
        errorCode: 'PRICE_MOVED',
        errorDetails: {
          code: 'PRICE_MOVED',
          priceDeltaBps: 336,
          maxSlippageBps: 300,
          expectedPrice: 788.71,
          currentPrice: 815.22,
        },
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });
      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastPartialCloseFailed',
          description: tEn('perpsPriceMoved', ['3.36', '3']),
        });
      });
    });

    it('emits localized min-notional failure description for full-close ORDER_SIZE_MIN', async () => {
      mockSubmitRequestToBackground.mockRejectedValue(
        new Error('ORDER_SIZE_MIN'),
      );

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
          expect.objectContaining({
            key: 'perpsToastCloseFailed',
            description: expect.stringContaining(PARTIAL_MIN_NOTIONAL_MESSAGE),
          }),
        );
      });
    });

    it('emits active-position subtitle for partial-close ORDER_SIZE_MIN', async () => {
      mockSubmitRequestToBackground.mockRejectedValue(
        new Error('ORDER_SIZE_MIN'),
      );

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastPartialCloseFailed',
          description: 'Your position is still active',
        });
      });
    });
  });

  describe('partial close below minimum USD notional', () => {
    it('disables submit when partial notional is just under $10 even if rounded to cents it would be $10', async () => {
      const positionOneUnit = {
        ...basePosition,
        size: '1',
      };

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={positionOneUnit}
          currentPrice={19.992}
        />,
        mockStore,
      );

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '50' } });

      await waitFor(() => {
        const warningMessage = screen.getByText(PARTIAL_MIN_NOTIONAL_MESSAGE);
        expect(warningMessage).toBeInTheDocument();
        expect(warningMessage).not.toHaveTextContent(/slider|slide/u);
        expect(
          screen.getByTestId('perps-close-position-modal-submit'),
        ).toBeDisabled();
      });
    });

    it('disables submit and shows warning when partial notional is under $10', async () => {
      const smallPosition = {
        ...basePosition,
        size: '0.01',
      };

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={smallPosition}
          currentPrice={500}
        />,
        mockStore,
      );

      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).not.toBeDisabled();

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      await waitFor(() => {
        const warningMessage = screen.getByText(PARTIAL_MIN_NOTIONAL_MESSAGE);
        expect(warningMessage).toBeInTheDocument();
        expect(warningMessage).not.toHaveTextContent(/slider|slide/u);
        expect(
          screen.getByTestId('perps-close-position-modal-submit'),
        ).toBeDisabled();
      });
    });
  });

  describe('close limit orders', () => {
    const enterLimitPrice = (price: string) => {
      fireEvent.click(screen.getByTestId('order-type-limit'));
      const container = screen.getByTestId('limit-price-input');
      const input = container.querySelector('input');
      expect(input).not.toBeNull();
      fireEvent.change(input as HTMLInputElement, {
        target: { value: price },
      });
    };

    const submitLimitClose = async ({ partial }: { partial: boolean }) => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );
      enterLimitPrice('3000');
      if (partial) {
        const slider = within(
          screen.getByTestId('close-amount-slider-pct-100'),
        ).getByRole('slider');
        fireEvent.change(slider, { target: { value: '50' } });
      }
      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalled();
      });
      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledTimes(2);
      });
    };

    it('keeps the existing market-only UI when the flag is disabled', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      expect(screen.queryByTestId('order-type-toggle')).not.toBeInTheDocument();
      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();
      expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith(
        expect.objectContaining({
          orderType: 'market',
          isMaker: false,
        }),
      );
    });

    it('defaults to Market and exposes Limit when the flag is enabled', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );

      expect(screen.getByTestId('order-type-toggle')).toBeInTheDocument();
      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('order-type-limit'));

      const input = screen
        .getByTestId('limit-price-input')
        .querySelector('input');
      expect(input).toHaveFocus();
      expect(
        screen.queryByText(tEn('perpsCloseLimitPriceRequired')),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('limit-price-liquidation-warning'),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });

    it('keeps the required price error hidden when the empty input is blurred', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );

      fireEvent.click(screen.getByTestId('order-type-limit'));
      const input = screen
        .getByTestId('limit-price-input')
        .querySelector('input');
      expect(input).not.toBeNull();
      fireEvent.blur(input as HTMLInputElement);

      expect(
        screen.queryByText(tEn('perpsCloseLimitPriceRequired')),
      ).not.toBeInTheDocument();
    });

    it('accepts a valid price without showing the required price error', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('3000');

      expect(
        screen.queryByText(tEn('perpsCloseLimitPriceRequired')),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('limit-price-liquidation-warning'),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeEnabled();
    });

    it('shows the required price error for a non-empty invalid price', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('0');

      expect(
        screen.getByText(tEn('perpsCloseLimitPriceRequired')),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });

    it('passes the opposite position direction to the warning behavior', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('2800');

      expect(
        screen.getByText(tEn('perpsLimitPriceBelowCurrentPrice')),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeEnabled();
    });

    it('warns above market when closing a short', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={mockPositions[1]}
          currentPrice={45000}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('46000');

      expect(
        screen.getByText(tEn('perpsLimitPriceAboveCurrentPrice')),
      ).toBeInTheDocument();
    });

    it('clears the limit price and restores market fees when Market is selected', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );
      enterLimitPrice('3000');

      fireEvent.click(screen.getByTestId('order-type-market'));

      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();
      expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith(
        expect.objectContaining({
          orderType: 'market',
          isMaker: false,
        }),
      );
    });

    it('submits an exact full limit request without market-only fields', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
          sizeDecimals={4}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('3000.25');
      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              symbol: basePosition.symbol,
              orderType: 'limit',
              price: '3000.25',
              position: basePosition,
            }),
          ],
        );
      });
      const params = mockSubmitRequestToBackground.mock.calls.find(
        ([method]) => method === 'perpsClosePosition',
      )?.[1][0];
      expect(params).not.toHaveProperty('size');
      expect(params).not.toHaveProperty('currentPrice');
      expect(params).not.toHaveProperty('usdAmount');
      expect(params).not.toHaveProperty('priceAtCalculation');
      expect(params).not.toHaveProperty('maxSlippageBps');
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'perpsToastOrderPlaced' }),
      );
      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({ key: 'perpsToastTradeSuccess' }),
      );
    });

    it('submits a formatted partial size for limit closes', async () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
          sizeDecimals={4}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('3000');
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '50' } });
      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              orderType: 'limit',
              price: '3000',
              size: '1.2500',
            }),
          ],
        );
      });
    });

    it('shows a placement failure for a rejected full limit close', async () => {
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'limit_order_failed',
      });

      await submitLimitClose({ partial: false });

      expect(mockReplacePerpsToastByKey).toHaveBeenNthCalledWith(2, {
        key: 'perpsToastLimitCloseFailed',
        description: tEn('perpsToastPositionStillActive'),
      });
      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({ key: 'perpsToastCloseFailed' }),
      );
    });

    it('shows a placement failure for a rejected partial limit close', async () => {
      mockSubmitRequestToBackground.mockResolvedValue({
        success: false,
        error: 'limit_order_failed',
      });

      await submitLimitClose({ partial: true });

      expect(mockReplacePerpsToastByKey).toHaveBeenNthCalledWith(2, {
        key: 'perpsToastPartialLimitCloseFailed',
        description: tEn('perpsToastPositionStillActive'),
      });
      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({ key: 'perpsToastPartialCloseFailed' }),
      );
    });

    it('shows one placement failure when a full limit close throws', async () => {
      mockSubmitRequestToBackground.mockRejectedValue(
        new Error('network error'),
      );

      await submitLimitClose({ partial: false });

      expect(mockReplacePerpsToastByKey).toHaveBeenNthCalledWith(2, {
        key: 'perpsToastLimitCloseFailed',
        description: tEn('perpsToastPositionStillActive'),
      });
    });

    it('shows one placement failure when a partial limit close throws', async () => {
      mockSubmitRequestToBackground.mockRejectedValue(
        new Error('network error'),
      );

      await submitLimitClose({ partial: true });

      expect(mockReplacePerpsToastByKey).toHaveBeenNthCalledWith(2, {
        key: 'perpsToastPartialLimitCloseFailed',
        description: tEn('perpsToastPositionStillActive'),
      });
    });

    it('uses limit price for partial minimum notional validation', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={{ ...basePosition, size: '1' }}
          currentPrice={100}
          markPrice={100}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('5');
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '50' } });

      expect(
        screen.getByText(PARTIAL_MIN_NOTIONAL_MESSAGE),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });

    it('shows oracle deviation errors and revalidates live mark prices', () => {
      const store = createCloseLimitEnabledStore();
      const { rerender } = renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
        />,
        store,
      );

      enterLimitPrice('3000');
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeEnabled();

      rerender(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={100000}
        />,
      );

      expect(
        screen.getByText(tEn('perpsCloseLimitPriceOutsideOracleBand')),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });

    it('shows price unavailable when no valid limit reference price exists', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={NaN}
          markPrice={NaN}
          midPrice={NaN}
        />,
        createCloseLimitEnabledStore(),
      );

      enterLimitPrice('3000');

      expect(
        screen.getByText(tEn('perpsClosePriceUnavailable')),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(tEn('perpsCloseLimitPriceOutsideOracleBand')),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });

    it('forces Market behavior when the flag is disabled mid-session', async () => {
      const store = createCloseLimitEnabledStore();
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
        />,
        store,
      );
      enterLimitPrice('3000');

      const currentState = store.getState();
      await act(async () => {
        store.dispatch({
          type: 'UPDATE_METAMASK_STATE',
          value: {
            ...currentState.metamask,
            remoteFeatureFlags: {
              ...currentState.metamask.remoteFeatureFlags,
              perpsClosePositionLimitOrderEnabled: false,
            },
          },
        });
      });

      await waitFor(() => {
        expect(
          screen.queryByTestId('order-type-toggle'),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByTestId('limit-price-input'),
        ).not.toBeInTheDocument();
      });
      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [
            expect.objectContaining({
              orderType: 'market',
              currentPrice: 2900,
            }),
          ],
        );
      });
    });

    it('recalculates long and short limit PnL and margin', () => {
      const store = createCloseLimitEnabledStore();
      const { unmount } = renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
        />,
        store,
      );
      enterLimitPrice('3200');
      expect(
        screen.getByTestId('perps-close-summary-margin-value'),
      ).toHaveTextContent('$2,875');
      expect(screen.getByText('+$875.00')).toBeInTheDocument();
      unmount();

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={mockPositions[1]}
          currentPrice={45000}
          markPrice={45000}
        />,
        createCloseLimitEnabledStore(),
      );
      enterLimitPrice('46000');
      // Cross margin is returned as reported (1,500) with the limit PnL (-500);
      // the unrealized PnL is not taken out of it.
      expect(
        screen.getByTestId('perps-close-summary-margin-value'),
      ).toHaveTextContent('$1,000');
      expect(screen.getByText('-$500.00')).toBeInTheDocument();
    });

    it('calculates losing long and profitable short limit PnL', () => {
      const { unmount } = renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );
      enterLimitPrice('2800');
      expect(screen.getByText('-$125.00')).toBeInTheDocument();
      unmount();

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={mockPositions[1]}
          currentPrice={45000}
          markPrice={45000}
        />,
        createCloseLimitEnabledStore(),
      );
      enterLimitPrice('44000');
      expect(screen.getByText('+$500.00')).toBeInTheDocument();
    });

    it('applies the close fraction to limit PnL, margin, fees, and receive', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );
      enterLimitPrice('3200');
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '50' } });

      expect(
        screen.getByTestId('perps-close-summary-margin-value'),
      ).toHaveTextContent('$1,437.5');
      expect(screen.getByText('+$437.50')).toBeInTheDocument();

      const parseUsd = (element: HTMLElement) =>
        Number.parseFloat(element.textContent?.replace(/[^0-9.]/gu, '') ?? '0');
      const marginValue = parseUsd(
        screen.getByTestId('perps-close-summary-margin-value'),
      );
      const feesValue = parseUsd(
        screen.getByTestId('perps-close-summary-fees-value'),
      );
      const receiveValue = parseUsd(
        screen.getByTestId('perps-close-summary-receive-value'),
      );
      expect(receiveValue).toBeCloseTo(marginValue - feesValue, 2);
    });

    it('quotes the selected close notional while limit price and fraction change', () => {
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
          markPrice={2900}
        />,
        createCloseLimitEnabledStore(),
      );
      enterLimitPrice('3200');
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '50' } });

      expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
        symbol: basePosition.symbol,
        orderType: 'limit',
        isMaker: true,
        amount: '4000',
      });
      expect(
        mockUsePerpsOrderFees.mock.calls.every(([options]) =>
          Object.hasOwn(options, 'amount'),
        ),
      ).toBe(true);
    });
  });

  describe('geo-blocking', () => {
    it('shows geo-block modal instead of closing when user is not eligible', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const submitButton = screen.getByTestId(
        'perps-close-position-modal-submit',
      );
      expect(submitButton).toBeEnabled();

      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
      });
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();
    });
  });

  describe('receive amount calculation', () => {
    it('computes "You\'ll receive" as margin with PnL at the close price minus fees', () => {
      // Core's estimateCloseReceive: isolated Hyperliquid marginUsed holds the
      // unrealized PnL, so it is taken out and the PnL at the live close price
      // added back. The three displayed rows add up.
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      const parseUsd = (el: HTMLElement) =>
        parseFloat(el.textContent?.replace(/[^0-9.]/gu, '') ?? '0');

      const marginValue = parseUsd(
        screen.getByTestId('perps-close-summary-margin-value'),
      );
      const feesValue = parseUsd(
        screen.getByTestId('perps-close-summary-fees-value'),
      );
      const receiveValue = parseUsd(
        screen.getByTestId('perps-close-summary-receive-value'),
      );

      // displayed margin − displayed fees must equal displayed receive (additive breakdown)
      expect(receiveValue).toBeCloseTo(marginValue - feesValue, 2);
      // basePosition: marginUsed 2375 less unrealizedPnl 375, plus the PnL at
      // 2900 on 2.5 ETH entered at 2850: 2000 + 125.
      expect(marginValue).toBe(2125);
    });
  });

  describe('MetaMask fee discount', () => {
    it('does not show discounted fee when no discount is active', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.00145,
        undiscountedFeeRate: 0.00145,
        isLoading: false,
        metamaskFeeRateDiscountPercentage: undefined,
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      expect(
        screen.queryByTestId('perps-close-summary-fees-value-original'),
      ).not.toBeInTheDocument();
    });

    it('shows strikethrough original and discounted fee when a discount is active', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.00045 + 0.0005, // protocol + half-off builder (discounted)
        undiscountedFeeRate: 0.00145, // protocol + full builder
        isLoading: false,
        metamaskFeeRateDiscountPercentage: 50,
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      expect(
        screen.getByTestId('perps-close-summary-fees-value-original'),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-summary-fees-value'),
      ).toBeInTheDocument();
    });

    it('does not show discounted fee while feeRate is unavailable', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: undefined,
        undiscountedFeeRate: undefined,
        isLoading: true,
        metamaskFeeRateDiscountPercentage: 50,
      });

      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={basePosition}
          currentPrice={2900}
        />,
        mockStore,
      );

      expect(
        screen.queryByTestId('perps-close-summary-fees-value-original'),
      ).not.toBeInTheDocument();
    });
  });

  // Reference rows from Core's estimateCloseReceive (@metamask/perps-controller
  // 22.3.0) at a 0.145% fee rate unless stated.
  describe('Core close figures', () => {
    const renderClose = (
      position: Parameters<typeof ClosePositionModal>[0]['position'],
      currentPrice: number,
    ) =>
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={position}
          currentPrice={currentPrice}
          sizeDecimals={4}
        />,
        mockStore,
      );

    const rows = () => ({
      margin: screen.getByTestId('perps-close-summary-margin-value')
        .textContent,
      pnl: screen.queryByTestId('perps-close-summary-pnl-value')?.textContent,
      fees: screen.getByTestId('perps-close-summary-fees-value').textContent,
      receive: screen.getByTestId('perps-close-summary-receive-value')
        .textContent,
    });

    it('closes an isolated gain at the live price', () => {
      renderClose(basePosition, 2900);

      expect(rows()).toStrictEqual({
        margin: '$2,125',
        pnl: '+$125.00',
        fees: '$10.51',
        receive: '$2,114.49',
      });
    });

    it('keeps the PnL in a cross loss instead of taking it out of the margin', () => {
      renderClose(mockPositions[1], 45500);

      expect(rows()).toStrictEqual({
        margin: '$1,250',
        pnl: '-$250.00',
        fees: '$32.99',
        receive: '$1,217.01',
      });
    });

    it('adds the PnL of a cross gain to the margin', () => {
      renderClose(mockPositions[1], 44000);

      expect(rows()).toStrictEqual({
        margin: '$2,000',
        pnl: '+$500.00',
        fees: '$31.90',
        receive: '$1,968.10',
      });
    });

    it('scales margin, PnL and fee to a partial close', () => {
      renderClose(basePosition, 2900);
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');

      fireEvent.change(slider, { target: { value: '50' } });

      expect(rows()).toStrictEqual({
        margin: '$1,062.50',
        pnl: '+$62.50',
        fees: '$5.26',
        receive: '$1,057.24',
      });
    });

    it('quotes the partial size the order submits, not the off-grid slider size', async () => {
      // 50% of 0.03 is 0.015, but a 2-decimal market submits 0.01.
      renderWithProvider(
        <ClosePositionModal
          isOpen
          onClose={jest.fn()}
          position={{
            ...basePosition,
            size: '0.03',
            positionValue: '85.50',
            unrealizedPnl: '0',
            marginUsed: '28.50',
          }}
          currentPrice={2900}
          sizeDecimals={2}
        />,
        mockStore,
      );
      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');

      fireEvent.change(slider, { target: { value: '50' } });

      expect(rows()).toStrictEqual({
        margin: '$10',
        pnl: '+$0.50',
        fees: '$0.04',
        receive: '$9.96',
      });

      fireEvent.click(screen.getByTestId('perps-close-position-modal-submit'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePosition',
          [expect.objectContaining({ size: '0.01' })],
        );
      });
    });

    it('charges the discounted fee rate and strikes through the original', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.000725,
        undiscountedFeeRate: 0.00145,
        isLoading: false,
        metamaskFeeRateDiscountPercentage: 50,
      });

      renderClose(basePosition, 2900);

      expect(rows().fees).toBe('$5.26');
      expect(rows().receive).toBe('$2,119.74');
      expect(
        screen.getByTestId('perps-close-summary-fees-value-original'),
      ).toHaveTextContent('$10.51');
    });

    it('rounds half away from zero as Core does', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0,
        undiscountedFeeRate: 0,
        isLoading: false,
        metamaskFeeRateDiscountPercentage: undefined,
      });

      renderClose(
        {
          ...mockPositions[1],
          size: '1',
          entryPrice: '100',
          marginUsed: '1.005',
          unrealizedPnl: '0',
        },
        100,
      );

      expect(rows().margin).toBe('$1.01');
      expect(rows().receive).toBe('$1.01');
    });

    it('shows a signed receive when the loss exceeds the margin', () => {
      renderClose(
        {
          ...mockPositions[1],
          size: '1',
          entryPrice: '100',
          marginUsed: '10',
          unrealizedPnl: '-15',
        },
        80,
      );

      expect(rows().receive).toBe('-$10.12');
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });

    it('shows fee and receive as unavailable until the fee rate is quoted', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: undefined,
        undiscountedFeeRate: undefined,
        isLoading: true,
        metamaskFeeRateDiscountPercentage: undefined,
      });

      renderClose(basePosition, 2900);

      expect(rows()).toStrictEqual({
        margin: '$2,125',
        pnl: '+$125.00',
        fees: '--',
        receive: '--',
      });
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });
  });
});
