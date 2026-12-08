import { it } from '@jest/globals';
import React from 'react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  Subscription,
  SUBSCRIPTION_STATUSES,
} from '@metamask/subscription-controller';
import * as environment from '../../../../shared/lib/environment';
import { SETTINGS_ROUTE } from '../../../helpers/constants/routes';
import * as useSubscriptionHooks from '../../../hooks/subscription/useSubscription';
import * as useSubscriptionPricingHooks from '../../../hooks/subscription/useSubscriptionPricing';
import * as useHandlePaymentHooks from '../../../hooks/subscription/useHandlePayment';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import mockState from '../../../../test/data/mock-state.json';
import { tEn } from '../../../../test/lib/i18n-helpers';
import { initialState as rewardsInitialState } from '../../../ducks/rewards';
import TransactionShield from './transaction-shield';

const mockUseNavigate = jest.fn();
const mockUseLocation = jest.fn(() => ({ pathname: '/', search: '' }));

jest.mock('../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: jest.fn(),
      createEventBuilder,
    }),
  };
});

jest.mock('react-router-dom', () => {
  return {
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockUseNavigate,
    useLocation: () => mockUseLocation(),
  };
});

jest.mock('./shield-banner-animation', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: () => <div data-testid="shield-banner-animation" />,
}));

describe('Transaction Shield Page', () => {
  const STATE_MOCK = {
    ...mockState,
    rewards: rewardsInitialState,
    metamask: {
      ...mockState.metamask,
      customerId: '1',
      trialedProducts: [],
      subscriptions: [
        {
          id: '1',
          status: SUBSCRIPTION_STATUSES.active,
          products: [
            {
              name: PRODUCT_TYPES.SHIELD,
              currency: 'usd',
              unitAmount: 100,
              unitDecimals: 2,
            },
          ],
          currentPeriodStart: '2024-04-18',
          currentPeriodEnd: '2024-04-18',
          interval: RECURRING_INTERVALS.month,
          paymentMethod: {
            type: PAYMENT_TYPES.byCard,
            card: {
              brand: 'Visa',
              last4: '1234',
              displayBrand: 'Visa',
            },
          },
          isEligibleForSupport: true,
          cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
        } satisfies Subscription,
      ],
    },
  };
  const store = configureMockStore([thunk])(STATE_MOCK);

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(environment, 'getIsMetaMaskShieldFeatureEnabled')
      .mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should render', () => {
    const { getByTestId } = renderWithProvider(<TransactionShield />, store);

    const transactionShieldPage = getByTestId('transaction-shield-page');
    expect(transactionShieldPage).toBeInTheDocument();
  });

  const stubLoadedSubscriptionHooks = (
    subscriptions: Subscription[],
    {
      loading = false,
      error,
    }: { loading?: boolean; error?: Error | undefined } = {},
  ) => {
    jest.spyOn(useSubscriptionHooks, 'useUserSubscriptions').mockReturnValue({
      customerId: '1',
      subscriptions,
      trialedProducts: [],
      lastSubscription: undefined,
      loading,
      error,
    });
    jest
      .spyOn(useSubscriptionPricingHooks, 'useSubscriptionPricing')
      .mockReturnValue({
        subscriptionPricing: undefined,
        loading: false,
        error: undefined,
      });
    jest.spyOn(useSubscriptionHooks, 'useShieldRewards').mockReturnValue({
      pointsMonthly: 0,
      pointsYearly: 0,
      isRewardsSeason: false,
      hasAccountOptedIn: false,
      pending: false,
    });
    jest.spyOn(useHandlePaymentHooks, 'useHandlePayment').mockReturnValue({
      handlePaymentError: jest.fn(),
      resultTriggerSubscriptionCheckInsufficientFunds: {
        pending: false,
        error: undefined,
      },
      updateSubscriptionCardPaymentMethodResult: {
        pending: false,
        error: undefined,
      },
      updateSubscriptionCryptoPaymentMethodResult: {
        pending: false,
        error: undefined,
      },
      currentToken: undefined,
    } as never);
  };

  it.each([true, false])(
    'only renders the renew button for cancelled plans when Shield is enabled (%s)',
    (isShieldEnabled) => {
      jest
        .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
        .mockReturnValue(isShieldEnabled);
      const cancelledSubscription: Subscription = {
        ...STATE_MOCK.metamask.subscriptions[0],
        status: SUBSCRIPTION_STATUSES.canceled,
        endDate: '2024-04-18',
      };
      stubLoadedSubscriptionHooks([cancelledSubscription]);
      const cancelledStore = configureMockStore([thunk])({
        ...STATE_MOCK,
        metamask: {
          ...STATE_MOCK.metamask,
          subscriptions: [cancelledSubscription],
        },
      });
      const { queryByTestId, queryByText } = renderWithProvider(
        <TransactionShield />,
        cancelledStore,
      );

      expect(Boolean(queryByTestId('shield-detail-renew-button'))).toBe(
        isShieldEnabled,
      );
      expect(Boolean(queryByText(tEn('shieldTxMembershipRenew')))).toBe(
        isShieldEnabled,
      );
    },
  );

  it('redirects non-subscribers directly to settings when Shield is off', () => {
    jest
      .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
      .mockReturnValue(false);
    stubLoadedSubscriptionHooks([]);
    const nonSubscriberStore = configureMockStore([thunk])({
      ...STATE_MOCK,
      metamask: {
        ...STATE_MOCK.metamask,
        subscriptions: [],
        lastSubscription: undefined,
      },
    });
    renderWithProvider(<TransactionShield />, nonSubscriberStore);

    expect(mockUseNavigate).toHaveBeenCalledWith(SETTINGS_ROUTE, {
      replace: true,
    });
  });

  it.each([
    ['loading', { loading: true }],
    ['error', { error: new Error('network error') }],
  ])(
    'does not redirect while subscriptions are in %s state when Shield is off',
    (_label, hookState) => {
      jest
        .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
        .mockReturnValue(false);
      stubLoadedSubscriptionHooks([], hookState);
      const nonSubscriberStore = configureMockStore([thunk])({
        ...STATE_MOCK,
        metamask: {
          ...STATE_MOCK.metamask,
          subscriptions: [],
          lastSubscription: undefined,
        },
      });
      renderWithProvider(<TransactionShield />, nonSubscriberStore);

      expect(mockUseNavigate).not.toHaveBeenCalled();
    },
  );
});
