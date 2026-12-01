import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';
import { getUseExternalServices } from '../../selectors';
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
  const dispatch = useDispatch();
  const canFetch = Boolean(
    isBasicFunctionalityEnabled && isSignedIn && isUnlocked,
  );
  // A previous success must not count as settled when fetching is re-enabled.
  const request = useMemo(
    () => (canFetch ? { dispatch } : null),
    [canFetch, dispatch],
  );
  const [result, setResult] = useState<{
    request: NonNullable<typeof request>;
    membershipAwaitingSync: boolean;
  }>();

  useEffect(() => {
    if (!request) {
      return undefined;
    }
    const currentRequest = request;
    const { dispatch: requestDispatch } = currentRequest;
    let cancelled = false;

    async function refresh() {
      try {
        const subscriptions = await requestDispatch(getSubscriptions());
        if (cancelled || !Array.isArray(subscriptions)) {
          return;
        }
        try {
          await forceUpdateMetamaskState(requestDispatch);
        } catch {
          // Fall back to the debounced background state stream.
        }
        if (!cancelled) {
          setResult({
            request: currentRequest,
            // Don't offer an upsell before Redux reflects a known membership.
            membershipAwaitingSync: Boolean(
              findMoneyAccountPlusHubSubscription(subscriptions),
            ),
          });
        }
      } catch {
        // A failed fetch leaves access unknown unless cached membership is available.
      }
    }

    // refresh() handles its own errors.
    // eslint-disable-next-line no-void
    void refresh();
    return () => {
      cancelled = true;
    };
  }, [request]);

  // Once Redux shows the membership the flag is stale; a later drop must be Eligible.
  if (hasMembership && result?.membershipAwaitingSync) {
    setResult({ ...result, membershipAwaitingSync: false });
  }

  const isSubscriptionsSettled = result?.request === request;
  // The flag only stops acquisition; existing members keep access.
  if (hasMembership || hasEntitlement) {
    return {
      access: MoneyAccountPlusAccess.Subscriber,
      isSubscriptionsSettled,
    };
  }
  const isVerified = isSubscriptionsSettled && !result?.membershipAwaitingSync;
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
