import type { Json } from '@metamask/utils';
import type { AuthenticationControllerState } from '@metamask/profile-sync-controller/auth';
import { ENVIRONMENT } from '../../../../shared/constants/build';
import { getBaseSemVerVersion } from '../../../../shared/lib/feature-flags/version-gating';
import { TraceName } from '../../../../shared/lib/trace';
import {
  readActiveSpan,
  startServiceWorkerSentry,
  stopServiceWorkerSentry,
} from '../../../../test/lib/service-worker-sentry';
import { createMockMessenger } from '../test-utils';
import {
  getConfigForRemoteFeatureFlagRequest,
  getClientConfigApiServiceInstanceOptions,
  getRemoteFeatureFlagControllerInstanceOptions,
} from './remote-feature-flag-controller';

jest.mock('../../../../shared/lib/feature-flags/version-gating', () => ({
  getBaseSemVerVersion: jest.fn(() => '1.2.3'),
}));

/**
 * Build a minimal `AuthenticationController` state object for messenger mocks.
 *
 * @param overrides - Fields merged onto the default unsigned-in state.
 * @returns The mocked authentication state.
 */
function mockAuthState(
  overrides: Record<string, unknown> = {},
): AuthenticationControllerState {
  return {
    isSignedIn: false,
    ...overrides,
  } as AuthenticationControllerState;
}

/**
 * Build the `RemoteFeatureFlagController` instance options with a messenger
 * whose `AnalyticsController:getState` resolves to the given metaMetrics id.
 *
 * @param state - The persisted state passed to the builder.
 * @param analyticsId - The metaMetrics id the messenger resolves.
 * @returns The built instance options.
 */
function buildOptions(
  state: Record<string, Record<string, Json>>,
  analyticsId = 'metrics-id',
) {
  const messenger = createMockMessenger();
  messenger.registerActionHandler('AnalyticsController:getState', () => ({
    analyticsId,
    optedIn: false,
  }));
  return getRemoteFeatureFlagControllerInstanceOptions({ messenger, state });
}

function buildOptionsWithAuthState(authState: Record<string, unknown>) {
  const messenger = createMockMessenger();
  messenger.registerActionHandler('AnalyticsController:getState', () => ({
    analyticsId: 'metrics-id',
    optedIn: false,
  }));
  messenger.registerActionHandler('AuthenticationController:getState', () =>
    mockAuthState(authState),
  );
  return getRemoteFeatureFlagControllerInstanceOptions({
    messenger,
    state: {},
  });
}

describe('getRemoteFeatureFlagControllerInstanceOptions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not set the client config API service on the controller options', () => {
    const options = buildOptions({});

    expect(options).not.toHaveProperty('clientConfigApiService');
  });

  it('resolves the MetaMetrics id from AnalyticsController via the messenger', () => {
    const options = buildOptions({}, 'metrics-id');

    expect(options.getMetaMetricsId?.()).toBe('metrics-id');
  });

  it('resolves the canonical profile id from AuthenticationController via the messenger', () => {
    const options = buildOptionsWithAuthState({
      isSignedIn: true,
      srpSessionData: {
        'srp-1': { profile: { canonicalProfileId: 'canonical-id' } },
      },
    });

    expect(options.getCanonicalProfileId?.()).toBe('canonical-id');
  });

  it('falls back to the MetaMetrics id when no session profile is present', () => {
    const options = buildOptionsWithAuthState({ srpSessionData: {} });

    expect(options.getCanonicalProfileId?.()).toBe('metrics-id');
  });

  it('falls back to the MetaMetrics id when srpSessionData is absent', () => {
    const options = buildOptionsWithAuthState({});

    expect(options.getCanonicalProfileId?.()).toBe('metrics-id');
  });

  it('returns an empty MetaMetrics id when AnalyticsController is not registered', () => {
    const messenger = createMockMessenger();
    const options = getRemoteFeatureFlagControllerInstanceOptions({
      messenger,
      state: {},
    });

    expect(options.getMetaMetricsId?.()).toBe('');
  });

  it('returns an empty canonical profile id when AuthenticationController is not registered', () => {
    const messenger = createMockMessenger();
    const options = getRemoteFeatureFlagControllerInstanceOptions({
      messenger,
      state: {},
    });

    expect(options.getCanonicalProfileId?.()).toBe('');
  });

  it('falls back to the MetaMetrics id when AuthenticationController is not registered', () => {
    const options = buildOptions({});

    expect(options.getCanonicalProfileId?.()).toBe('metrics-id');
  });

  it('includes empty defaultFeatureFlags and metaMetricsFlags stubs', () => {
    const options = buildOptions({});

    expect(options.defaultFeatureFlags).toStrictEqual({});
    expect(options.metaMetricsFlags).toStrictEqual([]);
  });

  it('uses the configured client version and 15-minute fetch interval', () => {
    const options = buildOptions({});

    expect(getBaseSemVerVersion).toHaveBeenCalled();
    expect(options.clientVersion).toBe('1.2.3');
    expect(options.fetchInterval).toBe(15 * 60 * 1000);
  });

  it('reads prevClientVersion from persisted AppMetadataController state', () => {
    const options = buildOptions({
      AppMetadataController: { currentAppVersion: '1.0.0' },
    });

    expect(options.prevClientVersion).toBe('1.0.0');
  });

  it('leaves prevClientVersion undefined when AppMetadataController state is absent', () => {
    const options = buildOptions({});

    expect(options.prevClientVersion).toBeUndefined();
  });

  it('is enabled when onboarding is complete and external services are on', () => {
    const options = buildOptions({
      OnboardingController: { completedOnboarding: true },
      PreferencesController: { useExternalServices: true },
    });

    expect(options.disabled).toBe(false);
  });

  it('is disabled when onboarding is incomplete', () => {
    const options = buildOptions({
      OnboardingController: { completedOnboarding: false },
      PreferencesController: { useExternalServices: true },
    });

    expect(options.disabled).toBe(true);
  });

  it('is disabled when external services are turned off', () => {
    const options = buildOptions({
      OnboardingController: { completedOnboarding: true },
      PreferencesController: { useExternalServices: false },
    });

    expect(options.disabled).toBe(true);
  });

  it('is disabled when neither onboarding nor preferences state is present', () => {
    const options = buildOptions({});

    expect(options.disabled).toBe(true);
  });

  it('stays enabled when onboarding is complete and useExternalServices is absent (defaults to on)', () => {
    const options = buildOptions({
      OnboardingController: { completedOnboarding: true },
      PreferencesController: {},
    });

    expect(options.disabled).toBe(false);
  });
});

