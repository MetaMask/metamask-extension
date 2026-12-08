import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react';
import { it } from '@jest/globals';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import {
  PAYMENT_TYPES,
  PRODUCT_TYPES,
} from '@metamask/subscription-controller';
import {
  DEFAULT_ROUTE,
  SETTINGS_ROUTE,
  TRANSACTION_SHIELD_ROUTE,
} from '../../../helpers/constants/routes';
import * as environment from '../../../../shared/lib/environment';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import mockState from '../../../../test/data/mock-state.json';
import { tEn } from '../../../../test/lib/i18n-helpers';
import { setPendingRedirectRoute } from '../../../store/actions';
import * as useSubscriptionHooks from '../../../hooks/subscription/useSubscription';
import * as useSubscriptionPricingHooks from '../../../hooks/subscription/useSubscriptionPricing';
import type { TokenWithApprovalAmount } from '../../../hooks/subscription/useSubscriptionPricing';
import ShieldPlan, { PaymentMethodValue } from './shield-plan';

const mockUseNavigate = jest.fn();
const mockUseLocation = jest.fn();
jest.mock('react-router-dom', () => {
  return {
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockUseNavigate,
    useLocation: () => mockUseLocation(),
  };
});

jest.mock('../../../store/actions', () => ({
  ...jest.requireActual('../../../store/actions'),
  setPendingRedirectRoute: jest.fn(),
}));

