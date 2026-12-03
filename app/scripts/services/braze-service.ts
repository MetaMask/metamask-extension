import type {
  AnalyticsControllerGetStateAction,
  AnalyticsControllerStateChangeEvent,
} from '@metamask/analytics-controller';
import type {
  ClientControllerGetStateAction,
  ClientControllerStateChangeEvent,
} from '@metamask/client-controller';
import {
  selectPrimaryHdKeyringEntropySourceId,
  type KeyringControllerGetStateAction,
  type KeyringControllerStateChangeEvent,
} from '@metamask/keyring-controller';
import type { Messenger } from '@metamask/messenger';
import type {
  AuthenticationControllerGetStateAction,
  AuthenticationControllerStateChangeEvent,
} from '@metamask/profile-sync-controller/auth';
import type {
  SnapControllerClearSnapStateAction,
  SnapControllerGetSnapAction,
  SnapControllerHandleRequestAction,
  SnapControllerSnapInstalledEvent,
  SnapControllerSnapUpdatedEvent,
} from '@metamask/snaps-controllers';
import type { SnapId } from '@metamask/snaps-sdk';
import { HandlerType, SnapStatus } from '@metamask/snaps-utils';
import { isEqual } from 'lodash';
import { ORIGIN_METAMASK } from '../../../shared/constants/app';
import {
  BRAZE_BANNER_PLACEMENT_IDS,
  getBrazeIdentityAction,
  getBrazeLanguage,
  getPrimaryCanonicalProfileId,
  sanitizeBrazeBanner,
  type BrazeBanner,
  type BrazeBannerInteraction,
  type BrazeBannerUpdatedPayload,
  type BrazeIdentityAction,
} from '../../../shared/lib/braze';
import { captureException } from '../../../shared/lib/sentry';
import type {
  OnboardingControllerGetStateAction,
  OnboardingControllerStateChangeEvent,
} from '../controllers/onboarding';
import type {
  PreferencesControllerGetStateAction,
  PreferencesControllerStateChangeEvent,
} from '../controllers/preferences-controller';
import type { BrazeServiceMethodActions } from './braze-service-method-action-types';

const SERVICE_NAME = 'BrazeService';

const MESSENGER_EXPOSED_METHODS = [
  'getBanner',
  'logBannerImpression',
  'logBannerClick',
  'dismissBanner',
] as const;

export const BRAZE_SNAP_ID = 'npm:@metamask/braze-snap' as SnapId;

/**
 * In-memory banner cache duration in `BrazeService` so tab navigation inside
 * the popup does not burn Braze's `banners/sync` rate-limit bucket (capacity 5,
 * refills 1 every 180s) while still picking up user-triggered banner updates
 * within three minutes.
 */
export const BRAZE_BANNER_REFRESH_COOLDOWN_MS = 180_000;

/**
 * Maximum time UI banner fetches wait on queued identity syncs so an offline
 * `syncUser` cannot stall wallet home rendering.
 */
export const BRAZE_BANNER_WAIT_TIMEOUT_MS = 5_000;

export type BrazeServiceActions = BrazeServiceMethodActions;

export type BrazeServiceUserIdentifiedEvent = {
  type: 'BrazeService:userIdentified';
  payload: [];
};

export type BrazeServiceBannerUpdatedEvent = {
  type: 'BrazeService:bannerUpdated';
  payload: [BrazeBannerUpdatedPayload];
};

export type BrazeServiceEvents =
  | BrazeServiceUserIdentifiedEvent
  | BrazeServiceBannerUpdatedEvent;

type AllowedActions =
  | AnalyticsControllerGetStateAction
  | AuthenticationControllerGetStateAction
  | ClientControllerGetStateAction
  | KeyringControllerGetStateAction
  | OnboardingControllerGetStateAction
  | PreferencesControllerGetStateAction
  | SnapControllerClearSnapStateAction
  | SnapControllerGetSnapAction
  | SnapControllerHandleRequestAction;

type AllowedEvents =
  | AnalyticsControllerStateChangeEvent
  | AuthenticationControllerStateChangeEvent
  | ClientControllerStateChangeEvent
  | KeyringControllerStateChangeEvent
  | OnboardingControllerStateChangeEvent
  | PreferencesControllerStateChangeEvent
  | SnapControllerSnapInstalledEvent
  | SnapControllerSnapUpdatedEvent;

export type BrazeServiceMessenger = Messenger<
  typeof SERVICE_NAME,
  BrazeServiceActions | AllowedActions,
  BrazeServiceEvents | AllowedEvents
>;

type AppliedBrazeIdentity = Exclude<BrazeIdentityAction, { type: 'keep' }>;

