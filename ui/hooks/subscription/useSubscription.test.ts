import { act, waitFor } from '@testing-library/react';
import { cloneDeep } from 'lodash';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  type Subscription,
} from '@metamask/subscription-controller';
import type { Hex } from '@metamask/byte-utils';
import { addHexPrefix } from 'ethereumjs-util';
import { renderHookWithProvider } from '../../../test/lib/render-helpers-navigate';
import mockState from '../../../test/data/mock-state.json';
import { GasEstimateTypes } from '../../../shared/constants/gas';
import { decGWEIToHexWEI } from '../../../shared/lib/conversion.utils';
import { SUPPORT_LINK } from '../../../shared/lib/ui-utils';
import { buildSupportLinkWithUserData } from '../../../shared/lib/build-support-link';
import * as actions from '../../store/actions';
import { openWindow } from '../../helpers/utils/window';
import { useGasFeeEstimates } from '../useGasFeeEstimates';
import type { MetaMaskReduxState } from '../../store/store';
import {
  useSubscriptionCryptoApprovalTransaction,
  useShieldRewards,
  useHandleSubscriptionSupportAction,
  useCancelSubscription,
  useUnCancelSubscription,
  useUpdateSubscriptionCryptoPaymentMethod,
} from './useSubscription';
import * as subscriptionPricingHooks from './useSubscriptionPricing';
import type { TokenWithApprovalAmount } from './useSubscriptionPricing';

jest.mock('../useGasFeeEstimates');
jest.mock('./useSubscriptionPricing');
jest.mock('../../helpers/utils/window', () => ({
  openWindow: jest.fn(),
}));
jest.mock('../../store/actions', () => ({
  ...jest.requireActual('../../store/actions'),
  estimateGas: jest.fn().mockResolvedValue('0x5208'),
  addTransaction: jest.fn().mockResolvedValue({}),
  getCustomerServiceToken: jest.fn(),
  cancelSubscription: jest.fn(() => async () => undefined),
  unCancelSubscription: jest.fn(() => async () => undefined),
  getSubscriptionPricing: jest.fn().mockResolvedValue({}),
  getRewardsSeasonMetadata: jest.fn(() => async () => null),
  estimateRewardsPoints: jest.fn(() => async () => null),
  getRewardsHasAccountOptedIn: jest.fn(() => async () => false),
  setLastUsedSubscriptionPaymentDetails: jest.fn(() => async () => undefined),
}));

const mockCaptureShieldMembershipCancelledEvent = jest.fn();

const mockCaptureShieldSubscriptionRestartRequestEvent = jest.fn();

jest.mock('../shield/metrics/useSubscriptionMetrics', () => ({
  useSubscriptionMetrics: () => ({
    captureShieldSubscriptionRestartRequestEvent:
      mockCaptureShieldSubscriptionRestartRequestEvent,
    captureShieldMembershipCancelledEvent:
      mockCaptureShieldMembershipCancelledEvent,
    captureCommonExistingShieldSubscriptionEvents: jest.fn(),
    captureShieldSubscriptionRequestEvent: jest.fn(),
    setShieldSubscriptionMetricsPropsToBackground: jest.fn(),
  }),
}));

const mockUseGasFeeEstimates = jest.mocked(useGasFeeEstimates);
const mockAddTransaction = jest.mocked(actions.addTransaction);
const mockEstimateGas = jest.mocked(actions.estimateGas);
const mockUnCancelSubscription = jest.mocked(actions.unCancelSubscription);
const mockGetCustomerServiceToken = jest.mocked(
  actions.getCustomerServiceToken,
);
const mockUseSubscriptionPricing = jest.mocked(
  subscriptionPricingHooks.useSubscriptionPricing,
);

const MOCK_SELECTED_TOKEN = {
  chainId: '0x1' as Hex,
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Hex,
  approvalAmount: {
    approveAmount: '1000000',
    chainId: '0x1' as Hex,
    paymentAddress: '0x1234567890123456789012345678901234567890' as Hex,
    paymentTokenAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Hex,
  },
} satisfies Pick<
  TokenWithApprovalAmount,
  'chainId' | 'address' | 'approvalAmount'
>;

/**
 * Helper to mock EIP-1559 fee market gas estimates
 *
 * @param lowPriorityFee
 * @param mediumPriorityFee
 * @param baseFee
 */
