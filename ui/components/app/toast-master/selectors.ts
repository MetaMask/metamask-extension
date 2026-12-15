import { PRIVACY_POLICY_DATE } from '../../../helpers/constants/privacy-policy';
import { MetaMaskReduxState } from '../../../store/store';
import { StorageWriteErrorType } from '../../../../shared/constants/errors';
import {
  getIsShieldSubscriptionEndingSoon,
  getIsShieldSubscriptionPaused,
} from '../../../../shared/lib/shield';
import { getUserSubscriptions } from '../../../selectors/subscription';
import { getIsPrivacyToastRecent } from './utils';

type State = {
  appState: Partial<
    Pick<MetaMaskReduxState['appState'], 'showInfuraSwitchToast'>
  >;
  metamask: Partial<
    Pick<
      MetaMaskReduxState['metamask'],
      | 'newPrivacyPolicyToastClickedOrClosed'
      | 'newPrivacyPolicyToastShownDate'
      | 'onboardingDate'
      | 'shieldEndingToastLastClickedOrClosed'
      | 'shieldPausedToastLastClickedOrClosed'
      | 'consentDecisionMade'
      | 'optedIn'
      | 'remoteFeatureFlags'
      | 'pna25Acknowledged'
      | 'completedOnboarding'
      | 'storageWriteErrorType'
      | 'isUnlocked'
    >
  > &
    Partial<
      Pick<
        Parameters<typeof getUserSubscriptions>[0]['metamask'],
        'subscriptions'
      >
    >;
};

/**
 * Determines if the privacy policy toast should be shown based on the current
 * date and whether the new privacy policy toast was clicked or closed.
 *
 * Returns a primitive boolean so React-Redux's default `===` comparison
 * prevents unnecessary re-renders without custom memoization.
 *
 * @param state - The application state containing the privacy policy data.
 * @returns True if the toast should be shown.
 */
export function selectShowPrivacyPolicyToast(
  state: Pick<State, 'metamask'>,
): boolean {
  const {
    newPrivacyPolicyToastClickedOrClosed,
    newPrivacyPolicyToastShownDate,
    onboardingDate,
  } = state.metamask || {};

  const newPrivacyPolicyDate = new Date(PRIVACY_POLICY_DATE);
  const currentDate = new Date(Date.now());

  return (
    !newPrivacyPolicyToastClickedOrClosed &&
    currentDate >= newPrivacyPolicyDate &&
    getIsPrivacyToastRecent(newPrivacyPolicyToastShownDate) &&
    (!onboardingDate || onboardingDate < newPrivacyPolicyDate.valueOf())
  );
}

/**
 * Reads the date the privacy policy toast was last shown from state.
 *
 * @param state - The application state.
 * @returns The timestamp, or null/undefined if never shown.
 */
export function selectNewPrivacyPolicyToastShownDate(
  state: Pick<State, 'metamask'>,
): number | null | undefined {
  return state.metamask?.newPrivacyPolicyToastShownDate;
}

/**
 * Retrieves user preference to see the "Updated to MetaMask default" toast
 *
 * @param state - Redux state object.
 * @returns Boolean preference value
 */
export function selectShowInfuraSwitchToast(
  state: Pick<State, 'appState'>,
): boolean {
  return Boolean(state.appState.showInfuraSwitchToast);
}

/**
 * Retrieves user preference to see the "Shield Payment Declined" toast
 *
 * @param state - Redux state object.
 * @returns Boolean preference value
 */
export function selectShowShieldPausedToast(
  state: Pick<State, 'metamask'>,
): boolean {
  return !state.metamask.shieldPausedToastLastClickedOrClosed;
}

/**
 * Retrieves user preference to see the "Shield Coverage Ending" toast
 *
 * @param state - Redux state object.
 * @returns Boolean preference value
 */
export function selectShowShieldEndingToast(
  state: Pick<State, 'metamask'>,
): boolean {
  return !state.metamask.shieldEndingToastLastClickedOrClosed;
}

