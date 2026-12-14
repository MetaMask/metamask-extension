import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';
import { getMetaMaskHdKeyrings, getUseExternalServices } from '../../selectors';
import { selectIsSignedIn } from '../../selectors/identity/authentication';
import { selectProSubscriptionEnabled } from '../../selectors/money/money-account-feature-flags';
import {
  findMoneyAccountPlusHubSubscription,
  getHasAnyMoneyAccountPlusEntitlement,
  getHasMoneyAccountPlusHubMembership,
} from '../../selectors/subscription/subscription';
import {
  forceUpdateMetamaskState,
  getSubscriptions,
} from '../../store/actions';
import { useDispatch } from '../../store/hooks';

// Matches a short UI navigation window so remounts share one background check
// without hammering SubscriptionService or tripping its 30m circuit breaker.
const SUBSCRIPTIONS_CACHE_TTL_MS = 30_000;

const MONEY_ACCOUNT_PLUS_SUBSCRIPTIONS_QUERY_KEY = [
  'money-account-plus',
  'subscriptions-access',
] as const;

const getMoneyAccountPlusSubscriptionsQueryKey = (
  primaryKeyringId: string | undefined,
) => [...MONEY_ACCOUNT_PLUS_SUBSCRIPTIONS_QUERY_KEY, primaryKeyringId] as const;

type SubscriptionsRefreshResult = {
  verified: boolean;
  membershipAwaitingSync: boolean;
};

export enum MoneyAccountPlusAccess {
  Disabled = 'disabled',
  Subscriber = 'subscriber',
  Eligible = 'eligible',
  Unknown = 'unknown',
}

export type MoneyAccountPlusAccessState = {
  access: MoneyAccountPlusAccess;
  isSubscriptionsSettled: boolean;
};

/**
 * Resolves Money Plus access without treating an unverified empty cache as a non-member.
 *
 * @returns The access state and whether the current gated fetch succeeded.
 */
export function useMoneyAccountPlusAccessState(): MoneyAccountPlusAccessState {
  const enabled = useSelector(selectProSubscriptionEnabled);
  const isBasicFunctionalityEnabled = useSelector(getUseExternalServices);
  const isSignedIn = useSelector(selectIsSignedIn);
  const isUnlocked = useSelector(getIsUnlocked);
  const hasMembership = useSelector(getHasMoneyAccountPlusHubMembership);
  const hasEntitlement = useSelector(getHasAnyMoneyAccountPlusEntitlement);
  // Scopes the cache to the primary wallet so a restored or switched wallet never reads another wallet's result.
  const primaryKeyringId = useSelector(getMetaMaskHdKeyrings)?.[0]?.metadata.id;
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const canUseResult = Boolean(isBasicFunctionalityEnabled && isUnlocked);

  // Resolve to { verified: false } on failure instead of throwing so staleTime
  // cools down offline remounts too (React Query refetches error queries on mount).
  const { data, fetchStatus, dataUpdatedAt } =
    useQuery<SubscriptionsRefreshResult>({
      queryKey: getMoneyAccountPlusSubscriptionsQueryKey(primaryKeyringId),
      queryFn: async () => {
        try {
          const subscriptions = await dispatch(getSubscriptions());
          if (!Array.isArray(subscriptions)) {
            return { verified: false, membershipAwaitingSync: false };
          }
          try {
            await forceUpdateMetamaskState(dispatch);
          } catch {
            // Fall back to the debounced background state stream.
          }
          return {
            verified: true,
            // Don't offer an upsell before Redux reflects a known membership.
            membershipAwaitingSync: Boolean(
              findMoneyAccountPlusHubSubscription(subscriptions),
            ),
          };
        } catch {
          // A failed fetch leaves access unknown unless cached membership is available.
          return { verified: false, membershipAwaitingSync: false };
        }
      },
      enabled: canUseResult && Boolean(isSignedIn),
      staleTime: SUBSCRIPTIONS_CACHE_TTL_MS,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    });

  // A subscription change can sign out to refresh the token without invalidating the result.
  useEffect(() => {
    if (!canUseResult) {
      queryClient.removeQueries({
        queryKey: MONEY_ACCOUNT_PLUS_SUBSCRIPTIONS_QUERY_KEY,
      });
    }
  }, [canUseResult, queryClient]);

  // Once Redux shows the membership the flag is stale; a later drop must be Eligible.
  useEffect(() => {
    if (hasMembership && data?.membershipAwaitingSync) {
      queryClient.setQueryData<SubscriptionsRefreshResult>(
        getMoneyAccountPlusSubscriptionsQueryKey(primaryKeyringId),
        (prev) => (prev ? { ...prev, membershipAwaitingSync: false } : prev),
      );
    }
  }, [
    data?.membershipAwaitingSync,
    hasMembership,
    primaryKeyringId,
    queryClient,
  ]);

  // Read the cache entry directly: gcTime only starts after the last observer
  // unmounts, so it cannot tell us how old the result is. A missing timestamp
  // means there is no result yet, so treat it as stale.
  const isStale =
    !dataUpdatedAt ||
    Boolean(
      queryClient
        .getQueryCache()
        .find({
          queryKey: getMoneyAccountPlusSubscriptionsQueryKey(primaryKeyringId),
          exact: true,
        })
        ?.isStaleByTime(SUBSCRIPTIONS_CACHE_TTL_MS),
    );
  // While signed out the query cannot refetch, so an expired result must not
  // count as verified. Signed-in sessions refresh on their own.
  const isSubscriptionsSettled = Boolean(
    canUseResult &&
    fetchStatus === 'idle' &&
    data?.verified &&
    (isSignedIn || !isStale),
  );
  // The flag only stops acquisition; existing members keep access.
  if (hasMembership || hasEntitlement) {
    return {
      access: MoneyAccountPlusAccess.Subscriber,
      isSubscriptionsSettled,
    };
  }
  const isVerified = isSubscriptionsSettled && !data?.membershipAwaitingSync;
  // Disabled, like Eligible, needs a verified non-member: a cross-client member
  // must not look like a non-member while the fetch is pending or has failed.
  let access = MoneyAccountPlusAccess.Unknown;
  if (isVerified) {
    access = enabled
      ? MoneyAccountPlusAccess.Eligible
      : MoneyAccountPlusAccess.Disabled;
  }
  return { access, isSubscriptionsSettled: isVerified };
}

/**
 * @returns Which Money Plus experience the current user can access.
 */
export function useMoneyAccountPlusAccess(): MoneyAccountPlusAccess {
  return useMoneyAccountPlusAccessState().access;
}