type BannerCacheEntry = {
  banner: BrazeBanner | null;
  fetchedAt: number;
};

type InFlightBannerRequest = {
  token: symbol;
  promise: Promise<BrazeBanner | null>;
};

type ServedBannerProfile = {
  bannerId: string;
  profileId: string;
};

function isSameIdentity(
  identity: AppliedBrazeIdentity,
  other: AppliedBrazeIdentity | undefined,
): boolean {
  if (identity.type === 'identify') {
    return (
      other?.type === 'identify' &&
      other.profileId === identity.profileId &&
      other.language === identity.language
    );
  }
  return other?.type === identity.type;
}

function getBrazeConfig() {
  return {
    apiKey: process.env.BRAZE_WEB_API_KEY as string,
    endpoint: process.env.BRAZE_SDK_ENDPOINT as string,
    appVersion: process.env.METAMASK_VERSION as string,
    enableLogging: Boolean(process.env.METAMASK_DEBUG),
  };
}

/**
 * Keeps the Braze SDK identified with the user's canonical profile ID and
 * serves that user's banners to the UI.
 *
 * The background owns every gate (onboarding, Basic Functionality,
 * MetaMetrics or marketing consent, lock state, and an open UI document)
 * and reaches the Braze snap directly through `SnapController`.
 */
export class BrazeService {
  readonly name: typeof SERVICE_NAME = SERVICE_NAME;

  readonly #messenger: BrazeServiceMessenger;

  /**
   * The identity last applied in this background lifetime. Reset when kept
   * (lock or UI closed) or when a sync fails so the next eligible state retries
   * and renews any expired Braze session.
   */
  #lastAppliedIdentity: AppliedBrazeIdentity | undefined;

  #pendingSnapReset = false;

  #lastSnapProfileId: string | undefined;

  #bannerCacheProfileId: string | undefined;

  #bannerCache = new Map<string, BannerCacheEntry>();

  #inFlightBannerRequests = new Map<string, InFlightBannerRequest>();

  #servedBannerProfiles = new Map<string, ServedBannerProfile>();

  #pendingDismissals = new Map<string, Promise<void>>();

  #loggedImpressionIds = new Set<string>();

  #queue: Promise<void> = Promise.resolve();

  /**
   * Construct the Braze service.
   *
   * @param options - Options.
   * @param options.messenger - The service messenger.
   */
  constructor({ messenger }: { messenger: BrazeServiceMessenger }) {
    this.#messenger = messenger;

    this.#messenger.registerMethodActionHandlers(
      this,
      MESSENGER_EXPOSED_METHODS,
    );

    const sync = () => this.#sync();
    const syncIfBrazeSnap = ({ id }: { id: string }) => {
      if (id === BRAZE_SNAP_ID) {
        this.#sync();
      }
    };

