import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import * as environment from '../environment';
import {
  getIsCoverageSubscriptionActive,
  getIsMoneyAccountPlusSubscriptionActive,
  getIsShieldSubscriptionActive,
  getIsSubscriptionActive,
  getMoneyAccountPlusSubscription,
  getShieldSubscription,
} from './subscription-utils';

jest.mock('../environment', () => ({
  getIsMetaMaskShieldFeatureEnabled: jest.fn(),
}));

const mockGetIsMetaMaskShieldFeatureEnabled = jest.mocked(
  environment.getIsMetaMaskShieldFeatureEnabled,
);

function createSubscription(
  productName: (typeof PRODUCT_TYPES)[keyof typeof PRODUCT_TYPES],
  status: (typeof SUBSCRIPTION_STATUSES)[keyof typeof SUBSCRIPTION_STATUSES],
): Subscription {
  return {
    id: `${productName}-${status}`,
    products: [{ name: productName }],
    status,
  } as Subscription;
}

describe('subscription-utils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetIsMetaMaskShieldFeatureEnabled.mockReturnValue(true);
  });

  describe('getShieldSubscription', () => {
    it('returns the shield subscription from an array', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.active,
      );
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(getShieldSubscription([plus, shield])).toBe(shield);
    });

    it('returns undefined when subscriptions is undefined', () => {
      expect(getShieldSubscription(undefined)).toBeUndefined();
    });
  });

  describe('getMoneyAccountPlusSubscription', () => {
    it('returns the plus subscription from an array', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.active,
      );
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(getMoneyAccountPlusSubscription([shield, plus])).toBe(plus);
    });

    it('returns the plus subscription when passed a single subscription', () => {
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(getMoneyAccountPlusSubscription(plus)).toBe(plus);
    });

    it('returns undefined when no plus subscription exists', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(getMoneyAccountPlusSubscription([shield])).toBeUndefined();
    });
  });

  describe('getIsSubscriptionActive', () => {
    it('returns true when the shield subscription is active', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(getIsSubscriptionActive([shield], PRODUCT_TYPES.SHIELD)).toBe(
        true,
      );
    });

    it('returns true when the plus subscription is active', () => {
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(
        getIsSubscriptionActive([plus], PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
      ).toBe(true);
    });

    it('returns false when the product subscription is paused', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.paused,
      );

      expect(getIsSubscriptionActive([shield], PRODUCT_TYPES.SHIELD)).toBe(
        false,
      );
    });

    it('returns false when the shield feature flag is disabled', () => {
      mockGetIsMetaMaskShieldFeatureEnabled.mockReturnValue(false);
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(
        getIsSubscriptionActive([plus], PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
      ).toBe(false);
    });
  });

  describe('getIsMoneyAccountPlusSubscriptionActive', () => {
    it('returns true when plus subscription is active and feature flag is enabled', () => {
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(
        getIsMoneyAccountPlusSubscriptionActive([plus], {
          subscriptionMoneyAccountOrangeEnabled: true,
        }),
      ).toBe(true);
    });

    it('returns false when subscriptionMoneyAccountOrangeEnabled is disabled', () => {
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(
        getIsMoneyAccountPlusSubscriptionActive([plus], {
          subscriptionMoneyAccountOrangeEnabled: false,
        }),
      ).toBe(false);
      expect(getIsMoneyAccountPlusSubscriptionActive([plus])).toBe(false);
    });

    it('returns false when plus subscription is paused', () => {
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.paused,
      );

      expect(
        getIsMoneyAccountPlusSubscriptionActive([plus], {
          subscriptionMoneyAccountOrangeEnabled: true,
        }),
      ).toBe(false);
    });

    it('returns false when plus subscription is canceled', () => {
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.canceled,
      );

      expect(
        getIsMoneyAccountPlusSubscriptionActive([plus], {
          subscriptionMoneyAccountOrangeEnabled: true,
        }),
      ).toBe(false);
    });

    it('returns false when shield feature flag is disabled', () => {
      mockGetIsMetaMaskShieldFeatureEnabled.mockReturnValue(false);
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(
        getIsMoneyAccountPlusSubscriptionActive([plus], {
          subscriptionMoneyAccountOrangeEnabled: true,
        }),
      ).toBe(false);
    });
  });

  describe('getIsCoverageSubscriptionActive', () => {
    it('returns true when only shield is active', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(getIsShieldSubscriptionActive([shield])).toBe(true);
      expect(getIsCoverageSubscriptionActive([shield])).toBe(true);
    });

    it('returns true when only plus is active and flag is enabled', () => {
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(
        getIsCoverageSubscriptionActive([plus], {
          subscriptionMoneyAccountOrangeEnabled: true,
        }),
      ).toBe(true);
      expect(
        getIsCoverageSubscriptionActive([plus], {
          subscriptionMoneyAccountOrangeEnabled: false,
        }),
      ).toBe(false);
    });

    it('returns true when both shield and plus are active', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.active,
      );
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.active,
      );

      expect(getIsCoverageSubscriptionActive([shield, plus])).toBe(true);
    });

    it('returns false when shield and plus are paused or inactive', () => {
      const shield = createSubscription(
        PRODUCT_TYPES.SHIELD,
        SUBSCRIPTION_STATUSES.paused,
      );
      const plus = createSubscription(
        PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
        SUBSCRIPTION_STATUSES.canceled,
      );

      expect(getIsCoverageSubscriptionActive([shield, plus])).toBe(false);
    });

    it('returns false when subscriptions is empty or undefined', () => {
      expect(getIsCoverageSubscriptionActive([])).toBe(false);
      expect(getIsCoverageSubscriptionActive(undefined)).toBe(false);
    });
  });
});