function mockFeeMarketGasEstimates(
  lowPriorityFee: string,
  mediumPriorityFee: string,
  baseFee: string,
) {
  mockUseGasFeeEstimates.mockReturnValue({
    gasFeeEstimates: {
      low: { suggestedMaxPriorityFeePerGas: lowPriorityFee },
      medium: { suggestedMaxPriorityFeePerGas: mediumPriorityFee },
      estimatedBaseFee: baseFee,
    },
    gasEstimateType: GasEstimateTypes.feeMarket,
    isGasEstimatesLoading: false,
    isGasEstimateLoading: false,
    isNetworkBusy: false,
  } as unknown as ReturnType<typeof useGasFeeEstimates>);
}

/**
 * Helper to mock legacy gas estimates (non-EIP-1559)
 *
 * @param gasPrice
 */
function mockLegacyGasEstimates(gasPrice: string) {
  mockUseGasFeeEstimates.mockReturnValue({
    gasFeeEstimates: { gasPrice },
    gasEstimateType: GasEstimateTypes.legacy,
    isGasEstimatesLoading: false,
    isGasEstimateLoading: false,
    isNetworkBusy: false,
  } as unknown as ReturnType<typeof useGasFeeEstimates>);
}

describe('useSubscriptionCryptoApprovalTransaction', () => {
  let state: MetaMaskReduxState;

  beforeEach(() => {
    jest.clearAllMocks();
    state = cloneDeep(mockState) as unknown as MetaMaskReduxState;

    // Mock network configuration
    (state.metamask.networkConfigurationsByChainId as Record<string, unknown>) =
      {
        '0x1': {
          chainId: '0x1',
          rpcEndpoints: [{ networkClientId: 'mainnet' }],
          defaultRpcEndpointIndex: 0,
        },
      };

    // Mock useSubscriptionPricing hook
    mockUseSubscriptionPricing.mockReturnValue({
      subscriptionPricing: {
        products: [],
        paymentMethods: [
          {
            type: PAYMENT_TYPES.byCrypto,
            chains: [
              {
                chainId: '0x1',
                paymentAddress: '0x1234567890123456789012345678901234567890',
                tokens: [],
              },
            ],
          },
        ],
      },
      loading: false,
      error: undefined,
    });
  });

  describe('gas fee optimization: min(2 * low, medium)', () => {
    it('uses 2 * low as priorityFee when 2 * low < medium', async () => {
      // low = 1.0, medium = 2.5 → min(2*1.0, 2.5) = min(2.0, 2.5) = 2.0
      mockFeeMarketGasEstimates('1.0', '2.5', '50.0');

      const { result } = renderHookWithProvider(
        () => useSubscriptionCryptoApprovalTransaction(MOCK_SELECTED_TOKEN),
        state,
      );

      await act(async () => {
        await result.current.execute();
      });

      await waitFor(() => {
        expect(mockAddTransaction).toHaveBeenCalled();
      });

      const [txParams] = mockAddTransaction.mock.calls[0];
      // priorityFee = min(2 * 1.0, 2.5) = 2.0 GWEI
      expect(txParams.maxPriorityFeePerGas).toBe(
        addHexPrefix(decGWEIToHexWEI(2.0)),
      );
      expect(txParams.maxFeePerGas).toBeUndefined();
    });

    it('uses medium as priorityFee when 2 * low > medium', async () => {
      // low = 2.0, medium = 2.5 → min(2*2.0, 2.5) = min(4.0, 2.5) = 2.5
      mockFeeMarketGasEstimates('2.0', '2.5', '50.0');

      const { result } = renderHookWithProvider(
        () => useSubscriptionCryptoApprovalTransaction(MOCK_SELECTED_TOKEN),
        state,
      );

      await act(async () => {
        await result.current.execute();
      });

      await waitFor(() => {
        expect(mockAddTransaction).toHaveBeenCalled();
      });

      const [txParams] = mockAddTransaction.mock.calls[0];
      // priorityFee = min(2 * 2.0, 2.5) = 2.5 GWEI
      expect(txParams.maxPriorityFeePerGas).toBe(
        addHexPrefix(decGWEIToHexWEI(2.5)),
      );
      expect(txParams.maxFeePerGas).toBeUndefined();
    });

    it('does not set gas fees on non-EIP-1559 networks', async () => {
      mockLegacyGasEstimates('20');

      const { result } = renderHookWithProvider(
        () => useSubscriptionCryptoApprovalTransaction(MOCK_SELECTED_TOKEN),
        state,
      );

      await act(async () => {
        await result.current.execute();
      });

      await waitFor(() => {
        expect(mockAddTransaction).toHaveBeenCalled();
      });

      const [txParams] = mockAddTransaction.mock.calls[0];
      // No EIP-1559 gas fees should be set
      expect(txParams.maxPriorityFeePerGas).toBeUndefined();
      expect(txParams.maxFeePerGas).toBeUndefined();
    });

    it('uses either value when 2 * low equals medium', async () => {
      // low = 1.5, medium = 3.0 → min(2*1.5, 3.0) = min(3.0, 3.0) = 3.0
      mockFeeMarketGasEstimates('1.5', '3.0', '50.0');

      const { result } = renderHookWithProvider(
        () => useSubscriptionCryptoApprovalTransaction(MOCK_SELECTED_TOKEN),
        state,
      );

      await act(async () => {
        await result.current.execute();
      });

      await waitFor(() => {
        expect(mockAddTransaction).toHaveBeenCalled();
      });

      const [txParams] = mockAddTransaction.mock.calls[0];
      // priorityFee = min(2 * 1.5, 3.0) = 3.0 GWEI
      expect(txParams.maxPriorityFeePerGas).toBe(
        addHexPrefix(decGWEIToHexWEI(3.0)),
      );
      expect(txParams.maxFeePerGas).toBeUndefined();
    });

    it('does not set gas fees when gas estimates are missing', async () => {
      mockUseGasFeeEstimates.mockReturnValue({
        gasFeeEstimates: {},
        gasEstimateType: GasEstimateTypes.feeMarket,
        isGasEstimatesLoading: false,
        isGasEstimateLoading: false,
        isNetworkBusy: false,
      } as unknown as ReturnType<typeof useGasFeeEstimates>);

      const { result } = renderHookWithProvider(
        () => useSubscriptionCryptoApprovalTransaction(MOCK_SELECTED_TOKEN),
        state,
      );

      await act(async () => {
        await result.current.execute();
      });

      await waitFor(() => {
        expect(mockAddTransaction).toHaveBeenCalled();
      });

      const [txParams] = mockAddTransaction.mock.calls[0];
      // No gas fees should be set when estimates are missing
      expect(txParams.maxPriorityFeePerGas).toBeUndefined();
      expect(txParams.maxFeePerGas).toBeUndefined();
    });

    it('does not set gas fees when parsed values are NaN', async () => {
      mockUseGasFeeEstimates.mockReturnValue({
        gasFeeEstimates: {
          low: { suggestedMaxPriorityFeePerGas: 'invalid' },
          medium: { suggestedMaxPriorityFeePerGas: '2.5' },
          estimatedBaseFee: '50.0',
        },
        gasEstimateType: GasEstimateTypes.feeMarket,
        isGasEstimatesLoading: false,
        isGasEstimateLoading: false,
        isNetworkBusy: false,
      } as unknown as ReturnType<typeof useGasFeeEstimates>);

      const { result } = renderHookWithProvider(
        () => useSubscriptionCryptoApprovalTransaction(MOCK_SELECTED_TOKEN),
        state,
      );

      await act(async () => {
        await result.current.execute();
      });

      await waitFor(() => {
        expect(mockAddTransaction).toHaveBeenCalled();
      });

      const [txParams] = mockAddTransaction.mock.calls[0];
      // No gas fees should be set when values can't be parsed
      expect(txParams.maxPriorityFeePerGas).toBeUndefined();
      expect(txParams.maxFeePerGas).toBeUndefined();
    });
  });
});

