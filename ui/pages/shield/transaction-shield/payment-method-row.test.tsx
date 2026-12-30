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
  SubscriptionCryptoPaymentMethod,
} from '@metamask/subscription-controller';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import mockState from '../../../../test/data/mock-state.json';
import { tEn } from '../../../../test/lib/i18n-helpers';
import {
  TokenWithApprovalAmount,
  useAvailableTokenBalances,
} from '../../../hooks/subscription/useSubscriptionPricing';
import { ShieldPaymentModal } from '../plan/shield-payment-modal';
import { PaymentMethodRow } from './payment-method-row';

jest.mock('../../../hooks/subscription/useSubscriptionPricing', () => ({
  useAvailableTokenBalances: jest.fn(),
  useSubscriptionProductPlans: jest.fn(),
  useSubscriptionPaymentMethods: jest.fn(),
}));

jest.mock('../plan/shield-payment-modal', () => ({
  ShieldPaymentModal: jest.fn(() => null),
}));

const USDC = {
  symbol: 'USDC',
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  chainId: '0x1',
} as unknown as TokenWithApprovalAmount;

const USDT = {
  symbol: 'USDT',
  address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
  chainId: '0x1',
} as unknown as TokenWithApprovalAmount;

const buildSubscription = (
  paymentMethod: SubscriptionCryptoPaymentMethod,
): Subscription => ({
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
  currentPeriodStart: '2099-01-01',
  currentPeriodEnd: '2099-02-01',
  interval: RECURRING_INTERVALS.month,
  paymentMethod,
  isEligibleForSupport: true,
  cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
});

const renderRow = (subscription: Subscription) =>
  renderWithProvider(
    <PaymentMethodRow
      displayedShieldSubscription={subscription}
      onPaymentMethodChange={jest.fn()}
      handlePaymentError={jest.fn()}
      handlePaymentErrorInsufficientFunds={jest.fn()}
    />,
    configureMockStore([thunk])(mockState),
  );

const getLastModalProps = () =>
  jest.mocked(ShieldPaymentModal).mock.lastCall?.[0];

describe('PaymentMethodRow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useAvailableTokenBalances).mockReturnValue({
      availableTokenBalances: [USDC, USDT],
      pending: false,
      error: undefined,
    });
  });

  it('shows the paying token and leaves it out of the replacement tokens', () => {
    const { getByTestId } = renderRow(
      buildSubscription({
        type: PAYMENT_TYPES.byCrypto,
        crypto: {
          payerAddress: '0x0000000000000000000000000000000000000001',
          chainId: '0x1',
          tokenSymbol: 'USDC',
          tokenAddress: USDC.address,
        } as SubscriptionCryptoPaymentMethod['crypto'],
      }),
    );

    expect(getByTestId('shield-detail-payment-method')).toHaveTextContent(
      tEn('shieldTxDetails3DescriptionCrypto', ['USDC']),
    );
    expect(getLastModalProps()).toMatchObject({
      availableTokenBalances: [USDT],
      selectedToken: USDT,
    });
  });

  it('offers every available token when the crypto payment method has no crypto details', () => {
    const { getByTestId } = renderRow(
      buildSubscription({ type: PAYMENT_TYPES.byCrypto }),
    );

    expect(getByTestId('shield-detail-payment-method')).toBeEmptyDOMElement();
    expect(getByTestId('shield-detail-payment-method-button')).toBeEnabled();
    expect(getLastModalProps()).toMatchObject({
      availableTokenBalances: [USDC, USDT],
      selectedToken: USDC,
    });
  });
});
