import {
  PRODUCT_TYPES,
  PAYMENT_TYPES,
  ProductType,
  Subscription,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  CANCEL_TYPES,
} from '@metamask/subscription-controller';
import { getShieldGatewayConfig } from './shield';

const mockLoadShieldConfig = jest.fn();

jest.mock('./config', () => ({
  loadShieldConfig: () => mockLoadShieldConfig(),
}));

const createMockSubscription = (
  productType: ProductType,
  status: Subscription['status'] = SUBSCRIPTION_STATUSES.active,
): Subscription => ({
  id: `sub_${productType}`,
  products: [
    {
      name: productType,
      currency: 'usd',
      unitAmount: 900,
      unitDecimals: 2,
    },
  ],
  currentPeriodStart: '2024-01-01T00:00:00Z',
  currentPeriodEnd: '2024-02-01T00:00:00Z',
  status,
  interval: RECURRING_INTERVALS.month,
  paymentMethod: {
    type: PAYMENT_TYPES.byCard,
    card: {
      brand: 'visa',
      displayBrand: 'visa',
      last4: '1234',
    },
  },
  isEligibleForSupport: true,
  cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
});

const setup = ({
  isShieldEnabled = true,
  shieldSubscription,
  plusSubscription,
  gatewayUrl = 'https://shield.example.com',
}: {
  isShieldEnabled?: boolean;
  shieldSubscription?: Subscription;
  plusSubscription?: Subscription;
  gatewayUrl?: string | null;
} = {}) => {
  process.env.METAMASK_SHIELD_ENABLED = isShieldEnabled ? 'true' : 'false';

  mockLoadShieldConfig.mockReturnValue({
    subscriptionApiUrl: 'https://subscription.api.cx.metamask.io',
    gatewayUrl: gatewayUrl ?? undefined,
  });

  const subscriptionsByProduct: Partial<Record<ProductType, Subscription>> = {
    [PRODUCT_TYPES.SHIELD]: shieldSubscription,
    [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: plusSubscription,
  };

  return {
    gatewayUrl,
    mockGetToken: jest.fn().mockResolvedValue('token'),
    mockGetSubscriptionByProduct: jest.fn(
      (productType: ProductType) => subscriptionsByProduct[productType],
    ),
    targetUrl: 'https://example.com',
  };
};

describe('getShieldGatewayConfig', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the correct config when the feature is enabled and the Shield subscription is active', async () => {
    const {
      gatewayUrl,
      targetUrl,
      mockGetToken,
      mockGetSubscriptionByProduct,
    } = setup({
      shieldSubscription: createMockSubscription(PRODUCT_TYPES.SHIELD),
    });

    const config = await getShieldGatewayConfig(
      mockGetToken,
      mockGetSubscriptionByProduct,
      targetUrl,
    );
    expect(config).toStrictEqual({
      newUrl: `${gatewayUrl}/proxy?url=${encodeURIComponent(targetUrl)}`,
      authorization: 'Bearer token',
    });
  });

  it('returns the correct config when the feature is enabled and the Money Account Plus subscription is active', async () => {
    const {
      gatewayUrl,
      targetUrl,
      mockGetToken,
      mockGetSubscriptionByProduct,
    } = setup({
      plusSubscription: createMockSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      ),
    });

    const config = await getShieldGatewayConfig(
      mockGetToken,
      mockGetSubscriptionByProduct,
      targetUrl,
      { remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true } },
    );
    expect(config).toStrictEqual({
      newUrl: `${gatewayUrl}/proxy?url=${encodeURIComponent(targetUrl)}`,
      authorization: 'Bearer token',
    });
  });

  it('returns the original url when Plus is active but subscriptionMoneyAccountOrangeEnabled is disabled', async () => {
    const { targetUrl, mockGetToken, mockGetSubscriptionByProduct } = setup({
      plusSubscription: createMockSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      ),
    });

    const config = await getShieldGatewayConfig(
      mockGetToken,
      mockGetSubscriptionByProduct,
      targetUrl,
      { remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: false } },
    );
    expect(config).toStrictEqual({
      newUrl: targetUrl,
      authorization: undefined,
    });
  });

  it('returns the correct config when the feature is disabled', async () => {
    const { targetUrl, mockGetToken, mockGetSubscriptionByProduct } = setup({
      isShieldEnabled: false,
      shieldSubscription: createMockSubscription(PRODUCT_TYPES.SHIELD),
      plusSubscription: createMockSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      ),
    });

    const config = await getShieldGatewayConfig(
      mockGetToken,
      mockGetSubscriptionByProduct,
      targetUrl,
    );
    expect(config).toStrictEqual({
      newUrl: targetUrl,
      authorization: undefined,
    });
  });

  it('returns the correct config when the feature is enabled but no coverage subscription is active', async () => {
    const { targetUrl, mockGetToken, mockGetSubscriptionByProduct } = setup({
      shieldSubscription: createMockSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.canceled,
      ),
    });

    const config = await getShieldGatewayConfig(
      mockGetToken,
      mockGetSubscriptionByProduct,
      targetUrl,
    );
    expect(config).toStrictEqual({
      newUrl: targetUrl,
      authorization: undefined,
    });
  });

  it('returns the correct config when the token cannot be retrieved', async () => {
    const { targetUrl, mockGetToken, mockGetSubscriptionByProduct } = setup({
      shieldSubscription: createMockSubscription(PRODUCT_TYPES.SHIELD),
    });
    mockGetToken.mockRejectedValue(new Error('Failed to get token'));

    const config = await getShieldGatewayConfig(
      mockGetToken,
      mockGetSubscriptionByProduct,
      targetUrl,
    );
    expect(config).toStrictEqual({
      newUrl: targetUrl,
      authorization: undefined,
    });
  });

  it('throws an error if the feature is enabled but the gateway URL is not set', async () => {
    const { targetUrl, mockGetToken, mockGetSubscriptionByProduct } = setup({
      gatewayUrl: null,
      shieldSubscription: createMockSubscription(PRODUCT_TYPES.SHIELD),
    });

    await expect(
      getShieldGatewayConfig(
        mockGetToken,
        mockGetSubscriptionByProduct,
        targetUrl,
      ),
    ).rejects.toThrow('Shield gateway URL is not set');
  });
});