describe('useUpdateSubscriptionCryptoPaymentMethod', () => {
  const cryptoSubscription = {
    id: 'shield-subscription-id',
    status: 'active',
    paymentMethod: {
      type: PAYMENT_TYPES.byCrypto,
    },
    interval: 'year',
  } as unknown as Subscription;

  const buildPricing = () => ({
    subscriptionPricing: {
      products: [],
      paymentMethods: [
        {
          type: PAYMENT_TYPES.byCrypto,
          chains: [
            {
              chainId: '0x1' as Hex,
              paymentAddress:
                '0x1234567890123456789012345678901234567890' as Hex,
              tokens: [],
            },
          ],
        },
      ],
    },
    loading: false,
    error: undefined,
  });

  let state: MetaMaskReduxState;

  beforeEach(() => {
    jest.clearAllMocks();
    state = cloneDeep(mockState) as unknown as MetaMaskReduxState;
    (state.metamask.networkConfigurationsByChainId as Record<string, unknown>) =
      {
        '0x1': {
          chainId: '0x1',
          rpcEndpoints: [{ networkClientId: 'mainnet' }],
          defaultRpcEndpointIndex: 0,
        },
      };
    mockFeeMarketGasEstimates('1.0', '2.5', '50.0');
    mockUseSubscriptionPricing.mockReturnValue(buildPricing());
  });

  it('adds the approval transaction once when the hook re-renders while the update is in flight', async () => {
    let resolveEstimateGas: (gas: Hex) => void = () => undefined;
    mockEstimateGas.mockImplementationOnce(
      () =>
        new Promise<Hex>((resolve) => {
          resolveEstimateGas = resolve;
        }),
    );

    const { result, rerender } = renderHookWithProvider(
      () =>
        useUpdateSubscriptionCryptoPaymentMethod({
          subscription: cryptoSubscription,
        }),
      state,
    );

    act(() => {
      result.current.execute({ ...MOCK_SELECTED_TOKEN, symbol: 'USDT' });
    });

    await waitFor(() => {
      expect(mockEstimateGas).toHaveBeenCalledTimes(1);
    });

    mockUseSubscriptionPricing.mockReturnValue(buildPricing());
    rerender();

    await act(async () => {
      resolveEstimateGas('0x5208' as Hex);
    });

    await waitFor(() => {
      expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    });
    expect(mockEstimateGas).toHaveBeenCalledTimes(1);
  });
});

