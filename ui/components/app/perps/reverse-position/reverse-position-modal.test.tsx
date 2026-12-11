import { it } from '@jest/globals';
import React from 'react';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import configureStore from '../../../../store/store';
import mockState from '../../../../../test/data/mock-state.json';
import { enLocale as messages } from '../../../../../test/lib/i18n-helpers';
import { mockPositions } from '../mocks';
import { ReversePositionModal } from './reverse-position-modal';

// Mobile test convention: mock the Compliance barrel so the gate hook never runs
// (and never reaches the now-strict AccessRestrictedProvider context throw). The
// default gate is a passthrough; the blocked case is simulated per-test below.
const mockComplianceGate = jest.fn(async (action: () => unknown) => action());
jest.mock('../../compliance', () => ({
  useComplianceGate: () => ({
    gate: mockComplianceGate,
    isComplianceEnabled: false,
    isBlocked: false,
    checkCompliance: jest.fn(),
  }),
  useSelectedAccountComplianceGate: () => ({
    gate: mockComplianceGate,
    isComplianceEnabled: false,
    isBlocked: false,
    checkCompliance: jest.fn(),
  }),
}));

const mockUsePerpsOrderFees = jest.fn();
const mockUsePerpsEligibility = jest.fn(() => ({ isEligible: true }));
const mockTrack = jest.fn();

jest.mock('../../../../hooks/perps/usePerpsOrderFees', () => ({
  usePerpsOrderFees: (options: Record<string, unknown>) =>
    mockUsePerpsOrderFees(options),
}));

jest.mock('../../../../hooks/perps', () => ({
  usePerpsEligibility: () => mockUsePerpsEligibility(),
  usePerpsEventTracking: () => ({ track: mockTrack }),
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

jest.mock('../../../../hooks/useFormatters', () => ({
  useFormatters: () => ({
    formatCurrencyWithMinThreshold: (value: number, _currency: string) =>
      `$${value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
  }),
}));

jest.mock('../../../../../shared/lib/perps-formatters', () => ({
  formatPerpsFiat: (value: number) =>
    `$${Number(value).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
  PRICE_RANGES_MINIMAL_VIEW: [],
  formatPositionSize: (value: number, decimals?: number) =>
    Number(value).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: decimals ?? 4,
    }),
}));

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
    RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
    SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
    NETWORK_ERROR: 'NETWORK_ERROR',
  },
}));

const mockSubmitRequestToBackground = jest.fn();
const mockGetPerpsStreamManager = jest.fn();
const mockReplacePerpsToastByKey = jest.fn();

jest.mock('../../../../store/background-connection', () => ({
  submitRequestToBackground: (...args: unknown[]) =>
    mockSubmitRequestToBackground(...args),
}));

jest.mock('../../rewards/MembershipVipBadge', () => ({
  MembershipVipBadge: () => null,
}));

const mockUseVipTier = jest.fn<number | null, []>(() => null);
jest.mock('../../../../hooks/rewards/useVipTier', () => ({
  useVipTier: () => mockUseVipTier(),
}));

jest.mock('../../../../providers/perps', () => ({
  getPerpsStreamManager: () => mockGetPerpsStreamManager(),
}));

jest.mock('../perps-toast', () => ({
  PERPS_TOAST_KEYS: {
    REVERSE_FAILED: 'perpsToastReverseFailed',
    REVERSE_IN_PROGRESS: 'perpsToastReverseInProgress',
    REVERSE_SUCCESS: 'perpsToastReverseSuccess',
  },
  usePerpsToast: () => ({
    replacePerpsToastByKey: mockReplacePerpsToastByKey,
  }),
}));

const mockStore = configureStore({
  metamask: {
    ...mockState.metamask,
  },
});
const longPosition = mockPositions[0];
const shortPosition = mockPositions[1];

const defaultProps = {
  isOpen: true,
  onClose: jest.fn(),
  position: longPosition,
  currentPrice: 2900,
  sizeDecimals: 3,
};