    this.#messenger.subscribe('AnalyticsController:stateChange', sync);
    this.#messenger.subscribe('AuthenticationController:stateChange', sync);
    this.#messenger.subscribe('ClientController:stateChange', sync);
    this.#messenger.subscribe('KeyringController:stateChange', sync);
    this.#messenger.subscribe('OnboardingController:stateChange', sync);
    this.#messenger.subscribe('PreferencesController:stateChange', sync);
    this.#messenger.subscribe('SnapController:snapInstalled', ({ id }) => {
      if (id === BRAZE_SNAP_ID) {
        // SnapController:clearState() re-installs preinstalled snaps with empty
        // state, so clear cached identity to ensure re-identification.
        this.#pendingSnapReset = true;
        this.#lastSnapProfileId = undefined;
        this.#servedBannerProfiles.clear();
        this.#resetBannerCache();
        this.#sync();
      }
    });
    this.#messenger.subscribe('SnapController:snapUpdated', syncIfBrazeSnap);

    // Re-apply after a background restart.
    this.#sync();
  }

  /**
   * Get the banner for a placement.
   *
   * @param placementId - The placement ID.
   * @returns The sanitized banner, or `null` when unavailable or ineligible.
   */
  async getBanner(placementId: string): Promise<BrazeBanner | null> {
    if (!BRAZE_BANNER_PLACEMENT_IDS.includes(placementId)) {
      return null;
    }

    try {
      const deadline = Date.now() + BRAZE_BANNER_WAIT_TIMEOUT_MS;
      const pendingDismiss = this.#pendingDismissals.get(placementId);
      if (
        pendingDismiss &&
        !(await this.#waitAtMost(pendingDismiss, deadline - Date.now()))
      ) {
        return null;
      }

      if (!(await this.#waitForQueue(deadline - Date.now()))) {
        return null;
      }

      const profileId = this.#getEligibleSnapProfileId();
      if (!profileId) {
        return null;
      }

      this.#ensureBannerCacheProfile(profileId);

      const now = Date.now();
      const cached = this.#bannerCache.get(placementId);
      if (cached) {
        if (now - cached.fetchedAt >= BRAZE_BANNER_REFRESH_COOLDOWN_MS) {
          this.#startBannerFetch(placementId, profileId, cached.banner).catch(
            captureException,
          );
        }
        return cached.banner;
      }

      return await this.#startBannerFetch(placementId, profileId, undefined);
    } catch (error) {
      captureException(error);
      return null;
    }
  }

  #startBannerFetch(
    placementId: string,
    profileId: string,
    staleBanner: BrazeBanner | null | undefined,
  ): Promise<BrazeBanner | null> {
    const existing = this.#inFlightBannerRequests.get(placementId);
    if (existing) {
      return existing.promise;
    }

    const token = Symbol('banner-request');
    const promise = this.#fetchAndCacheBanner(
      placementId,
      profileId,
      token,
      staleBanner,
    );
    this.#inFlightBannerRequests.set(placementId, { token, promise });
    return promise;
  }

  async #fetchAndCacheBanner(
    placementId: string,
    profileId: string,
    token: symbol,
    staleBanner: BrazeBanner | null | undefined,
  ): Promise<BrazeBanner | null> {
    try {
      const rawBanner = (await this.#messenger.call(
        'SnapController:handleRequest',
        {
          snapId: BRAZE_SNAP_ID,
          origin: ORIGIN_METAMASK,
          handler: HandlerType.OnClientRequest,
          request: {
            jsonrpc: '2.0',
            method: 'getBanner',
            params: {
              placementId,
              profileId,
              config: getBrazeConfig(),
            },
          },
        },
      )) as BrazeBanner | null;

      if (
        this.#getEligibleSnapProfileId() !== profileId ||
        this.#inFlightBannerRequests.get(placementId)?.token !== token ||
        this.#pendingDismissals.has(placementId)
      ) {
        return null;
      }

      const banner = sanitizeBrazeBanner(rawBanner);
      this.#ensureBannerCacheProfile(profileId);
      this.#lastSnapProfileId = profileId;
      this.#bannerCache.set(placementId, { banner, fetchedAt: Date.now() });
      if (banner) {
        this.#servedBannerProfiles.set(placementId, {
          bannerId: banner.id,
          profileId,
        });
      }
      if (staleBanner !== undefined && !isEqual(staleBanner, banner)) {
        this.#messenger.publish('BrazeService:bannerUpdated', {
          placementId,
          banner,
        });
      }
      return banner;
    } catch (error) {
      captureException(error);
      return null;
    } finally {
      if (this.#inFlightBannerRequests.get(placementId)?.token === token) {
        this.#inFlightBannerRequests.delete(placementId);
      }
    }
  }

  /**
   * Log that a banner was shown. Call it for control banners too, even though
   * they render nothing.
   *
   * @param placementId - The placement ID.
   * @param bannerId - The banner ID.
   */
  async logBannerImpression(
    placementId: string,
    bannerId: string,
  ): Promise<void> {
    const profileId = this.#prepareInteraction(placementId, bannerId);
    if (!profileId) {
      return;
    }
    await this.#logBannerInteraction(
      placementId,
      bannerId,
      'impression',
      profileId,
    );
  }

  /**
   * Log that a banner was clicked.
   *
   * @param placementId - The placement ID.
   * @param bannerId - The banner ID.
   */
  async logBannerClick(placementId: string, bannerId: string): Promise<void> {
    const profileId = this.#prepareInteraction(placementId, bannerId);
    if (!profileId) {
      return;
    }
    await this.#logBannerInteraction(placementId, bannerId, 'click', profileId);
  }

  /**
   * Dismiss a banner. Braze stops serving it to this user.
   *
   * @param placementId - The placement ID.
   * @param bannerId - The banner ID.
   */
  async dismissBanner(placementId: string, bannerId: string): Promise<void> {
    if (!BRAZE_BANNER_PLACEMENT_IDS.includes(placementId)) {
      return;
    }

    const targetProfileId = this.#prepareInteraction(placementId, bannerId);

    this.#bannerCache.delete(placementId);
    this.#inFlightBannerRequests.delete(placementId);

    if (!targetProfileId) {
      return;
    }

    const previous =
      this.#pendingDismissals.get(placementId) ?? Promise.resolve();
    const pending = previous
      .then(() =>
        this.#logBannerInteraction(
          placementId,
          bannerId,
          'dismiss',
          targetProfileId,
        ),
      )
      .finally(() => {
        if (this.#pendingDismissals.get(placementId) === pending) {
          this.#pendingDismissals.delete(placementId);
        }
      });
    this.#pendingDismissals.set(placementId, pending);
    await pending;
  }

  async #logBannerInteraction(
    placementId: string,
    bannerId: string,
    interaction: BrazeBannerInteraction,
    profileId: string,
  ): Promise<void> {
    try {
      // Wait for queued identity syncs without the UI fetch timeout so a slow
      // offline `syncUser` does not drop user-initiated dismissals or clicks.
      await this.#waitForQueue();

      if (!this.#canLogInteractionForProfile(profileId)) {
        return;
      }

      const impressionKey = `${placementId}:${bannerId}`;
      if (
        interaction === 'impression' &&
        this.#bannerCacheProfileId === profileId &&
        this.#loggedImpressionIds.has(impressionKey)
      ) {
        return;
      }

      const result = (await this.#messenger.call(
        'SnapController:handleRequest',
        {
          snapId: BRAZE_SNAP_ID,
          origin: ORIGIN_METAMASK,
          handler: HandlerType.OnClientRequest,
          request: {
            jsonrpc: '2.0',
            method: 'logBannerInteraction',
            params: {
              placementId,
              bannerId,
              profileId,
              interaction,
              config: getBrazeConfig(),
            },
          },
        },
      )) as { logged?: boolean } | null;

      if (
        interaction === 'impression' &&
        result?.logged &&
        this.#canLogInteractionForProfile(profileId)
      ) {
        this.#ensureBannerCacheProfile(profileId);
        this.#loggedImpressionIds.add(impressionKey);
      }
    } catch (error) {
      captureException(error);
    }
  }

  #prepareInteraction(
    placementId: string,
    bannerId: string,
  ): string | undefined {
    if (!BRAZE_BANNER_PLACEMENT_IDS.includes(placementId)) {
      return undefined;
    }

    try {
      const action = this.#evaluateIdentity();
      if (action.type === 'clear') {
        return undefined;
      }

      const served = this.#servedBannerProfiles.get(placementId);
      if (served?.bannerId === bannerId) {
        return served.profileId;
      }

      if (action.type === 'identify') {
        return action.profileId;
      }

      return this.#lastSnapProfileId ?? this.#bannerCacheProfileId;
    } catch (error) {
      captureException(error);
      return undefined;
    }
  }

  #canLogInteractionForProfile(profileId: string): boolean {
    const action = this.#evaluateIdentity();
    if (action.type === 'clear') {
      return false;
    }
    if (action.type === 'identify' && action.profileId !== profileId) {
      return false;
    }
    if (action.type === 'keep' && this.#lastSnapProfileId !== profileId) {
      return false;
    }

    const snap = this.#messenger.call('SnapController:getSnap', BRAZE_SNAP_ID);
    return Boolean(
      snap &&
      snap.status !== SnapStatus.Installing &&
      snap.status !== SnapStatus.Updating,
    );
  }

  #ensureBannerCacheProfile(profileId: string): void {
    if (this.#bannerCacheProfileId !== profileId) {
      this.#resetBannerCache();
      this.#bannerCacheProfileId = profileId;
    }
  }

  #resetBannerCache(): void {
    this.#bannerCache.clear();
    this.#inFlightBannerRequests.clear();
    this.#pendingDismissals.clear();
    this.#loggedImpressionIds.clear();
    this.#bannerCacheProfileId = undefined;
  }

  async #waitAtMost(
    promise: Promise<unknown>,
    timeoutMs: number,
  ): Promise<boolean> {
    if (timeoutMs <= 0) {
      return false;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const completed = await Promise.race([promise.then(() => true), deadline]);
    clearTimeout(timer);
    return completed;
  }

  async #waitForQueue(timeoutMs?: number): Promise<boolean> {
    const settled = (async () => {
      let queue: Promise<void>;
      do {
        queue = this.#queue;
        await queue;
      } while (queue !== this.#queue);
    })();
    if (timeoutMs === undefined) {
      await settled;
      return true;
    }
    return this.#waitAtMost(settled, timeoutMs);
  }

  #getEligibleSnapProfileId(): string | undefined {
    const action = this.#evaluateIdentity();
    if (action.type !== 'identify') {
      return undefined;
    }

    const snap = this.#messenger.call('SnapController:getSnap', BRAZE_SNAP_ID);
    if (
      !snap ||
      snap.status === SnapStatus.Installing ||
      snap.status === SnapStatus.Updating
    ) {
      return undefined;
    }

    return action.profileId;
  }

  #evaluateIdentity(): BrazeIdentityAction {
    const { completedOnboarding } = this.#messenger.call(
      'OnboardingController:getState',
    );
    const { useExternalServices, currentLocale } = this.#messenger.call(
      'PreferencesController:getState',
    );
    const { optedIn, optedInToMarketing } = this.#messenger.call(
      'AnalyticsController:getState',
    );
    const { isSignedIn, srpSessionData } = this.#messenger.call(
      'AuthenticationController:getState',
    );
    const keyringState = this.#messenger.call('KeyringController:getState');
    const { isUiOpen } = this.#messenger.call('ClientController:getState');

    return getBrazeIdentityAction({
      completedOnboarding,
      useExternalServices,
      hasAnalyticsConsent: optedIn === true,
      hasMarketingConsent: optedInToMarketing === true,
      isUiOpen,
      isUnlocked: keyringState.isUnlocked,
      canonicalProfileId:
        keyringState.isUnlocked && isSignedIn
          ? getPrimaryCanonicalProfileId(
              selectPrimaryHdKeyringEntropySourceId(keyringState),
              srpSessionData,
            )
          : undefined,
      language: getBrazeLanguage(currentLocale),
    });
  }

  #isStillIdentifying(): boolean {
    try {
      return this.#evaluateIdentity().type === 'identify';
    } catch {
      return true;
    }
  }

  async #identify(
    profileId: string,
    language: string | undefined,
  ): Promise<boolean> {
    const snap = this.#messenger.call('SnapController:getSnap', BRAZE_SNAP_ID);
    if (
      !snap ||
      snap.status === SnapStatus.Installing ||
      snap.status === SnapStatus.Updating
    ) {
      return false;
    }

    const result = (await this.#messenger.call('SnapController:handleRequest', {
      snapId: BRAZE_SNAP_ID,
      origin: ORIGIN_METAMASK,
      handler: HandlerType.OnClientRequest,
      request: {
        jsonrpc: '2.0',
        method: 'syncUser',
        params: {
          profileId,
          ...(language === undefined ? {} : { language }),
          config: getBrazeConfig(),
        },
      },
    })) as { flushed?: boolean } | null;

    if (this.#pendingSnapReset) {
      return false;
    }

    this.#lastSnapProfileId = profileId;
    return result?.flushed !== false;
  }

  #clear(): boolean {
    this.#lastSnapProfileId = undefined;
    this.#servedBannerProfiles.clear();
    this.#resetBannerCache();
    const snap = this.#messenger.call('SnapController:getSnap', BRAZE_SNAP_ID);
    if (!snap) {
      return true;
    }
    if (
      snap.status === SnapStatus.Installing ||
      snap.status === SnapStatus.Updating
    ) {
      return false;
    }
    this.#messenger.call('SnapController:clearSnapState', BRAZE_SNAP_ID, false);
    return true;
  }

  #sync(): void {
    // The queue must never reject, otherwise later state changes would be
    // dropped.
    this.#queue = this.#queue.then(async () => {
      let action: BrazeIdentityAction | undefined;
      try {
        if (this.#pendingSnapReset) {
          this.#pendingSnapReset = false;
          this.#lastAppliedIdentity = undefined;
        }

        action = this.#evaluateIdentity();
        if (action.type === 'keep') {
          // Forget the previous identify so the next unlock or UI open runs
          // `syncUser` again to renew any expired 30-minute Braze session.
          this.#lastAppliedIdentity = undefined;
          return;
        }

        if (
          action.type === 'identify' &&
          this.#bannerCacheProfileId !== undefined &&
          this.#bannerCacheProfileId !== action.profileId
        ) {
          this.#resetBannerCache();
        }

        if (isSameIdentity(action, this.#lastAppliedIdentity)) {
          return;
        }
        this.#lastAppliedIdentity = action;

        const applied =
          action.type === 'identify'
            ? await this.#identify(action.profileId, action.language)
            : this.#clear();

        if (!applied || this.#pendingSnapReset) {
          this.#lastAppliedIdentity = undefined;
        } else if (action.type === 'identify') {
          this.#messenger.publish('BrazeService:userIdentified');
        }
      } catch (error) {
        // A failed sync must be retried on the next state change; otherwise a
        // snap that failed to start or to reach Braze leaves Braze
        // unidentified for the rest of the background lifetime.
        this.#lastAppliedIdentity = undefined;
        // Turning off Basic Functionality stops running snaps and cancels any
        // in-flight request; only report failures while still eligible.
        if (action?.type !== 'identify' || this.#isStillIdentifying()) {
          captureException(error);
        }
      }
    });
  }
}