describe('getConfigForRemoteFeatureFlagRequest', () => {
  const originalBuildType = process.env.METAMASK_BUILD_TYPE;
  const originalEnvironment = process.env.METAMASK_ENVIRONMENT;

  afterEach(() => {
    process.env.METAMASK_BUILD_TYPE = originalBuildType;
    process.env.METAMASK_ENVIRONMENT = originalEnvironment;
  });

  it('returns config in mapping', () => {
    const result = getConfigForRemoteFeatureFlagRequest();
    expect(result).toStrictEqual({
      distribution: 'main',
      environment: 'dev',
    });
  });

  it('returns config when not matching default mapping', () => {
    process.env.METAMASK_BUILD_TYPE = 'non-existent-distribution';
    process.env.METAMASK_ENVIRONMENT = ENVIRONMENT.RELEASE_CANDIDATE;

    const result = getConfigForRemoteFeatureFlagRequest();
    expect(result).toStrictEqual({
      distribution: 'main',
      environment: 'rc',
    });
  });

  // @ts-expect-error ESLint is misconfigured and not applying Jest types to this file
  it.each(Object.values(ENVIRONMENT))(
    'returns main-exp for experimental build in "%s" environment',
    async (environment: keyof typeof ENVIRONMENT) => {
      process.env.METAMASK_BUILD_TYPE = 'experimental';
      process.env.METAMASK_ENVIRONMENT = environment;

      const result = getConfigForRemoteFeatureFlagRequest();
      expect(result).toStrictEqual({
        distribution: 'main',
        environment: 'exp',
      });
    },
  );
});

describe('getClientConfigApiServiceInstanceOptions', () => {
  const originalBuildType = process.env.METAMASK_BUILD_TYPE;
  const originalEnvironment = process.env.METAMASK_ENVIRONMENT;

  afterEach(() => {
    process.env.METAMASK_BUILD_TYPE = originalBuildType;
    process.env.METAMASK_ENVIRONMENT = originalEnvironment;
    stopServiceWorkerSentry();
    jest.restoreAllMocks();
  });

  it('returns the fetch function and the extension client config', () => {
    process.env.METAMASK_BUILD_TYPE = 'flask';
    process.env.METAMASK_ENVIRONMENT = ENVIRONMENT.PRODUCTION;

    const options = getClientConfigApiServiceInstanceOptions();

    expect(options).toStrictEqual({
      fetch: expect.any(Function),
      config: {
        client: 'extension',
        distribution: 'flask',
        environment: 'prod',
      },
    });
  });

  it('fetches flags requested with no caller under their own root trace (real SDK)', async () => {
    const ambientTraceId = startServiceWorkerSentry();
    let seen: ReturnType<typeof readActiveSpan>;
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      seen = readActiveSpan();
      return new Response('[]');
    });

    await getClientConfigApiServiceInstanceOptions().fetch(
      'https://client-config.test/flags',
    );

    expect(seen).toStrictEqual({
      traceId: expect.any(String),
      rootName: TraceName.RemoteFeatureFlagsFetch,
    });
    expect(seen?.traceId).not.toBe(ambientTraceId);
  });
});