describe('ShieldPlan', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest
      .spyOn(environment, 'getIsMetaMaskShieldFeatureEnabled')
      .mockReturnValue(true);
    mockUseLocation.mockReturnValue({
      pathname: '/shield-plan',
      search: '',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the plan page when Shield is enabled', () => {
    const mockStore = configureMockStore([])(mockState);
    const { getByTestId } = renderWithProvider(<ShieldPlan />, mockStore);

    expect(getByTestId('parent-selector-shield-plan-page')).toBeInTheDocument();
  });

  it('returns to Transaction Shield from shield_settings when Shield is enabled even before subscriptions load', async () => {
    jest.spyOn(useSubscriptionHooks, 'useUserSubscriptions').mockReturnValue({
      customerId: undefined,
      subscriptions: [],
      trialedProducts: [],
      lastSubscription: undefined,
      loading: true,
      error: undefined,
    });
    jest
      .spyOn(useSubscriptionPricingHooks, 'useSubscriptionPricing')
      .mockReturnValue({
        subscriptionPricing: undefined,
        loading: true,
        error: undefined,
      });
    jest.spyOn(useSubscriptionHooks, 'useShieldRewards').mockReturnValue({
      pointsMonthly: 0,
      pointsYearly: 0,
      isRewardsSeason: false,
      hasAccountOptedIn: false,
      pending: false,
    });
    mockUseLocation.mockReturnValue({
      pathname: '/shield-plan',
      search: '?source=shield_settings',
    });
    const mockStore = configureMockStore([thunk])({
      ...mockState,
      metamask: {
        ...mockState.metamask,
        subscriptions: [],
        lastSubscription: undefined,
      },
    });
    const { getByTestId } = renderWithProvider(<ShieldPlan />, mockStore);

    fireEvent.click(getByTestId('shield-plan-back-button'));

    await waitFor(() =>
      expect(mockUseNavigate).toHaveBeenCalledWith(TRANSACTION_SHIELD_ROUTE, {
        replace: true,
      }),
    );
  });

  it.each([
    ['?source=settings', false, SETTINGS_ROUTE],
    ['?source=shield_settings', false, SETTINGS_ROUTE],
    ['?source=shield_settings', true, TRANSACTION_SHIELD_ROUTE],
    ['', false, DEFAULT_ROUTE],
  ])(
    'redirects from the plan page with query %j (subscriber: %s) when Shield is off',
    (search, hasSubscribed, route) => {
      jest
        .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
        .mockReturnValue(false);
      mockUseLocation.mockReturnValue({ pathname: '/shield-plan', search });
      const mockStore = configureMockStore([])({
        ...mockState,
        metamask: {
          ...mockState.metamask,
          subscriptions: hasSubscribed
            ? [{ products: [{ name: PRODUCT_TYPES.SHIELD }] }]
            : [],
          lastSubscription: undefined,
        },
      });
      const { queryByTestId } = renderWithProvider(<ShieldPlan />, mockStore);

      expect(mockUseNavigate).toHaveBeenCalledWith(route, { replace: true });
      expect(
        queryByTestId('parent-selector-shield-plan-page'),
      ).not.toBeInTheDocument();
    },
  );

  it('does not navigate if unmounted while clearing a pending redirect', async () => {
    jest
      .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
      .mockReturnValue(false);
    let resolveClear!: () => void;
    jest.mocked(setPendingRedirectRoute).mockReturnValue(
      (() =>
        new Promise<void>((resolve) => {
          resolveClear = resolve;
        })) as never,
    );
    const mockStore = configureMockStore([thunk])({
      ...mockState,
      metamask: {
        ...mockState.metamask,
        pendingRedirectRoute: { path: '/shield-plan' },
      },
    });
    const { unmount } = renderWithProvider(<ShieldPlan />, mockStore);
    unmount();
    resolveClear();
    await Promise.resolve();

    expect(mockUseNavigate).not.toHaveBeenCalled();
  });

  it('navigates only once when clearing pendingRedirectRoute updates state before resolving', async () => {
    jest
      .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
      .mockReturnValue(false);
    const state = {
      ...mockState,
      metamask: {
        ...mockState.metamask,
        pendingRedirectRoute: { path: '/shield-plan' } as {
          path: string;
        } | null,
      },
    };
    const listeners = new Set<() => void>();
    const store = {
      getState: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      dispatch: (action: unknown) => {
        if (typeof action === 'function') {
          return action(store.dispatch, store.getState);
        }
        return action;
      },
    };
    jest.mocked(setPendingRedirectRoute).mockReturnValue((() => async () => {
      state.metamask = {
        ...state.metamask,
        pendingRedirectRoute: null,
        subscriptions: [
          { products: [{ name: PRODUCT_TYPES.SHIELD }] },
        ] as never,
      };
      listeners.forEach((listener) => listener());
    }) as never);

    renderWithProvider(<ShieldPlan />, store as never);

    await waitFor(() =>
      expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, {
        replace: true,
      }),
    );
    expect(mockUseNavigate).toHaveBeenCalledTimes(1);
    expect(setPendingRedirectRoute).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['clears', undefined],
    ['logs and still redirects when clearing fails', new Error('fail')],
  ])(
    '%s the pending plan redirect when Shield is off',
    async (_name, error) => {
      jest
        .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
        .mockReturnValue(false);
      jest
        .mocked(setPendingRedirectRoute)
        .mockReturnValue(
          (error
            ? () => Promise.reject(error)
            : () => Promise.resolve()) as never,
        );
      const mockStore = configureMockStore([thunk])({
        ...mockState,
        metamask: {
          ...mockState.metamask,
          pendingRedirectRoute: { path: '/shield-plan' },
        },
      });
      renderWithProvider(<ShieldPlan />, mockStore);

      await waitFor(() =>
        expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, {
          replace: true,
        }),
      );
      expect(setPendingRedirectRoute).toHaveBeenCalledWith(null);
    },
  );
});

describe('PaymentMethodValue', () => {
  it('shows the card label for card payments', () => {
    const { getByText } = renderWithProvider(
      <PaymentMethodValue selectedPaymentMethod={PAYMENT_TYPES.byCard} />,
      configureMockStore([])(mockState),
    );

    expect(getByText(tEn('shieldPlanCard'))).toBeInTheDocument();
  });

  it('shows the token symbol for crypto payments', () => {
    const { getByText } = renderWithProvider(
      <PaymentMethodValue
        selectedPaymentMethod={PAYMENT_TYPES.byCrypto}
        selectedToken={
          {
            chainId: '0x1',
            symbol: 'USDC',
            image: '',
          } as unknown as TokenWithApprovalAmount
        }
      />,
      configureMockStore([])(mockState),
    );

    expect(getByText('USDC')).toBeInTheDocument();
  });
});