describe('useUnCancelSubscription', () => {
  const subscription = {
    id: 'shield-subscription-id',
    status: 'active',
    paymentMethod: {
      type: PAYMENT_TYPES.byCard,
    },
    interval: 'month',
  } as unknown as Subscription;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUnCancelSubscription.mockImplementation(() => async () => undefined);
  });

  it('tracks a succeeded restart request after uncancelling a subscription', async () => {
    const { result } = renderHookWithProvider(
      () => useUnCancelSubscription(subscription),
      mockState,
    );

    const [execute] = result.current;

    await act(async () => {
      await execute();
    });

    expect(mockUnCancelSubscription).toHaveBeenCalledWith({
      subscriptionId: subscription.id,
    });
    expect(
      mockCaptureShieldSubscriptionRestartRequestEvent,
    ).toHaveBeenCalledWith({
      subscriptionStatus: subscription.status,
      paymentType: PAYMENT_TYPES.byCard,
      billingInterval: subscription.interval,
      cryptoPaymentChain: undefined,
      cryptoPaymentCurrency: undefined,
      status: 'succeeded',
      error: undefined,
    });
  });
});

describe('useHandleSubscriptionSupportAction', () => {
  let state: MetaMaskReduxState;

  beforeEach(() => {
    jest.clearAllMocks();
    state = cloneDeep(mockState) as unknown as MetaMaskReduxState;
    (state.metamask as Record<string, unknown>).customerId =
      'test-shield-customer-id';
    mockGetCustomerServiceToken.mockResolvedValue(
      'test-customer-service-token',
    );
  });

  it('opens support link with customer-service token and shield id', async () => {
    const { result } = renderHookWithProvider(
      () => useHandleSubscriptionSupportAction(),
      state,
    );

    await act(async () => {
      await result.current.handleClickContactSupport();
    });

    const expectedUrl = buildSupportLinkWithUserData(SUPPORT_LINK as string, {
      version: 'MOCK_VERSION',
      customerServiceToken: 'test-customer-service-token',
      shieldCustomerId: 'test-shield-customer-id',
    });

    expect(mockGetCustomerServiceToken).toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith(expectedUrl);
  });

  it('opens support link without token when token is unavailable', async () => {
    mockGetCustomerServiceToken.mockResolvedValue(undefined);

    const { result } = renderHookWithProvider(
      () => useHandleSubscriptionSupportAction(),
      state,
    );

    await act(async () => {
      await result.current.handleClickContactSupport();
    });

    const expectedUrl = buildSupportLinkWithUserData(SUPPORT_LINK as string, {
      version: 'MOCK_VERSION',
      shieldCustomerId: 'test-shield-customer-id',
    });

    expect(mockGetCustomerServiceToken).toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith(expectedUrl);
  });
});

const mockGetRewardsSeasonMetadata =
  actions.getRewardsSeasonMetadata as jest.Mock;
const mockEstimateRewardsPoints = actions.estimateRewardsPoints as jest.Mock;

