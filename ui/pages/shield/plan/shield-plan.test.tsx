import React from 'react';
import { waitFor } from '@testing-library/react';
import { it } from '@jest/globals';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { PAYMENT_TYPES } from '@metamask/subscription-controller';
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

  it.each([
    ['?source=settings', SETTINGS_ROUTE],
    ['?source=shield_settings', TRANSACTION_SHIELD_ROUTE],
    ['', DEFAULT_ROUTE],
  ])(
    'redirects from the plan page with query %j when Shield is off',
    (search, route) => {
      jest
        .mocked(environment.getIsMetaMaskShieldFeatureEnabled)
        .mockReturnValue(false);
      mockUseLocation.mockReturnValue({ pathname: '/shield-plan', search });
      const mockStore = configureMockStore([])(mockState);
      const { queryByTestId } = renderWithProvider(<ShieldPlan />, mockStore);

      expect(mockUseNavigate).toHaveBeenCalledWith(route, { replace: true });
      expect(
        queryByTestId('parent-selector-shield-plan-page'),
      ).not.toBeInTheDocument();
    },
  );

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
