import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
} from '@metamask/subscription-controller';
import { getMockContractInteractionConfirmState } from '../../../../../test/data/confirmations/helper';
import { renderHookWithConfirmContextProvider } from '../../../../../test/lib/confirmations/render-helpers';
import {
  COVERAGE_TYPE,
  useEnableShieldCoverageChecks,
} from './useEnableShieldCoverageChecks';

jest.mock('../../../../hooks/subscription/useSubscription', () => ({
  useUserSubscriptions: jest.fn(() => ({
    subscriptions: [],
    loading: false,
    error: null,
  })),
}));

describe('useEnableShieldCoverageChecks', () => {
  const { useUserSubscriptions } = jest.requireMock(
    '../../../../hooks/subscription/useSubscription',
  ) as { useUserSubscriptions: jest.Mock };

  beforeEach(() => {
    jest.resetModules();
    process.env.METAMASK_SHIELD_ENABLED = 'true';
    useUserSubscriptions.mockReturnValue({
      subscriptions: [],
      loading: false,
      error: null,
    });
  });

  afterAll(() => {
    process.env.METAMASK_SHIELD_ENABLED = 'false';
  });

  it('returns true when user has a SHIELD subscription and basic functionality is enabled', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      {
        metamask: {
          useExternalServices: true,
        },
      },
    );

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.coverage).toBe(COVERAGE_TYPE.shield);
  });

  it('returns false when user has a SHIELD subscription but Basic Functionality is disabled', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      {
        metamask: {
          useExternalServices: false,
        },
      },
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(false);
  });

  it('returns false when user has no SHIELD subscription and env flag is not true', () => {
    process.env.METAMASK_SHIELD_ENABLED = 'false';
    useUserSubscriptions.mockReturnValue({
      subscriptions: [],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      {
        metamask: {
          useExternalServices: true,
        },
      },
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(false);
  });

  it('returns false when env flag is false (even with active subscription)', () => {
    process.env.METAMASK_SHIELD_ENABLED = 'false';
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      {
        metamask: {
          useExternalServices: true,
        },
      },
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(false);
  });

  it('returns Plus coverage when the user has an active Money Account Plus subscription', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isShowCoverageIndicator).toBe(true);
    expect(result.current.coverage).toBe(COVERAGE_TYPE.plus);
  });

  it('returns the Plus label when the user has both Plus and Shield subscriptions', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.active,
        },
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.coverage).toBe(COVERAGE_TYPE.plus);
  });

  it('hides the coverage indicator when Plus is paused and there is no Shield subscription', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.paused,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isShowCoverageIndicator).toBe(false);
  });

  it('falls back to Shield coverage when Plus is paused and Shield is active', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.paused,
        },
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isShowCoverageIndicator).toBe(true);
    expect(result.current.coverage).toBe(COVERAGE_TYPE.shield);
  });

  it('returns paused Shield state when Plus and Shield are both paused', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.paused,
        },
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.paused,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(true);
    expect(result.current.isShowCoverageIndicator).toBe(true);
    expect(result.current.coverage).toBe(COVERAGE_TYPE.shield);
  });

  it('hides Plus coverage when basic functionality is disabled', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: { useExternalServices: false },
      }),
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isShowCoverageIndicator).toBe(false);
  });

  it('returns paused Shield state when Plus is active and basic functionality is disabled', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.active,
        },
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.paused,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: { useExternalServices: false },
      }),
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(true);
    expect(result.current.isShowCoverageIndicator).toBe(true);
    expect(result.current.coverage).toBe(COVERAGE_TYPE.shield);
  });

  it('returns Plus coverage without paused state when Plus is active and Shield is paused', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.active,
        },
        {
          products: [{ name: PRODUCT_TYPES.SHIELD }],
          status: SUBSCRIPTION_STATUSES.paused,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isShowCoverageIndicator).toBe(true);
    expect(result.current.coverage).toBe(COVERAGE_TYPE.plus);
  });

  it('hides Plus coverage when the Shield feature flag is off', () => {
    process.env.METAMASK_SHIELD_ENABLED = 'false';
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: true },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isShowCoverageIndicator).toBe(false);
  });

  it('hides Plus coverage when subscriptionMoneyAccountOrangeEnabled is off', () => {
    useUserSubscriptions.mockReturnValue({
      subscriptions: [
        {
          products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
          status: SUBSCRIPTION_STATUSES.active,
        },
      ],
      loading: false,
      error: null,
    });

    const { result } = renderHookWithConfirmContextProvider(
      () => useEnableShieldCoverageChecks(),
      getMockContractInteractionConfirmState({
        metamask: {
          useExternalServices: true,
          remoteFeatureFlags: { subscriptionMoneyAccountOrangeEnabled: false },
        },
      }),
    );

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isShowCoverageIndicator).toBe(false);
  });
});