/**
 * Whether the Shield paused toast would actually render (preference + paused
 * subscription). Preference-only selectors stay true until dismissed even when
 * the user has no Shield subscription.
 *
 * @param state - Redux state object.
 * @returns True when the toast is visible.
 */
export function selectIsShieldPausedToastVisible(
  state: Pick<State, 'metamask'>,
): boolean {
  if (!selectShowShieldPausedToast(state)) {
    return false;
  }

  const { subscriptions } = getUserSubscriptions(
    state as Parameters<typeof getUserSubscriptions>[0],
  );
  return getIsShieldSubscriptionPaused(subscriptions ?? []);
}

/**
 * Whether the Shield coverage ending toast would actually render (preference +
 * ending-soon subscription). Preference-only selectors stay true until dismissed
 * even when coverage is not ending soon.
 *
 * @param state - Redux state object.
 * @returns True when the toast is visible.
 */
export function selectIsShieldEndingToastVisible(
  state: Pick<State, 'metamask'>,
): boolean {
  if (!selectShowShieldEndingToast(state)) {
    return false;
  }

  const { subscriptions } = getUserSubscriptions(
    state as Parameters<typeof getUserSubscriptions>[0],
  );
  return getIsShieldSubscriptionEndingSoon(subscriptions ?? []);
}

/**
 * Determines if the storage error toast should be shown based on:
 * - storageWriteErrorType is set (not null/undefined, indicates an error occurred)
 * - User has completed onboarding
 * - Wallet is unlocked
 *
 * @param state - Redux state object.
 * @returns Boolean indicating whether to show the toast
 */
export function selectShowStorageErrorToast(
  state: Pick<State, 'metamask'>,
): boolean {
  const { storageWriteErrorType, completedOnboarding, isUnlocked } =
    state.metamask || {};

  // Check for truthy value to handle both null and undefined as "no error"
  return Boolean(storageWriteErrorType && completedOnboarding && isUnlocked);
}

/**
 * Returns the type of storage write error that occurred.
 * Used to show specific error messages (e.g., disk space vs default error).
 *
 * @param state - Redux state object.
 * @returns The storage write error type or null if no error
 */
export function selectStorageWriteErrorType(
  state: Pick<State, 'metamask'>,
): StorageWriteErrorType | null {
  return state.metamask?.storageWriteErrorType ?? null;
}

/**
 * Whether to show the one-time side panel migration toast.
 * The flag is set by migration 204 for users migrated from popup to side panel.
 *
 * @param state - Redux state object.
 * @returns Boolean preference value
 */
export function selectShowSidePanelMigrationToast(
  state: Pick<State, 'metamask'>,
): boolean {
  return Boolean(
    (state.metamask as Record<string, unknown>)?.showSidePanelMigrationToast,
  );
}

/**
 * Determines if the PNA25 banner should be shown based on:
 * - User has completed onboarding (completedOnboarding === true)
 * - User has opted into analytics (`optedIn === true`)
 * - User hasn't acknowledged the banner yet (pna25Acknowledged === false)
 *
 * Regular new users: Go through metametrics page → pna25Acknowledged = true → don't see banner
 * Social login users: Skip metametrics page → pna25Acknowledged = false → see banner
 * Existing users: pna25Acknowledged = false (default) → see banner
 *
 * @param state - The application state containing the banner data.
 * @returns Boolean indicating whether to show the banner
 */
export function selectShowPna25Modal(state: Pick<State, 'metamask'>): boolean {
  const {
    completedOnboarding,
    consentDecisionMade,
    optedIn,
    pna25Acknowledged,
  } = state.metamask || {};

  // Only show to users who have completed onboarding
  if (!completedOnboarding) {
    return false; // User hasn't completed onboarding yet
  }

  if (consentDecisionMade !== true || optedIn !== true) {
    return false; // User hasn't opted into analytics
  }

  if (pna25Acknowledged === true) {
    return false; // User already acknowledged
  }

  // Only show banner if explicitly false (existing users who haven't acknowledged)
  return pna25Acknowledged === false;
}