describe('useShieldRewards', () => {
  let shieldState: MetaMaskReduxState;

  beforeEach(() => {
    jest.clearAllMocks();
    shieldState = cloneDeep(mockState) as unknown as MetaMaskReduxState;
    // Remove keyrings so caipAccountId is null (simplifies season-only tests)
    (shieldState.metamask as Record<string, unknown>).keyrings = [];
  });

  it('returns isRewardsSeason false when getRewardsSeasonMetadata throws "No valid season metadata" error', async () => {
    mockGetRewardsSeasonMetadata.mockImplementation(() => async () => {
      throw new Error(
        'No valid season metadata could be found for type: current',
      );
    });

    const { result } = renderHookWithProvider(
      () => useShieldRewards(),
      shieldState,
    );

    await waitFor(() => {
      expect(result.current.isRewardsSeason).toBe(false);
      expect(result.current.pending).toBe(false);
    });
  });

  // useShieldRewards now hard-returns disabled state without invoking
  // getRewardsSeasonMetadata or estimateRewardsPoints, so the cases below
  // (which depend on those throwing/resolving) are skipped until rewards
  // points estimation is re-enabled.
  it.skip('surfaces seasonError when getRewardsSeasonMetadata throws a non-season-metadata error', async () => {
    const consoleSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    mockGetRewardsSeasonMetadata.mockImplementation(() => async () => {
      throw new Error('Network error');
    });

    const { result } = renderHookWithProvider(
      () => useShieldRewards(),
      shieldState,
    );

    const prevUpdate0 = result.current;
    await waitFor(() => {
      expect(result.current).not.toBe(prevUpdate0);
    });

    // seasonError triggers the error fallback, returning default values
    expect(result.current.isRewardsSeason).toBe(false);
    expect(result.current.pointsMonthly).toBeNull();
    expect(result.current.pointsYearly).toBeNull();
    expect(result.current.hasAccountOptedIn).toBe(false);
    expect(result.current.pending).toBe(false);

    // Verify the error was logged
    expect(consoleSpy).toHaveBeenCalledWith(
      '[useShieldRewards error]:',
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });

  it.skip('returns null points when estimateRewardsPoints throws', async () => {
    // Set up keyrings and accounts so caipAccountId is non-null and estimateRewardsPoints runs
    const stateWithKeyrings = cloneDeep(
      mockState,
    ) as unknown as MetaMaskReduxState;

    mockEstimateRewardsPoints.mockImplementation(() => async () => {
      throw new Error('Points estimation failed: 500');
    });

    const { result } = renderHookWithProvider(
      () => useShieldRewards(),
      stateWithKeyrings,
    );

    const prevUpdate1 = result.current;
    await waitFor(() => {
      expect(result.current).not.toBe(prevUpdate1);
    });

    // Points estimation error is caught gracefully, returning null values
    expect(result.current.pointsMonthly).toBeNull();
    expect(result.current.pointsYearly).toBeNull();
    expect(result.current.pending).toBe(false);
  });
});

describe('useCancelSubscription', () => {
  const buildSubscription = (
    // `cancelType` is required in the v8 types the UI compiles against, but
    // optional at runtime since subscription-controller@10; accept undefined
    // to test that case.
    cancelType: Subscription['cancelType'] | undefined,
  ): Subscription =>
    ({
      id: 'shield-subscription-id',
      status: 'active',
      paymentMethod: {
        type: PAYMENT_TYPES.byCard,
      },
      interval: 'month',
      cancelType,
    }) as unknown as Subscription;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('cancels at period end for an undefined cancelType', async () => {
    const subscription = buildSubscription(undefined);
    const { result } = renderHookWithProvider(
      () => useCancelSubscription(subscription),
      mockState,
    );

    const [execute] = result.current;

    await act(async () => {
      await execute();
    });

    expect(actions.cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: subscription.id,
      cancelAtPeriodEnd: true,
    });
    expect(mockCaptureShieldMembershipCancelledEvent).toHaveBeenCalledWith(
      expect.objectContaining({ cancellationStatus: 'succeeded' }),
    );
  });

  it('cancels immediately for the allowed-immediate cancel type', async () => {
    const subscription = buildSubscription(CANCEL_TYPES.ALLOWED_IMMEDIATE);
    const { result } = renderHookWithProvider(
      () => useCancelSubscription(subscription),
      mockState,
    );

    const [execute] = result.current;

    await act(async () => {
      await execute();
    });

    expect(actions.cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: subscription.id,
      cancelAtPeriodEnd: false,
    });
  });

  it('cancels at period end for the allowed-at-period-end cancel type', async () => {
    const subscription = buildSubscription(CANCEL_TYPES.ALLOWED_AT_PERIOD_END);
    const { result } = renderHookWithProvider(
      () => useCancelSubscription(subscription),
      mockState,
    );

    const [execute] = result.current;

    await act(async () => {
      await execute();
    });

    expect(actions.cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: subscription.id,
      cancelAtPeriodEnd: true,
    });
  });

  it('does nothing for the not-allowed cancel type', async () => {
    const subscription = buildSubscription(CANCEL_TYPES.NOT_ALLOWED);
    const { result } = renderHookWithProvider(
      () => useCancelSubscription(subscription),
      mockState,
    );

    const [execute] = result.current;

    await act(async () => {
      await execute();
    });

    expect(actions.cancelSubscription).not.toHaveBeenCalled();
  });
});
