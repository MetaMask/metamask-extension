import React from 'react';
import { it } from '@jest/globals';
import { createDeferredPromise } from '@metamask/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useSelector } from 'react-redux';
import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
} from '@metamask/subscription-controller';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';
import { getMetaMaskHdKeyrings, getUseExternalServices } from '../../selectors';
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

let queryClient: QueryClient;

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(QueryClientProvider, { client: queryClient }, children);

const renderAccessHook = (callback = useMoneyAccountPlusAccessState) =>
  renderHook(callback, { wrapper });

function mockAccess({
  enabled = true,
  externalServices = true,
  signedIn = true,
  unlocked = true,
  member = false,
  entitlement = false,
  keyringId = 'keyring-1',
} = {}) {
  const values = new Map<unknown, unknown>([
    [selectProSubscriptionEnabled, enabled],
    [getUseExternalServices, externalServices],
    [selectIsSignedIn, signedIn],
    [getIsUnlocked, unlocked],
    [getHasMoneyAccountPlusHubMembership, member],
    [getHasAnyMoneyAccountPlusEntitlement, entitlement],
    [getMetaMaskHdKeyrings, keyringId ? [{ metadata: { id: keyringId } }] : []],
  ]);
  jest
    .mocked(useSelector)
    .mockImplementation((selector) => values.get(selector));
}

beforeEach(() => {
  jest.resetAllMocks();
  queryClient = new QueryClient();
  jest.mocked(useDispatch).mockReturnValue(dispatch);
  jest.mocked(getSubscriptions).mockReturnValue(fetchSubscriptions);
  dispatch.mockResolvedValue([]);
  mockAccess();
});

afterEach(() => {
  queryClient.clear();
});

it.each([{ member: true }, { entitlement: true }])(
  'keeps subscriber access and refreshes when acquisition is off (%p)',
  async (cached) => {
    mockAccess({ enabled: false, ...cached });
    const { result } = renderAccessHook();
    expect(result.current.access).toBe(Access.Subscriber);
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(fetchSubscriptions),
    );
  },
);

it('disables access for a non-member when acquisition is off', async () => {
  mockAccess({ enabled: false });
  const { result } = renderAccessHook();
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
  const { result } = renderAccessHook();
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
    const { result } = renderAccessHook();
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
  const { result } = renderAccessHook();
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
  const { result, rerender } = renderAccessHook(() => {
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
  const { result, rerender } = renderAccessHook();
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
  const { result } = renderAccessHook();
  await waitFor(() =>
    expect(result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    }),
  );
});

it('keeps a verified non-member result across a sign-out during state sync', async () => {
  const sync = createDeferredPromise<void>();
  jest.mocked(forceUpdateMetamaskState).mockReturnValue(sync.promise);
  const { result, rerender } = renderAccessHook();
  await waitFor(() =>
    expect(forceUpdateMetamaskState).toHaveBeenCalledWith(dispatch),
  );

  mockAccess({ signedIn: false });
  rerender();
  sync.resolve();
  await waitFor(() =>
    expect(result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    }),
  );

  mockAccess();
  rerender();
  expect(result.current.isSubscriptionsSettled).toBe(true);
  expect(dispatch).toHaveBeenCalledTimes(1);
});

it('does not offer an upsell before a fetched membership reaches Redux', async () => {
  dispatch.mockResolvedValue([
    {
      status: SUBSCRIPTION_STATUSES.active,
      products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
    },
  ]);
  const { result, rerender } = renderAccessHook();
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

  // Remounting within the cache window must also reflect the cleared flag.
  const remounted = renderAccessHook();
  expect(remounted.result.current).toStrictEqual({
    access: Access.Eligible,
    isSubscriptionsSettled: true,
  });
});

