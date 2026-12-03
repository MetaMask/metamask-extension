import { it } from '@jest/globals';
import { KeyringTypes } from '@metamask/keyring-controller';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import { HandlerType, SnapStatus } from '@metamask/snaps-utils';
import {
  BRAZE_BANNER_HOME_PLACEMENT_ID,
  type BrazeBanner,
} from '../../../shared/lib/braze';
import { captureException } from '../../../shared/lib/sentry';
import {
  BRAZE_BANNER_REFRESH_COOLDOWN_MS,
  BRAZE_BANNER_WAIT_TIMEOUT_MS,
  BRAZE_SNAP_ID,
  BrazeService,
  type BrazeServiceMessenger,
} from './braze-service';

jest.mock('../../../shared/lib/sentry', () => ({
  captureException: jest.fn(),
}));

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<BrazeServiceMessenger>,
  MessengerEvents<BrazeServiceMessenger>
>;

type WalletState = {
  completedOnboarding: boolean;
  useExternalServices: boolean;
  optedIn: boolean;
  optedInToMarketing?: boolean;
  isSignedIn: boolean;
  isUnlocked: boolean;
  canonicalProfileId?: string;
  currentLocale: string;
  isUiOpen: boolean;
  snapStatus: SnapStatus | null;
};

const ENV = {
  BRAZE_WEB_API_KEY: '00000000-0000-0000-0000-000000000000',
  BRAZE_SDK_ENDPOINT: 'sdk.iad-01.braze.com',
  METAMASK_VERSION: '13.0.0',
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const eligibleState: WalletState = {
  completedOnboarding: true,
  useExternalServices: true,
  optedIn: true,
  optedInToMarketing: false,
  isSignedIn: true,
  isUnlocked: true,
  canonicalProfileId: 'canonical-123',
  currentLocale: 'en',
  isUiOpen: true,
  snapStatus: SnapStatus.Stopped,
};

const lockedState: WalletState = {
  ...eligibleState,
  isUnlocked: false,
  isSignedIn: false,
  canonicalProfileId: undefined,
};

function setup(initialState: WalletState = eligibleState) {
  let state = { ...initialState };
  let decisionError: Error | undefined;

  const rootMessenger: RootMessenger = new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });

  const handleRequest = jest.fn().mockResolvedValue({ flushed: true });
  const getSnap = jest
    .fn()
    .mockImplementation(() =>
      state.snapStatus === null
        ? null
        : { id: BRAZE_SNAP_ID, status: state.snapStatus },
    );
  const clearSnapState = jest.fn();

  rootMessenger.registerActionHandler(
    'AnalyticsController:getState',
    () =>
      ({
        optedIn: state.optedIn,
        optedInToMarketing: state.optedInToMarketing,
      }) as never,
  );
  rootMessenger.registerActionHandler(
    'ClientController:getState',
    () => ({ isUiOpen: state.isUiOpen }) as never,
  );
  rootMessenger.registerActionHandler(
    'OnboardingController:getState',
    () => ({ completedOnboarding: state.completedOnboarding }) as never,
  );
  rootMessenger.registerActionHandler(
    'PreferencesController:getState',
    () =>
      ({
        useExternalServices: state.useExternalServices,
        currentLocale: state.currentLocale,
      }) as never,
  );
  rootMessenger.registerActionHandler(
    'AuthenticationController:getState',
    () =>
      ({
        isSignedIn: state.isSignedIn,
        srpSessionData: state.canonicalProfileId
          ? {
              primary: {
                profile: { canonicalProfileId: state.canonicalProfileId },
              },
            }
          : undefined,
      }) as never,
  );
  rootMessenger.registerActionHandler('KeyringController:getState', () => {
    if (decisionError) {
      const error = decisionError;
      decisionError = undefined;
      throw error;
    }

    return {
      isUnlocked: state.isUnlocked,
      keyrings: state.isUnlocked
        ? [{ type: KeyringTypes.hd, accounts: [], metadata: { id: 'primary' } }]
        : [],
    } as never;
  });
  rootMessenger.registerActionHandler(
    'SnapController:handleRequest',
    handleRequest,
  );
  rootMessenger.registerActionHandler('SnapController:getSnap', getSnap);
  rootMessenger.registerActionHandler(
    'SnapController:clearSnapState',
    clearSnapState,
  );

  const messenger: BrazeServiceMessenger = new Messenger({
    namespace: 'BrazeService',
    parent: rootMessenger,
  });
  rootMessenger.delegate({
    messenger,
    actions: [
      'AnalyticsController:getState',
      'AuthenticationController:getState',
      'ClientController:getState',
      'KeyringController:getState',
      'OnboardingController:getState',
      'PreferencesController:getState',
      'SnapController:clearSnapState',
      'SnapController:getSnap',
      'SnapController:handleRequest',
    ],
    events: [
      'AnalyticsController:stateChange',
      'AuthenticationController:stateChange',
      'ClientController:stateChange',
      'KeyringController:stateChange',
      'OnboardingController:stateChange',
      'PreferencesController:stateChange',
      'SnapController:snapInstalled',
      'SnapController:snapUpdated',
    ],
  });

  const publishedUserIdentified = jest.fn();
  rootMessenger.subscribe(
    'BrazeService:userIdentified',
    publishedUserIdentified,
  );
  const publishedBannerUpdated = jest.fn();
  rootMessenger.subscribe('BrazeService:bannerUpdated', publishedBannerUpdated);

  const service = new BrazeService({ messenger });

  const update = async (
    changes: Partial<WalletState>,
    event:
      | 'AuthenticationController:stateChange'
      | 'ClientController:stateChange'
      | 'AnalyticsController:stateChange' = 'AuthenticationController:stateChange',
  ) => {
    state = { ...state, ...changes };
    rootMessenger.publish(event, {} as never, []);
    await flush();
  };

  const lockWithLegacySignOut = async () => {
    state = { ...state, isUnlocked: false };
    rootMessenger.publish('KeyringController:stateChange', {} as never, []);
    state = { ...state, isSignedIn: false, canonicalProfileId: undefined };
    rootMessenger.publish(
      'AuthenticationController:stateChange',
      {} as never,
      [],
    );
    await flush();
  };

  const publishSnapEvent = async (
    event: 'SnapController:snapInstalled' | 'SnapController:snapUpdated',
    snapId = BRAZE_SNAP_ID,
    snapStatus: SnapStatus = SnapStatus.Stopped,
  ) => {
    state = { ...state, snapStatus };
    if (event === 'SnapController:snapInstalled') {
      rootMessenger.publish(
        'SnapController:snapInstalled',
        { id: snapId } as never,
        'metamask',
        true,
      );
    } else {
      rootMessenger.publish(
        'SnapController:snapUpdated',
        { id: snapId } as never,
        '0.0.0',
        'metamask',
        true,
        false,
      );
    }
    await flush();
  };

  return {
    service,
    handleRequest,
    clearSnapState,
    publishedUserIdentified,
    publishedBannerUpdated,
    update,
    lockWithLegacySignOut,
    publishSnapEvent,
    failNextDecision: (error: Error) => {
      decisionError = error;
    },
    setState: (changes: Partial<WalletState>) => {
      state = { ...state, ...changes };
    },
  };
}