describe('ReversePositionModal', () => {
  it('quotes both closing and reopening exposure at the controller position value', () => {
    const { rerender } = renderWithProvider(
      <ReversePositionModal {...defaultProps} />,
      mockStore,
    );
    expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'ETH',
      orderType: 'market',
      amount: '14250',
    });
    rerender(<ReversePositionModal {...defaultProps} currentPrice={3000} />);
    expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'ETH',
      orderType: 'market',
      amount: '14250',
    });
    rerender(
      <ReversePositionModal
        {...defaultProps}
        position={{ ...longPosition, positionValue: '7500' }}
        currentPrice={3000}
      />,
    );
    expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
      symbol: 'ETH',
      orderType: 'market',
      amount: '15000',
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePerpsEligibility.mockReturnValue({ isEligible: true });
    mockUseVipTier.mockReturnValue(null);
    mockUsePerpsOrderFees.mockReturnValue({
      feeRate: 0.0001,
      metamaskFeeRate: 0.00005,
      protocolFeeRate: 0.00005,
      undiscountedFeeRate: 0.0001,
      isLoading: false,
      hasError: false,
    });
    mockSubmitRequestToBackground.mockImplementation((method: string) => {
      if (method === 'perpsFlipPosition') {
        return Promise.resolve({ success: true });
      }
      if (method === 'perpsGetPositions') {
        return Promise.resolve(mockPositions);
      }
      return Promise.resolve(undefined);
    });
    mockGetPerpsStreamManager.mockReturnValue({
      pushPositionsWithOverrides: jest.fn(),
    });
  });

  describe('rendering', () => {
    it.each(['', '   ', '.', '7125 USD', 'Infinity'])(
      'keeps malformed live value %p unavailable and recovers on a valid update',
      (positionValue) => {
        const { rerender } = renderWithProvider(
          <ReversePositionModal
            {...defaultProps}
            position={{ ...longPosition, positionValue }}
          />,
          mockStore,
        );

        expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
          '--',
        );
        expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
          symbol: 'ETH',
          orderType: 'market',
          amount: undefined,
        });
        expect(
          screen.queryByTestId('perps-reverse-fee-value-original'),
        ).not.toBeInTheDocument();
        const submit = screen.getByTestId('perps-reverse-position-modal-save');
        expect(submit).toBeDisabled();
        expect(
          screen.getByTestId('perps-reverse-position-modal-cancel'),
        ).toBeEnabled();
        fireEvent.click(submit);
        expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();

        rerender(<ReversePositionModal {...defaultProps} />);

        expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
          '$1.43',
        );
        expect(submit).toBeEnabled();
        expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
          symbol: 'ETH',
          orderType: 'market',
          amount: '14250',
        });
      },
    );

    it('preserves a genuine zero live position value', () => {
      renderWithProvider(
        <ReversePositionModal
          {...defaultProps}
          position={{ ...longPosition, positionValue: '0' }}
        />,
        mockStore,
      );

      expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
        '$0.00',
      );
      expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
        symbol: 'ETH',
        orderType: 'market',
        amount: '0',
      });
    });

    it('renders the modal with header', () => {
      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(
        screen.getByText(messages.perpsReversePosition.message),
      ).toBeInTheDocument();
    });

    it('shows Direction, Est. size, and Fees rows', () => {
      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(
        screen.getByText(messages.perpsDirection.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsEstSize.message),
      ).toBeInTheDocument();
      expect(screen.getByText(messages.perpsFees.message)).toBeInTheDocument();
    });

    it('shows Cancel and Confirm buttons', () => {
      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(
        screen.getByTestId('perps-reverse-position-modal-cancel'),
      ).toBeInTheDocument();
      const submitButton = screen.getByTestId(
        'perps-reverse-position-modal-save',
      );
      expect(submitButton).toBeInTheDocument();
      expect(submitButton).toHaveTextContent(messages.confirm.message);
    });

    it('shows computed estimated fee', () => {
      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
        '$1.43',
      );
    });

    it('hides the previous quote when position size changes while its replacement is pending', () => {
      const { rerender } = renderWithProvider(
        <ReversePositionModal {...defaultProps} />,
        mockStore,
      );
      expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
        '$1.43',
      );
      const updatedPosition = {
        ...longPosition,
        size: '5',
        positionValue: '15000',
      };
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.0001,
        undiscountedFeeRate: 0.0002,
        metamaskFeeRateDiscountPercentage: 50,
        isLoading: true,
        hasError: false,
      });
      rerender(
        <ReversePositionModal {...defaultProps} position={updatedPosition} />,
      );
      expect(
        screen.getByTestId('perps-reverse-est-size-value'),
      ).toHaveTextContent('5 ETH');
      expect(mockUsePerpsOrderFees).toHaveBeenLastCalledWith({
        symbol: 'ETH',
        orderType: 'market',
        amount: '30000',
      });
      expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
        '--',
      );
      expect(
        screen.queryByTestId('perps-reverse-fee-value-original'),
      ).not.toBeInTheDocument();
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.0003,
        undiscountedFeeRate: 0.0003,
        isLoading: false,
        hasError: false,
      });
      rerender(
        <ReversePositionModal {...defaultProps} position={updatedPosition} />,
      );
      expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
        '$9.00',
      );
    });

    it('shows fee placeholder while fees are unavailable', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: undefined,
        undiscountedFeeRate: undefined,
        isLoading: true,
        hasError: false,
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
        '--',
      );
    });

    it('shows fee placeholder when fee lookup fails', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: undefined,
        undiscountedFeeRate: undefined,
        isLoading: false,
        hasError: true,
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(screen.getByTestId('perps-reverse-fee-value')).toHaveTextContent(
        '--',
      );
    });

    it('does not show discounted fee while the fee placeholder is shown', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: undefined,
        undiscountedFeeRate: 0.0002,
        isLoading: true,
        hasError: false,
        metamaskFeeRateDiscountPercentage: 50,
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(
        screen.queryByTestId('perps-reverse-fee-value-original'),
      ).not.toBeInTheDocument();
    });

    it('shows strikethrough original and discounted fee when fees are available', () => {
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.0001,
        metamaskFeeRate: 0.00005,
        protocolFeeRate: 0.00005,
        undiscountedFeeRate: 0.0002,
        isLoading: false,
        hasError: false,
        metamaskFeeRateDiscountPercentage: 50,
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(
        screen.getByTestId('perps-reverse-fee-value-original'),
      ).toBeInTheDocument();
      expect(screen.getByTestId('perps-reverse-fee-value')).toBeInTheDocument();
    });
  });

  describe('long position', () => {
    it('displays Long → Short direction label', () => {
      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      const directionLabel = `${messages.perpsLong.message} → ${messages.perpsShort.message}`;
      expect(screen.getByText(directionLabel)).toBeInTheDocument();
    });

    it('displays correct estimated size', () => {
      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      expect(screen.getByText('2.5 ETH')).toBeInTheDocument();
    });

    it('strips the DEX prefix from a HIP-3 market symbol in the estimated size label', () => {
      const hip3Position = { ...longPosition, symbol: 'xyz:TSLA' };

      renderWithProvider(
        <ReversePositionModal {...defaultProps} position={hip3Position} />,
        mockStore,
      );

      expect(
        screen.getByTestId('perps-reverse-est-size-value'),
      ).toHaveTextContent('2.5 TSLA');
      expect(screen.queryByText(/xyz:/u)).not.toBeInTheDocument();
    });
  });

  describe('short position', () => {
    it('displays Short → Long direction label', () => {
      renderWithProvider(
        <ReversePositionModal
          {...defaultProps}
          position={shortPosition}
          currentPrice={45000}
        />,
        mockStore,
      );

      const directionLabel = `${messages.perpsShort.message} → ${messages.perpsLong.message}`;
      expect(screen.getByText(directionLabel)).toBeInTheDocument();
    });

    it('displays correct estimated size for short', () => {
      renderWithProvider(
        <ReversePositionModal
          {...defaultProps}
          position={shortPosition}
          currentPrice={45000}
        />,
        mockStore,
      );

      expect(screen.getByText('0.5 BTC')).toBeInTheDocument();
    });
  });

  describe('successful save', () => {
    it('does not call perpsFlipPosition when the selected wallet is compliance blocked', async () => {
      // Simulate a blocked wallet: the gate short-circuits and never runs the
      // wrapped flip action. The real compliance check + access-restricted modal
      // are covered in useComplianceGate.test.tsx and
      // access-restricted-context.test.tsx.
      mockComplianceGate.mockImplementationOnce(async () => undefined);

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => expect(mockComplianceGate).toHaveBeenCalled());
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsFlipPosition',
        expect.anything(),
      );
    });

    it('calls perpsFlipPosition once with symbol and position payload', async () => {
      const onClose = jest.fn();

      renderWithProvider(
        <ReversePositionModal {...defaultProps} onClose={onClose} />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsFlipPosition',
          [
            expect.objectContaining({
              symbol: 'ETH',
              position: expect.objectContaining({
                symbol: 'ETH',
                size: '2.5',
                leverage: expect.objectContaining({ value: 3 }),
              }),
              trackingData: expect.objectContaining({
                totalFee: expect.any(Number),
                metamaskFee: 0.7125,
                marketPrice: 2900,
                hlFeeRate: 0.00005,
              }),
            }),
          ],
        );
      });

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsClosePosition',
        expect.anything(),
      );
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );

      await waitFor(() => {
        expect(onClose).toHaveBeenCalled();
      });
    });

    it('refreshes positions via stream manager after success', async () => {
      const pushPositionsWithOverrides = jest.fn();
      mockGetPerpsStreamManager.mockReturnValue({
        pushPositionsWithOverrides,
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(pushPositionsWithOverrides).toHaveBeenCalledWith(mockPositions);
      });
    });

    it('includes vipTier and vipDiscount in trackingData when VIP tier is active', async () => {
      mockUseVipTier.mockReturnValue(2);
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.0001,
        protocolFeeRate: 0.00005,
        undiscountedFeeRate: 0.0002,
        isLoading: false,
        hasError: false,
        metamaskFeeRateDiscountPercentage: 50,
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsFlipPosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                totalFee: expect.any(Number),
                marketPrice: 2900,
                vipTier: 2,
                vipDiscount: 50,
                hlFeeRate: 0.00005,
              }),
            }),
          ],
        );
      });
    });

    it('omits vipDiscount when the discount source is a subscription', async () => {
      mockUseVipTier.mockReturnValue(2);
      mockUsePerpsOrderFees.mockReturnValue({
        feeRate: 0.0001,
        protocolFeeRate: 0.00005,
        undiscountedFeeRate: 0.0002,
        isLoading: false,
        hasError: false,
        metamaskFeeRateDiscountPercentage: 50,
        feeResult: { feeSource: 'subscription' },
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsFlipPosition',
          [
            expect.objectContaining({
              trackingData: expect.objectContaining({
                vipTier: 2,
              }),
            }),
          ],
        );
      });
      const trackingData = mockSubmitRequestToBackground.mock.calls[0][1][0]
        .trackingData as Record<string, unknown>;
      expect(trackingData).not.toHaveProperty('vipDiscount');
      expect(trackingData).not.toHaveProperty('feeSource');
    });

    it('calls flip with short position when reversing a short', async () => {
      renderWithProvider(
        <ReversePositionModal
          {...defaultProps}
          position={shortPosition}
          currentPrice={45000}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsFlipPosition',
          [
            expect.objectContaining({
              symbol: 'BTC',
              position: expect.objectContaining({
                symbol: 'BTC',
                size: '-0.5',
                leverage: expect.objectContaining({ value: 15 }),
              }),
              trackingData: expect.objectContaining({
                totalFee: expect.any(Number),
                marketPrice: 45000,
                hlFeeRate: 0.00005,
              }),
            }),
          ],
        );
      });
    });
  });

  describe('flip fails', () => {
    it('displays error when perpsFlipPosition returns failure', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsFlipPosition') {
          return Promise.resolve({
            success: false,
            error: 'Insufficient margin',
          });
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(
          screen.getByText(messages.perpsInsufficientMargin.message),
        ).toBeInTheDocument();
      });
      // Controller terminal failure — UI only; no duplicate client PerpsError.
      expect(
        mockTrack.mock.calls.some(([event]) => event === 'Perp Error'),
      ).toBe(false);
    });

    it('does not call perpsClosePosition or perpsPlaceOrder when flip fails', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsFlipPosition') {
          return Promise.resolve({ success: false, error: 'fail' });
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(
          screen.getByText("We couldn't load this page."),
        ).toBeInTheDocument();
      });

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsClosePosition',
        expect.anything(),
      );
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );
    });

    it('does not call onClose when flip fails', async () => {
      const onClose = jest.fn();
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsFlipPosition') {
          return Promise.resolve({ success: false, error: 'fail' });
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(
        <ReversePositionModal {...defaultProps} onClose={onClose} />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(
          screen.getByText("We couldn't load this page."),
        ).toBeInTheDocument();
      });
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe('exception handling', () => {
    it('shows error when submitRequestToBackground throws', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsFlipPosition') {
          return Promise.reject(new Error('Network error'));
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(
          screen.getByText(messages.perpsNetworkError.message),
        ).toBeInTheDocument();
      });
      // Transport throws never reach controller pipeline — keep client PerpsError.
      expect(
        mockTrack.mock.calls.some(([event]) => event === 'Perp Error'),
      ).toBe(true);
    });
  });

  describe('toast emission', () => {
    it('emits reverse in-progress toast on submit', () => {
      mockSubmitRequestToBackground.mockImplementation(
        () => new Promise(() => undefined),
      );

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastReverseInProgress',
      });
    });

    it('emits reverse success toast after successful flip + refresh', async () => {
      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastReverseSuccess',
        });
      });
    });

    it('emits reverse failed toast on returned failure', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsFlipPosition') {
          return Promise.resolve({
            success: false,
            error: 'Insufficient margin',
          });
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastReverseFailed',
          description: 'Insufficient margin to place this order.',
        });
      });
    });

    it('emits reverse failed toast on thrown exception', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsFlipPosition') {
          return Promise.reject(new Error('Network error'));
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastReverseFailed',
          description: 'A network error occurred. Please try again.',
        });
      });
    });
  });

  describe('cancel', () => {
    it('calls onClose when cancel button is clicked', () => {
      const onClose = jest.fn();

      renderWithProvider(
        <ReversePositionModal {...defaultProps} onClose={onClose} />,
        mockStore,
      );

      fireEvent.click(
        screen.getByTestId('perps-reverse-position-modal-cancel'),
      );

      expect(onClose).toHaveBeenCalled();
    });
  });

  describe('leverage fallback', () => {
    it('normalizes primitive leverage for flip payload', async () => {
      const positionWithPrimitiveLeverage = {
        ...longPosition,
        leverage: 5 as unknown as typeof longPosition.leverage,
      };

      renderWithProvider(
        <ReversePositionModal
          {...defaultProps}
          position={positionWithPrimitiveLeverage}
        />,
        mockStore,
      );

      fireEvent.click(screen.getByTestId('perps-reverse-position-modal-save'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsFlipPosition',
          [
            expect.objectContaining({
              symbol: 'ETH',
              position: expect.objectContaining({
                leverage: { type: 'cross', value: 5 },
              }),
              trackingData: expect.objectContaining({
                totalFee: expect.any(Number),
                marketPrice: expect.any(Number),
                hlFeeRate: 0.00005,
              }),
            }),
          ],
        );
      });
    });
  });

  describe('geo-blocking', () => {
    it('shows geo-block modal instead of reversing when user is not eligible', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });

      renderWithProvider(<ReversePositionModal {...defaultProps} />, mockStore);

      const saveButton = screen.getByTestId(
        'perps-reverse-position-modal-save',
      );
      expect(saveButton).toBeEnabled();

      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
      });
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();
    });
  });
});
