import { it } from '@jest/globals';
import {
  getDefaultSubscriptionControllerState,
  MoneyAccountFeature,
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import {
  getHasAnyMoneyAccountPlusEntitlement,
  getHasMoneyAccountPremiumApyEntitlement,
  findMoneyAccountPlusHubSubscription,
  getHasMoneyAccountPlusHubMembership,
  getIsMoneyAccountPlusSubscriber,
  getLastSubscriptionByProduct,
  getLatestShieldSubscription,
  getShieldSubscriptionError,
  getSubscriptionByProduct,
} from './subscription';

const makeState = (overrides = {}) => ({
  metamask: {
    ...getDefaultSubscriptionControllerState(),
    showShieldEntryModalOnce: null,
    ...overrides,
  },
});

const shield = {
  products: [{ name: PRODUCT_TYPES.SHIELD }],
  status: SUBSCRIPTION_STATUSES.active,
} as Subscription;
const money = {
  products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
  status: SUBSCRIPTION_STATUSES.provisional,
} as Subscription;

describe('product subscription selectors', () => {
  it('separates current and last subscriptions by product', () => {
    const state = makeState({
      subscriptions: [money, shield],
      lastSubscription: money,
    });

    expect(getSubscriptionByProduct(state, PRODUCT_TYPES.SHIELD)).toBe(shield);
    expect(
      getSubscriptionByProduct(state, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
    ).toBe(money);
    expect(
      getLastSubscriptionByProduct(state, PRODUCT_TYPES.SHIELD),
    ).toBeUndefined();
    expect(
      getLastSubscriptionByProduct(state, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
    ).toBe(money);
    expect(getLatestShieldSubscription(state)).toBe(shield);
    expect(
      getLatestShieldSubscription(makeState({ lastSubscription: money })),
    ).toBeUndefined();
  });

  it('counts provisional Money Plus subscriptions but not active Shield subscriptions', () => {
    expect(
      getIsMoneyAccountPlusSubscriber(
        makeState({ subscriptions: [shield, money] }),
      ),
    ).toBe(true);
    expect(
      getIsMoneyAccountPlusSubscriber(makeState({ subscriptions: [shield] })),
    ).toBe(false);
  });

  it.each([{ productEntitlements: {} }, { productEntitlements: undefined }])(
    'fails closed with no Money Plus entitlements (%p)',
    (overrides) => {
      const state = makeState(overrides);
      expect(getHasAnyMoneyAccountPlusEntitlement(state)).toBe(false);
      expect(getHasMoneyAccountPremiumApyEntitlement(state)).toBe(false);
    },
  );

  it('keeps management available for an active Money Plus member without entitlements', () => {
    const state = makeState({
      subscriptions: [{ ...money, status: SUBSCRIPTION_STATUSES.active }],
      productEntitlements: {},
    });

    expect(getHasMoneyAccountPlusHubMembership(state)).toBe(true);
    expect(getHasAnyMoneyAccountPlusEntitlement(state)).toBe(false);
    expect(getHasMoneyAccountPremiumApyEntitlement(state)).toBe(false);
  });

  it.each([
    [SUBSCRIPTION_STATUSES.active, SUBSCRIPTION_STATUSES.paused, true],
    [SUBSCRIPTION_STATUSES.paused, SUBSCRIPTION_STATUSES.active, false],
  ])(
    'keeps Money Plus (%s) separate from Shield (%s)',
    (moneyStatus, shieldStatus, activeMoney) => {
      const moneySubscription = { ...money, status: moneyStatus };
      const shieldSubscription = { ...shield, status: shieldStatus };
      const state = makeState({
        subscriptions: [shieldSubscription, moneySubscription],
      });

      expect(
        findMoneyAccountPlusHubSubscription(state.metamask.subscriptions),
      ).toBe(moneySubscription);
      expect(getIsMoneyAccountPlusSubscriber(state)).toBe(activeMoney);
      expect(getLatestShieldSubscription(state)).toBe(shieldSubscription);
    },
  );

  it('recognizes Money Plus members and entitlements with acquisition off', () => {
    const state = makeState({
      remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: false },
      subscriptions: [{ ...money, status: SUBSCRIPTION_STATUSES.active }],
      productEntitlements: {
        [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
          entitlements: { [MoneyAccountFeature.PremiumApy]: true },
        },
      },
    });

    expect(getHasMoneyAccountPlusHubMembership(state)).toBe(true);
    expect(getIsMoneyAccountPlusSubscriber(state)).toBe(true);
    expect(getHasAnyMoneyAccountPlusEntitlement(state)).toBe(true);
    expect(getHasMoneyAccountPremiumApyEntitlement(state)).toBe(true);
  });

  it('reads the Money Plus premium APY entitlement without an active subscription', () => {
    const state = makeState({
      productEntitlements: {
        [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
          entitlements: { [MoneyAccountFeature.PremiumApy]: true },
        },
      },
    });
    expect(getHasAnyMoneyAccountPlusEntitlement(state)).toBe(true);
    expect(getHasMoneyAccountPremiumApyEntitlement(state)).toBe(true);
    expect(getIsMoneyAccountPlusSubscriber(state)).toBe(false);
  });
});

describe('Money Plus hub selectors', () => {
  it.each([
    SUBSCRIPTION_STATUSES.active,
    SUBSCRIPTION_STATUSES.trialing,
    SUBSCRIPTION_STATUSES.provisional,
    SUBSCRIPTION_STATUSES.paused,
    SUBSCRIPTION_STATUSES.unpaid,
    SUBSCRIPTION_STATUSES.pastDue,
    SUBSCRIPTION_STATUSES.awaitingFunds,
  ])('selects a Money Plus membership with status %s', (status) => {
    const subscription = { ...money, status };
    const state = makeState({ subscriptions: [subscription] });

    expect(
      findMoneyAccountPlusHubSubscription(state.metamask.subscriptions),
    ).toBe(subscription);
    expect(getHasMoneyAccountPlusHubMembership(state)).toBe(true);
  });

  it.each([
    SUBSCRIPTION_STATUSES.canceled,
    SUBSCRIPTION_STATUSES.incomplete,
    SUBSCRIPTION_STATUSES.incompleteExpired,
  ])('does not grant Money Plus membership for status %s', (status) => {
    const state = makeState({ subscriptions: [{ ...money, status }, shield] });

    expect(
      findMoneyAccountPlusHubSubscription(state.metamask.subscriptions),
    ).toBeUndefined();
    expect(getHasMoneyAccountPlusHubMembership(state)).toBe(false);
  });

  it('skips an earlier canceled Money Plus subscription in favor of a hub subscription', () => {
    const subscription = { ...money, status: SUBSCRIPTION_STATUSES.pastDue };
    const state = makeState({
      subscriptions: [
        { ...money, status: SUBSCRIPTION_STATUSES.canceled },
        shield,
        subscription,
      ],
    });

    expect(
      findMoneyAccountPlusHubSubscription(state.metamask.subscriptions),
    ).toBe(subscription);
    expect(getHasMoneyAccountPlusHubMembership(state)).toBe(true);
  });

  it('ignores entitlements and historical subscriptions without a current subscription', () => {
    const state = makeState({
      lastSubscription: money,
      productEntitlements: {
        [PRODUCT_TYPES.MONEY_ACCOUNT_PLUS]: {
          entitlements: { [MoneyAccountFeature.PremiumApy]: true },
        },
      },
    });

    expect(
      findMoneyAccountPlusHubSubscription(state.metamask.subscriptions),
    ).toBeUndefined();
    expect(getHasMoneyAccountPlusHubMembership(state)).toBe(false);
  });
});

describe('getShieldSubscriptionError', () => {
  it('returns the error object when set', () => {
    const state = {
      metamask: {
        shieldSubscriptionError: {
          message: 'payer address is already used by another customer',
          code: 'payer_address_already_used',
        },
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = getShieldSubscriptionError(state as any);
    expect(result).toStrictEqual({
      message: 'payer address is already used by another customer',
      code: 'payer_address_already_used',
    });
  });

  it('returns error object without code', () => {
    const state = {
      metamask: {
        shieldSubscriptionError: {
          message: 'some error',
        },
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = getShieldSubscriptionError(state as any);
    expect(result).toStrictEqual({ message: 'some error' });
  });

  it('returns null when no error is set', () => {
    const state = {
      metamask: {
        shieldSubscriptionError: null,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = getShieldSubscriptionError(state as any);
    expect(result).toBeNull();
  });

  it('returns null when shieldSubscriptionError is undefined', () => {
    const state = {
      metamask: {},
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = getShieldSubscriptionError(state as any);
    expect(result).toBeNull();
  });
});