it('reuses a recent settled result across remounts until the cache window expires', async () => {
  let now = 1_000_000;
  const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
  try {
    const first = renderAccessHook();
    await waitFor(() =>
      expect(first.result.current).toStrictEqual({
        access: Access.Eligible,
        isSubscriptionsSettled: true,
      }),
    );
    first.unmount();

    now += 10_000;
    const second = renderAccessHook();
    expect(second.result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(forceUpdateMetamaskState).toHaveBeenCalledTimes(1);
    second.unmount();

    now += 30_000;
    const refresh = createDeferredPromise<[]>();
    dispatch.mockReturnValueOnce(refresh.promise);
    const third = renderAccessHook();
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(third.result.current).toStrictEqual({
      access: Access.Unknown,
      isSubscriptionsSettled: false,
    });

    refresh.resolve([]);
    await waitFor(() =>
      expect(third.result.current).toStrictEqual({
        access: Access.Eligible,
        isSubscriptionsSettled: true,
      }),
    );
  } finally {
    nowSpy.mockRestore();
  }
});

it('shares one in-flight fetch across concurrent mounts', async () => {
  let resolveFetch: ((value: unknown[]) => void) | undefined;
  dispatch.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
  );

  const first = renderAccessHook();
  const second = renderAccessHook();

  expect(dispatch).toHaveBeenCalledTimes(1);
  resolveFetch?.([]);

  await waitFor(() => {
    expect(first.result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    });
    expect(second.result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    });
  });
  expect(forceUpdateMetamaskState).toHaveBeenCalledTimes(1);
});

it('does not repeat failed fetches on remount within the cache window', async () => {
  let now = 1_000_000;
  const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
  try {
    dispatch.mockRejectedValue(new Error('Offline'));
    const first = renderAccessHook();
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    first.unmount();

    now += 5_000;
    const second = renderAccessHook();
    await act(async () => {
      await Promise.resolve();
    });
    expect(second.result.current).toStrictEqual({
      access: Access.Unknown,
      isSubscriptionsSettled: false,
    });
    second.unmount();

    now += 5_000;
    const third = renderAccessHook();
    await act(async () => {
      await Promise.resolve();
    });
    expect(third.result.current).toStrictEqual({
      access: Access.Unknown,
      isSubscriptionsSettled: false,
    });
    third.unmount();
    expect(dispatch).toHaveBeenCalledTimes(1);

    now += 30_000;
    dispatch.mockResolvedValue([]);
    const fourth = renderAccessHook();
    await waitFor(() =>
      expect(fourth.result.current).toStrictEqual({
        access: Access.Eligible,
        isSubscriptionsSettled: true,
      }),
    );
    expect(dispatch).toHaveBeenCalledTimes(2);
  } finally {
    nowSpy.mockRestore();
  }
});

it('drops an in-flight fetch when fetching is disabled and ignores its late result', async () => {
  let resolveFirst: ((value: unknown[]) => void) | undefined;
  let resolveSecond: ((value: unknown[]) => void) | undefined;
  dispatch
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
    );

  const { result, rerender } = renderAccessHook();
  expect(dispatch).toHaveBeenCalledTimes(1);

  mockAccess({ unlocked: false });
  rerender();

  mockAccess();
  rerender();
  expect(dispatch).toHaveBeenCalledTimes(2);

  await act(async () => {
    resolveFirst?.([]);
    await Promise.resolve();
  });
  expect(result.current).toStrictEqual({
    access: Access.Unknown,
    isSubscriptionsSettled: false,
  });

  await act(async () => {
    resolveSecond?.([]);
    await Promise.resolve();
  });
  await waitFor(() =>
    expect(result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    }),
  );
});

it('does not reuse a cached non-member result for a different wallet after unmount', async () => {
  const first = renderAccessHook();
  await waitFor(() =>
    expect(first.result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    }),
  );
  first.unmount();

  mockAccess({ keyringId: 'keyring-2', signedIn: false });
  const restoredSignedOut = renderAccessHook();
  expect(restoredSignedOut.result.current).toStrictEqual({
    access: Access.Unknown,
    isSubscriptionsSettled: false,
  });
  expect(dispatch).toHaveBeenCalledTimes(1);

  mockAccess({ keyringId: 'keyring-2', signedIn: true });
  restoredSignedOut.rerender();
  await waitFor(() =>
    expect(restoredSignedOut.result.current).toStrictEqual({
      access: Access.Eligible,
      isSubscriptionsSettled: true,
    }),
  );
  expect(dispatch).toHaveBeenCalledTimes(2);
});

it('does not reuse a stale cached result on a signed-out remount', async () => {
  let now = 1_000_000;
  const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
  try {
    const first = renderAccessHook();
    await waitFor(() =>
      expect(first.result.current).toStrictEqual({
        access: Access.Eligible,
        isSubscriptionsSettled: true,
      }),
    );

    // Stay mounted past the TTL before unmounting so gcTime has not elapsed.
    now += 30_000;
    first.unmount();

    mockAccess({ signedIn: false });
    const remounted = renderAccessHook();
    expect(remounted.result.current).toStrictEqual({
      access: Access.Unknown,
      isSubscriptionsSettled: false,
    });
  } finally {
    nowSpy.mockRestore();
  }
});