describe('BrazeService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv, ...ENV };
    delete process.env.METAMASK_DEBUG;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('identifies on startup and sets enableLogging in debug builds', async () => {
    process.env.METAMASK_DEBUG = 'true';
    const { service, handleRequest, clearSnapState } = setup();
    await flush();

    expect(service.name).toBe('BrazeService');
    expect(handleRequest).toHaveBeenCalledTimes(1);
    expect(handleRequest).toHaveBeenCalledWith({
      snapId: BRAZE_SNAP_ID,
      origin: 'metamask',
      handler: HandlerType.OnClientRequest,
      request: {
        jsonrpc: '2.0',
        method: 'syncUser',
        params: {
          profileId: 'canonical-123',
          language: 'en',
          config: {
            apiKey: ENV.BRAZE_WEB_API_KEY,
            endpoint: ENV.BRAZE_SDK_ENDPOINT,
            appVersion: ENV.METAMASK_VERSION,
            enableLogging: true,
          },
        },
      },
    });
    expect(clearSnapState).not.toHaveBeenCalled();
  });

  it('clears on startup when ineligible and skips clearing when snap is missing', async () => {
    const first = setup({ ...eligibleState, completedOnboarding: false });
    await flush();

    expect(first.clearSnapState).toHaveBeenCalledWith(BRAZE_SNAP_ID, false);
    expect(first.handleRequest).not.toHaveBeenCalled();

    const missing = setup({
      ...eligibleState,
      useExternalServices: false,
      snapStatus: null,
    });
    await flush();

    expect(missing.clearSnapState).not.toHaveBeenCalled();
  });

  it('keeps state while locked or without UI open, and re-syncs when UI reopens', async () => {
    const locked = setup(lockedState);
    await flush();
    expect(locked.handleRequest).not.toHaveBeenCalled();
    expect(locked.clearSnapState).not.toHaveBeenCalled();

    const closed = setup({ ...eligibleState, isUiOpen: false });
    await flush();
    expect(closed.handleRequest).not.toHaveBeenCalled();

    await closed.update({ isUiOpen: true }, 'ClientController:stateChange');
    expect(closed.handleRequest).toHaveBeenCalledTimes(1);

    await closed.update({ isUiOpen: false }, 'ClientController:stateChange');
    await closed.update({ isUiOpen: true }, 'ClientController:stateChange');
    expect(closed.handleRequest).toHaveBeenCalledTimes(2);
  });

  it('preserves Braze state on wallet lock (including performSignOut) and resumes after unlock sign-in', async () => {
    const { handleRequest, clearSnapState, lockWithLegacySignOut, update } =
      setup();
    await flush();
    handleRequest.mockClear();

    await lockWithLegacySignOut();
    expect(clearSnapState).not.toHaveBeenCalled();
    expect(handleRequest).not.toHaveBeenCalled();

    // Unlocked before auto-sign-in finishes.
    await update({ isUnlocked: true });
    expect(clearSnapState).not.toHaveBeenCalled();
    expect(handleRequest).not.toHaveBeenCalled();

    await update({ isSignedIn: true, canonicalProfileId: 'canonical-123' });
    expect(handleRequest).toHaveBeenCalledTimes(1);
  });

  it('clears on opt-out (even when locked) and re-identifies when consent returns', async () => {
    const { handleRequest, clearSnapState, lockWithLegacySignOut, update } =
      setup();
    await flush();

    await update(
      { optedIn: false, optedInToMarketing: false },
      'AnalyticsController:stateChange',
    );
    expect(clearSnapState).toHaveBeenCalledTimes(1);

    await update({ isUnlocked: false });
    expect(clearSnapState).toHaveBeenCalledTimes(1);

    await update(
      { optedInToMarketing: true },
      'AnalyticsController:stateChange',
    );
    await update({
      isUnlocked: true,
      isSignedIn: true,
      canonicalProfileId: 'canonical-123',
    });
    expect(handleRequest).toHaveBeenCalledTimes(2);

    await lockWithLegacySignOut();
    await update(
      { optedIn: false, optedInToMarketing: false },
      'AnalyticsController:stateChange',
    );
    expect(clearSnapState).toHaveBeenCalledTimes(2);
  });

  it('defers identifying and clearing while snap is Installing or Updating and retries on snap event', async () => {
    const installing = setup({
      ...eligibleState,
      snapStatus: SnapStatus.Installing,
    });
    await flush();
    expect(installing.handleRequest).not.toHaveBeenCalled();

    installing.setState({ snapStatus: SnapStatus.Stopped });
    await installing.publishSnapEvent('SnapController:snapInstalled');
    expect(installing.handleRequest).toHaveBeenCalledTimes(1);

    const updating = setup({
      ...eligibleState,
      useExternalServices: false,
      snapStatus: SnapStatus.Updating,
    });
    await flush();
    expect(updating.clearSnapState).not.toHaveBeenCalled();

    await updating.publishSnapEvent(
      'SnapController:snapUpdated',
      'npm:@metamask/other-snap' as never,
      SnapStatus.Updating,
    );
    expect(updating.clearSnapState).not.toHaveBeenCalled();

    updating.setState({ snapStatus: SnapStatus.Stopped });
    await updating.publishSnapEvent('SnapController:snapUpdated');
    expect(updating.clearSnapState).toHaveBeenCalledTimes(1);
  });

  it('re-identifies on snapInstalled, profile changes, and locale changes', async () => {
    const { handleRequest, publishSnapEvent, update } = setup({
      ...eligibleState,
      currentLocale: '',
    });
    await flush();

    expect(handleRequest.mock.calls[0][0].request.params).not.toHaveProperty(
      'language',
    );

    await publishSnapEvent('SnapController:snapInstalled');
    expect(handleRequest).toHaveBeenCalledTimes(2);

    await update({
      canonicalProfileId: 'canonical-456',
      currentLocale: 'pt_BR',
    });
    expect(handleRequest).toHaveBeenCalledTimes(3);
    expect(handleRequest.mock.calls[2][0].request.params).toMatchObject({
      profileId: 'canonical-456',
      language: 'pt',
    });
  });

  it('coalesces updates that arrive before the queue runs', async () => {
    const { handleRequest, clearSnapState, update } = setup();
    await flush();

    await Promise.all([
      update({ useExternalServices: false }),
      update({ useExternalServices: true }),
    ]);

    expect(handleRequest).toHaveBeenCalledTimes(1);
    expect(clearSnapState).not.toHaveBeenCalled();
  });

  it('retries on flushed: false without Sentry noise, and retries/reports unexpected failures', async () => {
    const { handleRequest, clearSnapState, update } = setup(lockedState);
    await flush();
    handleRequest.mockResolvedValueOnce({ flushed: false });

    await update({
      isUnlocked: true,
      isSignedIn: true,
      canonicalProfileId: 'canonical-123',
    });
    expect(captureException).not.toHaveBeenCalled();
    expect(handleRequest).toHaveBeenCalledTimes(1);

    const identifyError = new Error('Snap unavailable');
    handleRequest.mockRejectedValueOnce(identifyError);
    await update({});
    expect(captureException).toHaveBeenCalledWith(identifyError);
    expect(handleRequest).toHaveBeenCalledTimes(2);

    await update({});
    expect(handleRequest).toHaveBeenCalledTimes(3);

    const clearError = new Error('Clear failed');
    clearSnapState.mockImplementationOnce(() => {
      throw clearError;
    });
    await update({ useExternalServices: false });
    expect(captureException).toHaveBeenCalledWith(clearError);

    await update({});
    expect(clearSnapState).toHaveBeenCalledTimes(2);
  });

  it('suppresses Sentry noise on cancelled identify after opt-out and recovers from decision errors', async () => {
    let rejectIdentify!: (error: Error) => void;
    const { handleRequest, clearSnapState, update, failNextDecision } =
      setup(lockedState);
    await flush();
    handleRequest.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectIdentify = reject;
        }),
    );

    const identifyUpdate = update({
      isUnlocked: true,
      isSignedIn: true,
      canonicalProfileId: 'canonical-123',
    });
    await flush();

    const optOutUpdate = update({ useExternalServices: false });
    rejectIdentify(new Error('Snap was stopped'));
    await Promise.all([identifyUpdate, optOutUpdate]);

    expect(captureException).not.toHaveBeenCalled();
    expect(clearSnapState).toHaveBeenCalledTimes(1);

    const decisionError = new Error('state unavailable');
    failNextDecision(decisionError);
    await update({ useExternalServices: true });
    expect(captureException).toHaveBeenCalledWith(decisionError);

    const realError = new Error('Snap crash');
    handleRequest.mockImplementationOnce(async () => {
      failNextDecision(new Error('state unavailable'));
      throw realError;
    });
    await update({});
    expect(captureException).toHaveBeenCalledWith(realError);
  });

  describe('banners', () => {
    const rawBanner: BrazeBanner = {
      id: 'banner-1',
      placementId: BRAZE_BANNER_HOME_PLACEMENT_ID,
      isControl: false,
      title: 'Swap',
      body: 'Try swaps',
      imageUrl: 'https://cdn.example/banner.png',
      ctaLabel: 'Open',
      deeplink: 'https://link.metamask.io/swap',
    };

    afterEach(() => {
      jest.useRealTimers();
    });

    it('returns sanitized banners, serves stale cache while revalidating, and publishes bannerUpdated only on change', async () => {
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
      const { service, handleRequest, publishedBannerUpdated } = setup();
      await flush();
      handleRequest.mockClear();

      handleRequest.mockResolvedValueOnce({
        ...rawBanner,
        imageUrl: 'http://insecure.example/img.png',
        deeplink: 'http://insecure.example/phish',
      });

      const first = await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      expect(first).toStrictEqual({
        ...rawBanner,
        imageUrl: null,
        deeplink: null,
      });
      expect(handleRequest).toHaveBeenCalledTimes(1);
      expect(handleRequest).toHaveBeenCalledWith({
        snapId: BRAZE_SNAP_ID,
        origin: 'metamask',
        handler: HandlerType.OnClientRequest,
        request: {
          jsonrpc: '2.0',
          method: 'getBanner',
          params: {
            placementId: BRAZE_BANNER_HOME_PLACEMENT_ID,
            profileId: 'canonical-123',
            config: {
              apiKey: ENV.BRAZE_WEB_API_KEY,
              endpoint: ENV.BRAZE_SDK_ENDPOINT,
              appVersion: ENV.METAMASK_VERSION,
              enableLogging: false,
            },
          },
        },
      });

      // Within the 180s cooldown, cached banner returns without waking the snap.
      nowSpy.mockReturnValue(1_000_000 + BRAZE_BANNER_REFRESH_COOLDOWN_MS - 1);
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(first);
      expect(handleRequest).toHaveBeenCalledTimes(1);

      // Once cooldown elapses, serves the stale banner immediately while
      // refreshing in the background (deduplicated across concurrent mounts).
      nowSpy.mockReturnValue(1_000_000 + BRAZE_BANNER_REFRESH_COOLDOWN_MS);
      let resolveUnchanged!: (value: BrazeBanner) => void;
      handleRequest.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveUnchanged = resolve;
          }),
      );

      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(first);
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(first);
      expect(handleRequest).toHaveBeenCalledTimes(2);

      // Unchanged refresh updates the cache window without emitting bannerUpdated.
      nowSpy.mockReturnValue(
        1_000_000 + BRAZE_BANNER_REFRESH_COOLDOWN_MS + 100,
      );
      resolveUnchanged({
        ...rawBanner,
        imageUrl: 'http://insecure.example/img.png',
        deeplink: 'http://insecure.example/phish',
      });
      await flush();
      expect(publishedBannerUpdated).not.toHaveBeenCalled();

      // Changed refresh publishes bannerUpdated with the sanitized banner.
      nowSpy.mockReturnValue(
        1_000_000 + BRAZE_BANNER_REFRESH_COOLDOWN_MS * 2 + 100,
      );
      let resolveUpdated!: (value: BrazeBanner) => void;
      handleRequest.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveUpdated = resolve;
          }),
      );

      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(first);
      expect(handleRequest).toHaveBeenCalledTimes(3);

      resolveUpdated(rawBanner);
      await flush();
      expect(publishedBannerUpdated).toHaveBeenCalledTimes(1);
      expect(publishedBannerUpdated).toHaveBeenCalledWith({
        placementId: BRAZE_BANNER_HOME_PLACEMENT_ID,
        banner: rawBanner,
      });
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(rawBanner);
      expect(handleRequest).toHaveBeenCalledTimes(3);

      // Background refresh failure is reported and keeps the stale cache for retry.
      nowSpy.mockReturnValue(
        1_000_000 + BRAZE_BANNER_REFRESH_COOLDOWN_MS * 3 + 100,
      );
      const refreshError = new Error('Background refresh failed');
      handleRequest.mockRejectedValueOnce(refreshError);
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(rawBanner);
      await flush();
      expect(captureException).toHaveBeenCalledWith(refreshError);
      expect(publishedBannerUpdated).toHaveBeenCalledTimes(1);
    });

    it('deduplicates concurrent in-flight getBanner calls for the same placement and profile', async () => {
      let resolveBanner!: (value: BrazeBanner) => void;
      const { service, handleRequest } = setup();
      await flush();
      handleRequest.mockClear();
      handleRequest.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveBanner = resolve;
          }),
      );

      const firstPromise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      const secondPromise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      await flush();

      expect(handleRequest).toHaveBeenCalledTimes(1);

      resolveBanner(rawBanner);
      const [first, second] = await Promise.all([firstPromise, secondPromise]);
      expect(first).toStrictEqual(rawBanner);
      expect(second).toStrictEqual(rawBanner);
    });

    it('returns null for unknown placements or ineligible wallet states', async () => {
      const { service, handleRequest, update } = setup();
      await flush();
      handleRequest.mockClear();

      expect(await service.getBanner('unknown-placement')).toBeNull();

      await update(
        { optedIn: false, optedInToMarketing: false },
        'AnalyticsController:stateChange',
      );
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toBeNull();
      expect(handleRequest).not.toHaveBeenCalled();

      await update(
        { optedIn: true, isUnlocked: false, canonicalProfileId: undefined },
        'AnalyticsController:stateChange',
      );
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toBeNull();
    });

    it('invalidates banner cache on profile change, snapInstalled, and clear', async () => {
      const { service, handleRequest, publishSnapEvent, update } = setup();
      await flush();
      handleRequest.mockResolvedValue(rawBanner);

      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      handleRequest.mockClear();

      // Same profile hits cache.
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      expect(handleRequest).not.toHaveBeenCalled();

      // Profile change clears cache.
      await update({ canonicalProfileId: 'canonical-456' });
      handleRequest.mockClear();
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      expect(handleRequest).toHaveBeenCalledTimes(1);

      // snapInstalled clears cache.
      await publishSnapEvent('SnapController:snapInstalled');
      handleRequest.mockClear();
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      expect(handleRequest).toHaveBeenCalledTimes(1);

      // Clear on opt-out clears cache; re-enabling fetches fresh.
      await update({ useExternalServices: false });
      await update({ useExternalServices: true });
      handleRequest.mockClear();
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      expect(handleRequest).toHaveBeenCalledTimes(1);
    });

    it('returns null within BRAZE_BANNER_WAIT_TIMEOUT_MS if syncUser is stalled', async () => {
      jest.useFakeTimers();
      const { service, handleRequest } = setup();
      // Keep startup syncUser pending indefinitely.
      handleRequest.mockImplementation(() => new Promise(() => undefined));

      const bannerPromise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      await jest.advanceTimersByTimeAsync(BRAZE_BANNER_WAIT_TIMEOUT_MS);

      expect(await bannerPromise).toBeNull();
      expect(captureException).not.toHaveBeenCalled();
    });

    it('deduplicates impressions in memory and forwards click and dismiss to the snap', async () => {
      const { service, handleRequest } = setup();
      await flush();
      handleRequest.mockResolvedValue(rawBanner);

      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      handleRequest.mockClear();
      handleRequest.mockResolvedValue({ logged: true, flushed: true });

      await service.logBannerImpression(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );
      await service.logBannerImpression(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );
      expect(handleRequest).toHaveBeenCalledTimes(1);
      expect(handleRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            method: 'logBannerInteraction',
            params: expect.objectContaining({
              placementId: BRAZE_BANNER_HOME_PLACEMENT_ID,
              bannerId: 'banner-1',
              profileId: 'canonical-123',
              interaction: 'impression',
            }),
          }),
        }),
      );

      await service.logBannerClick(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');
      await service.dismissBanner(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');
      expect(handleRequest).toHaveBeenCalledTimes(3);

      // Next mount after dismissal refreshes immediately for any follow-up campaign.
      const nextBanner: BrazeBanner = {
        ...rawBanner,
        id: 'banner-2',
        body: 'Second banner',
      };
      handleRequest.mockResolvedValueOnce(nextBanner);
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(nextBanner);
      expect(handleRequest).toHaveBeenCalledTimes(4);
    });

    it('waits for an in-flight dismissBanner before fetching the next banner', async () => {
      let resolveDismiss!: (value: {
        logged: boolean;
        flushed: boolean;
      }) => void;
      const { service, handleRequest } = setup();
      await flush();
      handleRequest.mockResolvedValueOnce(rawBanner);
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      handleRequest.mockClear();

      const nextBanner: BrazeBanner = {
        ...rawBanner,
        id: 'banner-2',
        body: 'Second banner',
      };
      handleRequest
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveDismiss = resolve;
            }),
        )
        .mockResolvedValueOnce(nextBanner);

      const dismissPromise = service.dismissBanner(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );
      await flush();

      const getPromise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      await flush();

      // Only the dismiss RPC has fired so far; getBanner waits for it.
      expect(handleRequest).toHaveBeenCalledTimes(1);

      resolveDismiss({ logged: true, flushed: true });
      await dismissPromise;

      expect(await getPromise).toStrictEqual(nextBanner);
      expect(handleRequest).toHaveBeenCalledTimes(2);
    });

    it('does not drop dismissBanner when syncUser exceeds BRAZE_BANNER_WAIT_TIMEOUT_MS', async () => {
      const { service, handleRequest, update } = setup();
      await flush();
      handleRequest.mockResolvedValueOnce(rawBanner);
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      handleRequest.mockClear();

      jest.useFakeTimers();

      const closePromise = update(
        { isUiOpen: false },
        'ClientController:stateChange',
      );
      await jest.advanceTimersByTimeAsync(0);
      await closePromise;

      let resolveSync!: (value: { flushed: boolean }) => void;
      handleRequest.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSync = resolve;
          }),
      );
      const reopenPromise = update(
        { isUiOpen: true },
        'ClientController:stateChange',
      );
      await jest.advanceTimersByTimeAsync(0);

      const dismissPromise = service.dismissBanner(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );
      const getPromise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);

      // Even after the UI wait timeout elapses, getBanner yields null without
      // dropping the pending dismissal.
      await jest.advanceTimersByTimeAsync(BRAZE_BANNER_WAIT_TIMEOUT_MS + 1_000);
      expect(await getPromise).toBeNull();

      handleRequest.mockResolvedValueOnce({ logged: true, flushed: false });
      resolveSync({ flushed: false });
      await jest.advanceTimersByTimeAsync(0);
      await reopenPromise;
      await dismissPromise;

      expect(handleRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            method: 'logBannerInteraction',
            params: expect.objectContaining({
              placementId: BRAZE_BANNER_HOME_PLACEMENT_ID,
              bannerId: 'banner-1',
              profileId: 'canonical-123',
              interaction: 'dismiss',
            }),
          }),
        }),
      );

      const nextBanner: BrazeBanner = {
        ...rawBanner,
        id: 'banner-2',
        body: 'Second banner',
      };
      handleRequest.mockResolvedValueOnce(nextBanner);
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(nextBanner);
    });

    it('delivers dismissBanner and logBannerClick while kept, and skips after clear', async () => {
      const { service, handleRequest, lockWithLegacySignOut, update } = setup();
      await flush();
      handleRequest.mockResolvedValueOnce(rawBanner);
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      handleRequest.mockClear();
      handleRequest.mockResolvedValue({ logged: true, flushed: true });

      // Opening a banner deep link closes the popup (`isUiOpen: false` -> keep).
      await update({ isUiOpen: false }, 'ClientController:stateChange');
      await service.logBannerClick(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');
      expect(handleRequest).toHaveBeenCalledTimes(1);
      expect(handleRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            method: 'logBannerInteraction',
            params: expect.objectContaining({
              bannerId: 'banner-1',
              profileId: 'canonical-123',
              interaction: 'click',
            }),
          }),
        }),
      );

      // Locking the wallet (`keep`) still preserves and forwards the dismissal.
      await lockWithLegacySignOut();
      await service.dismissBanner(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');
      expect(handleRequest).toHaveBeenCalledTimes(2);
      expect(handleRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            method: 'logBannerInteraction',
            params: expect.objectContaining({
              bannerId: 'banner-1',
              profileId: 'canonical-123',
              interaction: 'dismiss',
            }),
          }),
        }),
      );

      // Turning off Basic Functionality (`clear`) must never log interactions.
      await update({ useExternalServices: false });
      await service.dismissBanner(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');
      expect(handleRequest).toHaveBeenCalledTimes(2);
    });

    it('does not attach a dismiss from an earlier profile to a new profile', async () => {
      const { service, handleRequest, update } = setup();
      await flush();
      handleRequest.mockResolvedValueOnce(rawBanner);
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      handleRequest.mockClear();

      let resolveProfileSync!: (value: { flushed: boolean }) => void;
      handleRequest.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveProfileSync = resolve;
          }),
      );

      const profileSwitchPromise = update({
        canonicalProfileId: 'canonical-456',
      });
      await Promise.resolve();

      const dismissPromise = service.dismissBanner(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );

      resolveProfileSync({ flushed: true });
      await profileSwitchPromise;
      await dismissPromise;

      // Only syncUser for canonical-456 ran; no logBannerInteraction for canonical-456.
      expect(handleRequest).toHaveBeenCalledTimes(1);
      expect(handleRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            method: 'syncUser',
            params: expect.objectContaining({ profileId: 'canonical-456' }),
          }),
        }),
      );

      // Even after the switch completes, a stale UI dismiss for banner-1 is ignored.
      await service.dismissBanner(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');
      expect(handleRequest).toHaveBeenCalledTimes(1);
    });

    it('drops dismissBanner when consent is revoked or snap state resets mid-wait, and skips while Installing or Updating', async () => {
      const first = setup();
      await flush();
      first.handleRequest.mockResolvedValueOnce(rawBanner);
      await first.service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      first.handleRequest.mockClear();

      // Snap Installing / Updating blocks getBanner and dismissBanner.
      first.setState({ snapStatus: SnapStatus.Installing });
      expect(
        await first.service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toBeNull();
      first.setState({ snapStatus: SnapStatus.Updating });
      await first.service.dismissBanner(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );
      expect(first.handleRequest).not.toHaveBeenCalled();

      // Consent revoked mid-wait while syncUser is pending cancels dismissBanner.
      first.setState({ snapStatus: SnapStatus.Stopped });
      let resolveSync!: (value: { flushed: boolean }) => void;
      first.handleRequest.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSync = resolve;
          }),
      );
      const localeSync = first.update(
        { currentLocale: 'fr' },
        'AuthenticationController:stateChange',
      );
      await Promise.resolve();

      const revokeDismiss = first.service.dismissBanner(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );
      const revokePromise = first.update(
        { useExternalServices: false },
        'AnalyticsController:stateChange',
      );
      resolveSync({ flushed: true });
      await Promise.all([localeSync, revokePromise, revokeDismiss]);
      expect(first.handleRequest).toHaveBeenCalledTimes(1);

      // snapInstalled + keep mid-wait clears #lastSnapProfileId and cancels dismissBanner.
      const second = setup();
      await flush();
      second.handleRequest.mockResolvedValueOnce(rawBanner);
      await second.service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      second.handleRequest.mockClear();

      let resolveSecondSync!: (value: { flushed: boolean }) => void;
      second.handleRequest.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondSync = resolve;
          }),
      );
      const secondLocaleSync = second.update(
        { currentLocale: 'fr' },
        'AuthenticationController:stateChange',
      );
      await Promise.resolve();

      const resetDismiss = second.service.dismissBanner(
        BRAZE_BANNER_HOME_PLACEMENT_ID,
        'banner-1',
      );
      second.setState({ snapStatus: SnapStatus.Stopped });
      const snapReset = second.publishSnapEvent('SnapController:snapInstalled');
      const uiClose = second.update(
        { isUiOpen: false },
        'ClientController:stateChange',
      );
      resolveSecondSync({ flushed: true });
      await Promise.all([secondLocaleSync, snapReset, uiClose, resetDismiss]);
      expect(second.handleRequest).toHaveBeenCalledTimes(1);
    });

    it('does not let a pre-dismiss in-flight getBanner recache or evict a post-dismiss fetch', async () => {
      let resolveFetch1!: (value: BrazeBanner | null) => void;
      let resolveFetch2!: (value: BrazeBanner | null) => void;
      const nextBanner: BrazeBanner = {
        ...rawBanner,
        id: 'banner-2',
        body: 'Second banner',
      };

      const { service, handleRequest } = setup();
      await flush();
      handleRequest.mockClear();

      handleRequest
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFetch1 = resolve;
            }),
        )
        .mockResolvedValueOnce({ logged: true, flushed: true })
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFetch2 = resolve;
            }),
        );

      const fetch1Promise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      await flush();

      await service.dismissBanner(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');

      const fetch2Promise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      const fetch3Promise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      await flush();
      expect(handleRequest).toHaveBeenCalledTimes(3);

      // The stale pre-dismiss fetch resolves while fetch2 occupies the same key.
      resolveFetch1(rawBanner);
      expect(await fetch1Promise).toBeNull();

      // A concurrent caller still joins fetch2 rather than starting a 4th RPC.
      const fetch4Promise = service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      await flush();
      expect(handleRequest).toHaveBeenCalledTimes(3);

      resolveFetch2(nextBanner);
      expect(await fetch2Promise).toStrictEqual(nextBanner);
      expect(await fetch3Promise).toStrictEqual(nextBanner);
      expect(await fetch4Promise).toStrictEqual(nextBanner);

      // The post-dismiss banner stays cached, not overwritten by rawBanner.
      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(nextBanner);
      expect(handleRequest).toHaveBeenCalledTimes(3);
    });

    // Also suppresses BrazeService:bannerUpdated when dismissed during a stale refresh.
    it('does not emit bannerUpdated if dismissed while a stale refresh is in flight', async () => {
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
      const { service, handleRequest, publishedBannerUpdated } = setup();
      await flush();
      handleRequest.mockResolvedValueOnce(rawBanner);
      await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID);
      handleRequest.mockClear();

      nowSpy.mockReturnValue(1_000_000 + BRAZE_BANNER_REFRESH_COOLDOWN_MS);
      let resolveStaleRefresh!: (value: BrazeBanner | null) => void;
      handleRequest
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveStaleRefresh = resolve;
            }),
        )
        .mockResolvedValueOnce({ logged: true, flushed: true });

      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toStrictEqual(rawBanner);
      await service.dismissBanner(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');

      resolveStaleRefresh({ ...rawBanner, body: 'Stale updated body' });
      await flush();

      expect(publishedBannerUpdated).not.toHaveBeenCalled();
    });

    it('publishes BrazeService:userIdentified only after a flushed identify', async () => {
      const { handleRequest, publishedUserIdentified, update } =
        setup(lockedState);
      await flush();
      expect(publishedUserIdentified).not.toHaveBeenCalled();

      handleRequest.mockResolvedValueOnce({ flushed: false });
      await update({
        isUnlocked: true,
        isSignedIn: true,
        canonicalProfileId: 'canonical-123',
      });
      expect(publishedUserIdentified).not.toHaveBeenCalled();

      await update({});
      expect(publishedUserIdentified).toHaveBeenCalledTimes(1);

      await update({ useExternalServices: false });
      expect(publishedUserIdentified).toHaveBeenCalledTimes(1);
    });

    it('reports unexpected banner RPC errors through captureException', async () => {
      const { service, handleRequest } = setup();
      await flush();
      const error = new Error('Snap error');
      handleRequest.mockRejectedValue(error);

      expect(
        await service.getBanner(BRAZE_BANNER_HOME_PLACEMENT_ID),
      ).toBeNull();
      await service.logBannerClick(BRAZE_BANNER_HOME_PLACEMENT_ID, 'banner-1');
      expect(captureException).toHaveBeenCalledTimes(2);
    });
  });
});
