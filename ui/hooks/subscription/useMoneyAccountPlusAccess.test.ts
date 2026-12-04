import { it } from '@jest/globals';
import { renderHook, waitFor } from '@testing-library/react';
import { useSelector } from 'react-redux';
import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
} from '@metamask/subscription-controller';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';
import { getUseExternalServices } from '../../selectors';
import { selectIsSignedIn } from '../../selectors/identity/authentication';
import { selectProSubscriptionEnabled } from '../../selectors/money/money-account-feature-flags';
import {
  getHasAnyMoneyAccountPlusEntitlement,
  getHasMoneyAccountPlusHubMembership,
} from '../../selectors/subscription/subscription';
import {
  forceUpdateMetamaskState,
  getSubscriptions,
} from '../../store/actions';
import { useDispatch } from '../../store/hooks';
import {
  MoneyAccountPlusAccess as Access,
  useMoneyAccountPlusAccessState,
} from './useMoneyAccountPlusAccess';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../store/hooks', () => ({ useDispatch: jest.fn() }));
jest.mock('../../store/actions', () => ({
  getSubscriptions: jest.fn(),
  forceUpdateMetamaskState: jest.fn(),
}));

const dispatch = jest.fn();
const fetchSubscriptions = jest.fn();

function mockAccess({
  enabled = true,
  externalServices = true,
  signedIn = true,
  unlocked = true,
  member = false,
  entitlement = false,
} = {}) {
  const values = new Map<unknown, boolean>([
    [selectProSubscriptionEnabled, enabled],
    [getUseExternalServices, externalServices],
    [selectIsSignedIn, signedIn],
    [getIsUnlocked, unlocked],
    [getHasMoneyAccountPlusHubMembership, member],
    [getHasAnyMoneyAccountPlusEntitlement, entitlement],
  ]);
  jest
    .mocked(useSelector)
    .mockImplementation((selector) => values.get(selector));
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useDispatch).mockReturnValue(dispatch);
  jest.mocked(getSubscriptions).mockReturnValue(fetchSubscriptions);
  dispatch.mockResolvedValue([]);
  mockAccess();
});

it.each([{ member: true }, { entitlement: true }])(
  'keeps subscriber access and refreshes when acquisition is off (%p)',
  async (cached) => {
    mockAccess({ enabled: false, ...cached });
    const { result } = renderHook(useMoneyAccountPlusAccessState);
    expect(result.current.access).toBe(Access.Subscriber);
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(fetchSubscriptions),
    );
  },
);

it('disables access for a non-member when acquisition is off', async () => {
  mockAccess({ enabled: false });
  const { result } = renderHook(useMoneyAccountPlusAccessState);
  await waitFor(() =>
    expect(result.current).toStrictEqual({
      access: Access.Disabled,
      isSubscriptionsSettled: true,
    }),
  );
});

it('keeps access unknown, not disabled, until a non-member is verified when acquisition is off', async () => {
  mockAccess({ enabled: false });
  dispatch.mockRejectedValue(new Error('Offline'));
  const { result } = renderHook(useMoneyAccountPlusAccessState);
  expect(result.current.access).toBe(Access.Unknown);
  await waitFor(() =>
    expect(dispatch).toHaveBeenCalledWith(fetchSubscriptions),
  );
  expect(result.current).toStrictEqual({
    access: Access.Unknown,
    isSubscriptionsSettled: false,
  });
});

it.each([{ member: true }, { entitlement: true }])(
  'keeps subscriber access while a fetch is pending or fails (%p)',
  async (cached) => {
    mockAccess(cached);
    dispatch.mockRejectedValue(new Error('Offline'));
    const { result } = renderHook(useMoneyAccountPlusAccessState);
    expect(result.current).toStrictEqual({
      access: Access.Subscriber,
      isSubscriptionsSettled: false,
    });
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(fetchSubscriptions),
    );
    expect(result.current).toStrictEqual({
      access: Access.Subscriber,
      isSubscriptionsSettled: false,
    });
  },
);

it('keeps empty state unknown when subscriptions cannot be fetched', async () => {
  dispatch.mockRejectedValue(new Error('Offline'));
  const { result } = renderHook(useMoneyAccountPlusAccessState);
  await waitFor(() =>
    expect(dispatch).toHaveBeenCalledWith(fetchSubscriptions),
  );
  expect(result.current).toStrictEqual({
    access: Access.Unknown,
    isSubscriptionsSettled: false,
  });
});

it('waits for a new successful fetch when fetching is enabled or re-enabled', async () => {
  mockAccess({ unlocked: false });
  const renders: Access[] = [];
  const { result, rerender } = renderHook(() => {
    const state = useMoneyAccountPlusAccessState();
    renders.push(state.access);
    return state;
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    mockAccess();
    const firstEnabledRender = renders.length;
    rerender();
    expect(renders[firstEnabledRender]).toBe(Access.Unknown);
    expect(result.current.isSubscriptionsSettled).toBe(false);
    await waitFor(() =>
      expect(result.current).toStrictEqual({
        access: Access.Eligible,
        isSubscriptionsSettled: true,
      }),
    );
    mockAccess({ unlocked: false });
    rerender();
  }
});

it.each([
  { externalServices: false },
  { signedIn: false },
  { unlocked: false },
])('does not fetch while gated (%p)', (gate) => {
  mockAccess(gate);
  const { result, rerender } = renderHook(useMoneyAccountPlusAccessState);
  expect(result.current.access).toBe(Access.Unknown);
  mockAccess({ ...gate, member: true });
  rerender();
  expect(result.current.access).toBe(Access.Subscriber);
  expect(dispatch).not.toHaveBeenCalled();
});

it('settles after a successful empty fetch even when the immediate state sync fails', async () => {
  jest
    .mocked(forceUpdateMetamaskState)
    .mockRejectedValue(new Error('State sync failed'));
  const { result } = renderHook(useMoneyAccountPlusAccessState);
  await waitFor(() =>
    expect(result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    }),
  );
});

it('does not offer an upsell before a fetched membership reaches Redux', async () => {
  dispatch.mockResolvedValue([
    {
      status: SUBSCRIPTION_STATUSES.active,
      products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
    },
  ]);
  const { result, rerender } = renderHook(useMoneyAccountPlusAccessState);
  await waitFor(() =>
    expect(forceUpdateMetamaskState).toHaveBeenCalledWith(dispatch),
  );
  expect(result.current).toStrictEqual({
    access: Access.Unknown,
    isSubscriptionsSettled: false,
  });
  mockAccess({ member: true });
  rerender();
  expect(result.current).toStrictEqual({
    access: Access.Subscriber,
    isSubscriptionsSettled: true,
  });

  // The membership later ends: access must not stay stuck on Unknown.
  mockAccess({ member: false });
  rerender();
  expect(result.current).toStrictEqual({
    access: Access.Eligible,
    isSubscriptionsSettled: true,
  });
});
