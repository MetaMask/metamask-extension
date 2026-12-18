/**
 * @jest-environment node
 */
import { cloneDeep } from 'lodash';
import nock from 'nock';
import { obj as createThroughStream } from 'through2';
import {
  ListNames,
  METAMASK_STALELIST_URL,
  METAMASK_HOTLIST_DIFF_URL,
  PHISHING_CONFIG_BASE_URL,
  METAMASK_STALELIST_FILE,
  METAMASK_HOTLIST_DIFF_FILE,
  RequestSourceFlow,
} from '@metamask/phishing-controller';
import {
  EthAccountType,
  SolAccountType,
  TrxAccountType,
} from '@metamask/keyring-api';
import { KeyringType as KeyringTypeV2 } from '@metamask/keyring-api/v2';
import { MOCK_ANY_NAMESPACE, Messenger } from '@metamask/messenger';
import { LoggingController, LogType } from '@metamask/logging-controller';
import { MultichainAccountService } from '@metamask/multichain-account-service';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import ObjectMultiplex from '@metamask/object-multiplex';
import {
  Caip25CaveatType,
  Caip25EndowmentPermissionName,
  KnownSessionProperties,
  getEthAccounts,
} from '@metamask/chain-agnostic-permission';
import { SubjectType } from '@metamask/permission-controller';
import { createSnapsMethodMiddleware } from '@metamask/snaps-rpc-methods';
import log from 'loglevel';
import browser from 'webextension-polyfill';
import { JsonRpcEngine } from '@metamask/json-rpc-engine';
import { errorCodes } from '@metamask/rpc-errors';
import { ApprovalType, ERC20 } from '@metamask/controller-utils';
import { parseCaipAccountId } from '@metamask/utils';

import { createTestProviderTools } from '../../test/stub/provider';
import {
  InternalKeyringType,
  SnapKeyringType,
} from '../../shared/constants/keyring';
import { KEYRING_DEVICE_PROPERTY_MAP } from '../../shared/constants/hardware-wallets';
import { LOG_EVENT } from '../../shared/constants/logs';
import mockEncryptor from '../../test/lib/mock-encryptor';

import { ETH_EOA_METHODS } from '../../shared/constants/eth-methods';
import { createMockInternalAccount } from '../../test/jest/mocks';
import { mockNetworkState } from '../../test/stub/networks';
import * as NetworkFailoverModule from '../../shared/constants/network-failover';
import { withResolvers } from '../../shared/lib/promise-with-resolvers';
import { flushPromises } from '../../test/lib/timer-helpers';
import { FirstTimeFlowType } from '../../shared/constants/onboarding';
import { MultichainNetworks } from '../../shared/constants/multichain/networks';
import { toAssetId } from '../../shared/lib/asset-utils';
import * as gatorPermissionFeatureFlags from '../../shared/lib/gator-permissions/feature-flags';
import * as brazeLib from '../../shared/lib/braze';
import * as environment from '../../shared/lib/environment';
import * as metamaskControllerUtils from '../../shared/lib/metamask-controller-utils';
import { trace, endTrace, TraceName } from '../../shared/lib/trace';
import { TOKEN_TRANSFER_LOG_TOPIC_HASH } from '../../shared/lib/transactions-controller-utils';
import * as utils from './lib/util';
import { METAMASK_COOKIE_HANDLER } from './constants/stream';
import {
  getAuthorizedScopesByOrigin,
  getOriginsWithSessionProperty,
  getPermittedAccountsForScopesByOrigin,
} from './controllers/permissions';
import { forwardRequestToSnap } from './lib/forwardRequestToSnap';
import { getSentinelApiMessenger } from './lib/transaction/sentinel-api';
import { trackEvent } from './controllers/analytics';
import MetaMaskController from './metamask-controller';

jest.mock('./controllers/analytics', () => ({
  ...jest.requireActual('./controllers/analytics'),
  trackEvent: jest.fn(),
}));

jest.mock('./messenger-client-init/perps-controller-init', () => ({
  PerpsControllerInit: jest
    .fn()
    .mockImplementation(({ controllerMessenger }) => {
      controllerMessenger.registerActionHandler(
        'PerpsController:getWebSocketConnectionState',
        () => 'disconnected',
      );
      return {
        messengerClient: {
          state: {},
          name: 'PerpsController',
          stopMarketDataPreload: jest.fn(),
        },
        api: {
          perpsDisconnect: jest.fn().mockResolvedValue(undefined),
        },
      };
    }),
}));

jest.mock('./messenger-client-init/ramps-controller-init', () => ({
  ...jest.requireActual('./messenger-client-init/ramps-controller-init'),
  RampsControllerInit: jest.fn().mockImplementation(() => ({
    messengerClient: {
      state: {},
      name: 'RampsController',
      init: jest.fn().mockResolvedValue(undefined),
      startOrderPolling: jest.fn(),
    },
    api: {
      setRampsUserRegion: jest.fn(),
      setRampsSelectedToken: jest.fn(),
      setRampsSelectedProvider: jest.fn(),
      setRampsSelectedPaymentMethod: jest.fn(),
      getRampsTokens: jest.fn(),
      getRampsProviders: jest.fn(),
      getRampsPaymentMethods: jest.fn(),
      getRampsQuotes: jest.fn(),
      getRampsBuyWidgetData: jest.fn(),
      addRampsPrecreatedOrder: jest.fn(),
      addRampsOrder: jest.fn(),
      removeRampsOrder: jest.fn(),
      refreshRampsOrder: jest.fn(),
      getRampsOrderFromCallback: jest.fn(),
    },
  })),
}));

jest.mock('./messenger-client-init/accounts/snap-account-service-init', () => ({
  SnapAccountServiceInit: jest
    .fn()
    .mockImplementation(({ controllerMessenger }) => {
      controllerMessenger.registerActionHandler(
        'SnapAccountService:ensureReady',
        // Never-resolving promise: prevents any Snap provider from proceeding
        // past `ensureReady`, so no Snap accounts get created during init.
        () => new Promise(() => undefined),
      );
      return {
        memStateKey: null,
        persistedStateKey: null,
        messengerClient: {
          init: jest.fn().mockResolvedValue(undefined),
          name: 'SnapAccountService',
        },
      };
    }),
}));

jest.mock('webextension-polyfill', () => ({
  runtime: {
    id: 'fake-extension-id',
    onInstalled: {
      addListener: jest.fn(),
    },
    onMessageExternal: {
      addListener: jest.fn(),
    },
    getPlatformInfo: jest.fn().mockResolvedValue({ os: 'mac' }),
    setUninstallURL: jest.fn(),
    getURL: jest.fn(() => 'chrome-extension://fake-extension-id/home.html'),
  },
  storage: {
    local: {
      get: jest.fn().mockResolvedValue({}),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
    },
    session: {
      set: jest.fn(),
    },
  },
  alarms: {
    getAll: jest.fn(() => Promise.resolve([])),
    create: jest.fn(),
    clear: jest.fn(),
    onAlarm: {
      addListener: jest.fn(),
    },
  },
}));

// Use the actual mocked module so all code importing webextension-polyfill
// shares the same mock instance
const browserPolyfillMock = jest.mocked(browser);

// Push notifications subscribe through Firebase Cloud Messaging. The composed
// background uses the real web push service, so mocking the Firebase SDK keeps
// the wiring real without any network access. `firebase` is a transitive
// dependency here, so the tests assert on these wrappers instead of importing
// the package. The factories only reference the shared values inside function
// bodies, because the mocked modules are first required while the module under
// test is being imported.
const mockFirebaseApp = { name: 'mock-firebase-app' };
const mockFirebaseMessagingInstance = { app: mockFirebaseApp };
const mockGetFirebaseApp = jest.fn(() => mockFirebaseApp);
const mockInitializeFirebaseApp = jest.fn(() => mockFirebaseApp);
const mockGetFirebaseMessaging = jest.fn(() => mockFirebaseMessagingInstance);
const mockOnFirebaseBackgroundMessage = jest.fn(() => jest.fn());
const mockIsFirebaseSupported = jest.fn(() => Promise.resolve(true));
const mockGetFirebaseToken = jest.fn();
const mockDeleteFirebaseToken = jest.fn();

jest.mock('firebase/app', () => ({
  getApp: (...args) => mockGetFirebaseApp(...args),
  initializeApp: (...args) => mockInitializeFirebaseApp(...args),
}));

jest.mock('firebase/messaging', () => ({
  getToken: (...args) => mockGetFirebaseToken(...args),
  deleteToken: (...args) => mockDeleteFirebaseToken(...args),
}));

jest.mock('firebase/messaging/sw', () => ({
  getMessaging: (...args) => mockGetFirebaseMessaging(...args),
  onBackgroundMessage: (...args) => mockOnFirebaseBackgroundMessage(...args),
  isSupported: (...args) => mockIsFirebaseSupported(...args),
}));

const { LocalNodeStub } = require('../../test/stub/local-node');

const localNodeServer = new LocalNodeStub();

const mockULIDs = [
  '01JKAF3DSGM3AB87EM9N0K41AJ',
  '01JKAF3KP7VPAG0YXEDTDRB6ZV',
  '01JKAF3KP7VPAG0YXEDTDRB6ZW',
  '01JKAF3KP7VPAG0YXEDTDRB6ZX',
];

function* ulidGenerator(ulids = mockULIDs) {
  for (const id of ulids) {
    yield id;
  }
  throw new Error('should not be called after exhausting provided IDs');
}

/**
 * Utility function that waits for all pending promises to be resolved.
 * This is necessary when testing asynchronous execution flows that are
 * initiated by synchronous calls.
 *
 * @returns A promise that resolves when all pending promises are completed.
 */
async function waitForAllPromises() {
  // Wait for next tick to flush all pending promises. It's requires since
  // we are testing some asynchronous execution flows that are started by
  // synchronous calls.
  await new Promise(process.nextTick);
}

/**
 * Generate mock patches for a complete state replacement.
 *
 * @returns A list of mock patches.
 */
function getMockPatches() {
  return [{ op: 'replace', path: [], value: {} }];
}

let mockUlidGenerator = ulidGenerator();

jest.mock('ulid', () => ({
  ulid: jest.fn().mockImplementation(() => mockUlidGenerator.next().value),
}));

let loggerMiddlewareMock;
const initializeMockMiddlewareLog = () => {
  loggerMiddlewareMock = {
    requests: [],
    responses: [],
  };
};
const tearDownMockMiddlewareLog = () => {
  loggerMiddlewareMock = undefined;
};

const createLoggerMiddlewareMock = () => (req, res, next) => {
  if (loggerMiddlewareMock) {
    loggerMiddlewareMock.requests.push(req);
    next((cb) => {
      loggerMiddlewareMock.responses.push(res);
      cb();
    });
    return;
  }
  next();
};

jest.mock('./controllers/permissions/specifications', () => ({
  ...jest.requireActual('./controllers/permissions/specifications'),
  validateCaveatAccounts: jest.fn(),
  validateCaveatNetworks: jest.fn(),
}));

jest.mock('./lib/createLoggerMiddleware', () => createLoggerMiddlewareMock);

// Wraps the real snaps middleware so tests can read the hooks the controller
// passes to it, such as `trackError`.
jest.mock('@metamask/snaps-rpc-methods', () => {
  const actual = jest.requireActual('@metamask/snaps-rpc-methods');
  return {
    ...actual,
    createSnapsMethodMiddleware: jest.fn(actual.createSnapsMethodMiddleware),
  };
});

jest.mock('./lib/rpc-method-middleware', () => ({
  ...jest.requireActual('./lib/rpc-method-middleware'),
  createEip1193MethodMiddleware: () => (_req, _res, next, _end) => {
    next();
  },
  createEthAccountsMethodMiddleware: () => (_req, _res, next, _end) => {
    next();
  },
  createMultichainApiMethodMiddleware: () => (req, res, next, end) => {
    if (req.method?.startsWith('wallet_')) {
      res.result = null;
      return end();
    }
    return next();
  },
  createMultichainInvokedMethodMiddleware: () => (_req, _res, next, _end) => {
    next();
  },
  createUnsupportedMethodMiddleware: () => (_req, _res, next, _end) => {
    next();
  },
}));

jest.mock('../../shared/lib/trace', () => ({
  ...jest.requireActual('../../shared/lib/trace'),
  getPerformanceTimestamp: jest.fn(() => 1_000),
  // Run the callback only for the RPC-dispatch path; other instrumentation
  // traces stay no-ops, as the rest of the suite assumes.
  trace: jest.fn((request, fn) =>
    request?.op === 'rpc.handler' ? fn?.() : undefined,
  ),
  endTrace: jest.fn(),
}));

// Records the options the controller wires the bridge with, so the callbacks it
// passes can be exercised without standing up the Hyperliquid SDK.
const perpsStreamBridgeOptions = [];
const mockPerpsStreamCanEmit = jest.fn().mockReturnValue(true);
jest.mock('./controllers/perps/perps-stream-bridge', () => ({
  PerpsStreamBridge: class {
    static invalidateController = jest.fn();

    constructor(options) {
      perpsStreamBridgeOptions.push(options);
    }

    bridgeApi = () => ({});

    canEmit = (...args) => mockPerpsStreamCanEmit(...args);

    dispose = jest.fn();
  },
}));

const mockIsManifestV3 = jest.fn().mockReturnValue(false);
jest.mock('../../shared/lib/mv3.utils', () => ({
  get isManifestV3() {
    return mockIsManifestV3();
  },
}));

jest.mock('../../shared/lib/braze', () => ({
  ...jest.requireActual('../../shared/lib/braze'),
  isBrazeConfigured: jest.fn(() => false),
}));

jest.mock('./controllers/permissions', () => ({
  ...jest.requireActual('./controllers/permissions'),
  getAuthorizedScopesByOrigin: jest.fn(() => new Map()),
  getOriginsWithSessionProperty: jest.fn(),
  getPermittedAccountsForScopesByOrigin: jest.fn(() => new Map()),
}));

jest.mock('@metamask/utils', () => ({
  ...jest.requireActual('@metamask/utils'),
  parseCaipAccountId: jest.fn(),
}));

jest.mock('@metamask/chain-agnostic-permission', () => ({
  ...jest.requireActual('@metamask/chain-agnostic-permission'),
  getEthAccounts: jest.fn(),
}));

jest.mock('@metamask/core-backend', () => ({
  ...jest.requireActual('@metamask/core-backend'),
  createApiPlatformClient: jest.fn().mockReturnValue({
    queryClient: { fetchQuery: jest.fn().mockResolvedValue({}) },
    setCachedData: jest.fn(),
    getCachedData: jest.fn().mockReturnValue({}),
    accounts: { fetchV2SupportedNetworks: jest.fn().mockResolvedValue({}) },
  }),
}));

jest.mock('../../shared/lib/manifestFlags', () => ({
  getManifestFlags: jest.fn(() => ({})),
}));

jest.mock('../../shared/lib/gator-permissions/feature-flags', () => ({
  ...jest.requireActual('../../shared/lib/gator-permissions/feature-flags'),
  getEnabledAdvancedPermissions: jest.fn(() => []),
}));

jest.mock('../../shared/lib/selectors/smart-transactions', () => {
  const actual = jest.requireActual(
    '../../shared/lib/selectors/smart-transactions',
  );
  return {
    ...actual,
    getIsSmartTransaction: jest.fn(() => false),
    // Plain implementation avoids Reselect identity-function console warnings when
    // getTransactionMetricsRequest tests call through MetaMaskController.
    getSmartTransactionsPreferenceEnabled: (state) => {
      const preferences = state?.metamask?.preferences ?? {};
      const optIn = preferences.smartTransactionsOptInStatus;
      const DEFAULT_SMART_TRANSACTIONS_ENABLED = true;
      return optIn ?? DEFAULT_SMART_TRANSACTIONS_ENABLED;
    },
  };
});

jest.mock('./lib/forwardRequestToSnap', () => ({
  forwardRequestToSnap: jest.fn().mockResolvedValue({}),
}));

const TEST_SEED =
  'debris dizzy just program just float decrease vacant alarm reduce speak stadium';
const TEST_ADDRESS = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';
const TEST_ADDRESS_2 = '0xec1adf982415d2ef5ec55899b9bfb8bc0f29251b';
const TEST_ADDRESS_3 = '0xeb9e64b93097bc15f01f13eae97015c57ab64823';
const TEST_SEED_ALT =
  'setup olympic issue mobile velvet surge alcohol burger horse view reopen gentle';
const TEST_ADDRESS_ALT = '0xc42edfcc21ed14dda456aa0756c153f7985d8813';

const ALT_MAINNET_RPC_URL = 'http://localhost:8545';
const POLYGON_RPC_URL = 'https://polygon.llamarpc.com';

const NETWORK_CONFIGURATION_ID_1 = 'networkConfigurationId1';
const NETWORK_CONFIGURATION_ID_2 = 'networkConfigurationId2';

const ETH = 'ETH';
const MATIC = 'MATIC';

const POLYGON_CHAIN_ID = '0x89';
const MAINNET_CHAIN_ID = '0x1';

const firstTimeState = {
  config: {},
  AccountsController: {
    internalAccounts: {
      accounts: {},
      selectedAccount: '',
    },
  },
  NetworkController: {
    ...mockNetworkState(
      {
        rpcUrl: ALT_MAINNET_RPC_URL,
        chainId: MAINNET_CHAIN_ID,
        ticker: ETH,
        nickname: 'Alt Mainnet',
        id: NETWORK_CONFIGURATION_ID_1,
        blockExplorerUrl: undefined,
      },
      {
        rpcUrl: POLYGON_RPC_URL,
        chainId: POLYGON_CHAIN_ID,
        ticker: MATIC,
        nickname: 'Polygon',
        id: NETWORK_CONFIGURATION_ID_2,
        blockExplorerUrl: undefined,
      },
    ),
  },
  PhishingController: {
    phishingLists: [
      {
        allowlist: [],
        blocklist: ['test.metamask-phishing.io'],
        fuzzylist: [],
        tolerance: 0,
        version: 0,
        name: 'MetaMask',
      },
    ],
  },
};

const noop = () => undefined;

function createMockCronjobControllerStorageManager() {
  return {
    init: noop,
    getInitialState: noop,
    set: noop,
  };
}

/**
 * Replace a messenger-registered controller action handler.
 * Instance method spies do not affect LegacyBackgroundApiService calls, because
 * handlers are bound at controller construction via registerMethodActionHandlers.
 *
 * @param {object} controller - Controller exposing `.messenger` (BaseController).
 * @param {string} actionType - Full action type, e.g. `SeedlessOnboardingController:fetchAllSecretData`.
 * @param {Function} [implementation] - Optional mock implementation.
 * @returns {jest.Mock}
 */
function mockMessengerControllerAction(controller, actionType, implementation) {
  const impl =
    typeof implementation === 'function' ? jest.fn(implementation) : jest.fn();
  if (implementation !== undefined && typeof implementation !== 'function') {
    impl.mockResolvedValue(implementation);
  }
  // Unregister the locally bound handler, then re-register without re-delegating
  // to the parent (registerActionHandler would throw "already been delegated").
  controller.messenger.unregisterActionHandler(actionType);
  controller.messenger._internalRegisterDelegatedActionHandler(
    actionType,
    impl,
  );
  return impl;
}

/**
 * Replace a handler that the root messenger resolves for a delegated service
 * action, such as `LegacyBackgroundApiService`. Instance method spies do not
 * affect calls that other services make through the messenger.
 *
 * @param {object} rootMessenger - The root messenger.
 * @param {string} actionType - Full action type.
 * @returns {jest.Mock} The mock that replaces the handler.
 */
function mockRootMessengerAction(rootMessenger, actionType) {
  const impl = jest.fn();
  rootMessenger._internalUnregisterDelegatedActionHandler(actionType);
  rootMessenger._internalRegisterDelegatedActionHandler(actionType, impl);
  return impl;
}

/**
 * Like `mockRootMessengerAction`, but the spy calls the original handler.
 *
 * @param {object} rootMessenger - The root messenger.
 * @param {string} actionType - Full action type.
 * @returns {jest.Mock} The spy that wraps the handler.
 */
function spyOnRootMessengerAction(rootMessenger, actionType) {
  const original = rootMessenger.getAction(actionType);
  const spy = jest.fn((...args) => original(...args));
  rootMessenger._internalUnregisterDelegatedActionHandler(actionType);
  rootMessenger._internalRegisterDelegatedActionHandler(actionType, spy);
  return spy;
}

describe('MetaMaskController', () => {
  beforeAll(async () => {
    await localNodeServer.start();
  });

  beforeEach(() => {
    nock('https://min-api.cryptocompare.com')
      .persist()
      .get(/.*/u)
      .reply(200, '{"JPY":12415.9}');
    nock(PHISHING_CONFIG_BASE_URL)
      .persist()
      .get(METAMASK_STALELIST_FILE)
      .reply(
        200,
        JSON.stringify({
          version: 2,
          tolerance: 2,
          lastUpdated: 1,
          eth_phishing_detect_config: {
            fuzzylist: [],
            allowlist: [],
            blocklist: ['test.metamask-phishing.io'],
            name: ListNames.MetaMask,
          },
        }),
      )
      .get(METAMASK_HOTLIST_DIFF_FILE)
      .reply(
        200,
        JSON.stringify([
          {
            url: 'test.metamask-phishing.io',
            targetList: 'blocklist',
            timestamp: 0,
          },
        ]),
      );
    nock('https://client-side-detection.api.cx.metamask.io')
      .persist()
      .get('/v1/request-blocklist')
      .reply(
        200,
        JSON.stringify({
          recentlyAdded: [],
          recentlyRemoved: [],
          lastFetchedAt: 0,
        }),
      );
    nock('https://client-config.api.cx.metamask.io')
      .persist()
      .get('/v1/flags')
      .query(true)
      .reply(
        200,
        JSON.stringify([
          {
            // Required by validation in controller
            smartTransactionsNetworks: {},
          },
        ]),
      );
    nock('https://on-ramp.uat-api.cx.metamask.io')
      .get('/geolocation')
      .reply(200, 'US')
      .persist();
    nock('https://on-ramp.api.cx.metamask.io')
      .get('/geolocation')
      .reply(200, 'US')
      .persist();

    globalThis.sentry = {
      withIsolationScope: jest.fn(),
    };

    // Re-create the ULID generator to start over again the `mockULIDs` list.
    mockUlidGenerator = ulidGenerator();
  });

  afterEach(() => {
    jest.clearAllMocks();
    nock.cleanAll();
  });

  afterAll(async () => {
    await localNodeServer.quit();
  });

  describe('Phishing Detection Mock', () => {
    it('should be updated to use v1 of the API', () => {
      // Update the fixture above if this test fails
      expect(METAMASK_STALELIST_URL).toStrictEqual(
        'https://phishing-detection.api.cx.metamask.io/v1/stalelist',
      );
      expect(METAMASK_HOTLIST_DIFF_URL).toStrictEqual(
        'https://phishing-detection.api.cx.metamask.io/v2/diffsSince',
      );
    });
  });

  describe('createEnsureOnboardingCompleteCallback (integration)', () => {
    it('controller uses shared createEnsureOnboardingCompleteCallback when building initRequest', () => {
      const createEnsureOnboardingCompleteCallbackSpy = jest.spyOn(
        metamaskControllerUtils,
        'createEnsureOnboardingCompleteCallback',
      );
      const controllerMessenger = new Messenger({
        namespace: MOCK_ANY_NAMESPACE,
      });

      const _controller = new MetaMaskController({
        initLangCode: 'en_US',
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        platform: { _showNotification: jest.fn() },
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger,
      });
      expect(_controller).toBeDefined();

      expect(createEnsureOnboardingCompleteCallbackSpy).toHaveBeenCalledWith(
        controllerMessenger,
      );
      createEnsureOnboardingCompleteCallbackSpy.mockRestore();
    });
  });

  describe('BrazeService registration', () => {
    it('omits BrazeService when Braze is not configured and registers it when configured', () => {
      const controllerWithoutBraze = new MetaMaskController({
        initLangCode: 'en_US',
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        platform: { _showNotification: jest.fn() },
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
      });
      expect(
        controllerWithoutBraze.messengerClientsByName.BrazeService,
      ).toBeUndefined();

      jest.spyOn(brazeLib, 'isBrazeConfigured').mockReturnValueOnce(true);
      const controllerWithBraze = new MetaMaskController({
        initLangCode: 'en_US',
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        platform: { _showNotification: jest.fn() },
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
      });
      expect(
        controllerWithBraze.messengerClientsByName.BrazeService,
      ).toBeDefined();
    });
  });

  describe('NotificationServicesPushController wiring (composed background)', () => {
    let mockOpenWindow;
    let originalSelfClients;
    let originalSelfAddEventListener;
    let originalSelfRemoveEventListener;

    beforeEach(() => {
      mockOpenWindow = jest.fn().mockResolvedValue(undefined);
      // The real web push service attaches its `notificationclick` listener to
      // the service worker global (`self`) and the click handler reads
      // `sw.clients.openWindow` when a notification is clicked. The jest node
      // environment provides a bare `self` object that is not `globalThis`.
      // `app/scripts/controllers/push-notifications` captures that same object
      // at import time, so the properties are mutated in place.
      const selfRef = globalThis.self;
      originalSelfClients = selfRef.clients;
      originalSelfAddEventListener = selfRef.addEventListener;
      originalSelfRemoveEventListener = selfRef.removeEventListener;
      selfRef.clients = { openWindow: mockOpenWindow };
      jest.spyOn(selfRef, 'addEventListener').mockImplementation();
      jest.spyOn(selfRef, 'removeEventListener').mockImplementation();
    });

    afterEach(() => {
      const selfRef = globalThis.self;
      selfRef.clients = originalSelfClients;
      selfRef.addEventListener = originalSelfAddEventListener;
      selfRef.removeEventListener = originalSelfRemoveEventListener;
      // Controllers built by the other suites in this file must stay MV2-like.
      mockIsManifestV3.mockReturnValue(false);
    });

    it('subscribes to FCM push messages on enable and opens the notification route when a click event arrives', async () => {
      // The unit-test environment sets `IN_TEST` (test/helpers/setup-helper.js),
      // which forces the composed background's `isPushFeatureEnabled` off.
      // Clear it (and turn the MV3 flag on) before construction so the real
      // enable path runs; both are restored below and in afterEach.
      const originalInTest = process.env.IN_TEST;
      delete process.env.IN_TEST;
      mockIsManifestV3.mockReturnValue(true);

      const mv3Controller = new MetaMaskController({
        initLangCode: 'en_US',
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        platform: { _showNotification: jest.fn() },
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      try {
        const pushController =
          mv3Controller.messengerClientsByName
            .NotificationServicesPushController;

        const clickedPayloads = [];
        const receivedPayloads = [];
        mv3Controller.controllerMessenger.subscribe(
          'NotificationServicesPushController:pushNotificationClicked',
          (payload) => clickedPayloads.push(payload),
        );
        mv3Controller.controllerMessenger.subscribe(
          'NotificationServicesPushController:onNewNotifications',
          (payload) => receivedPayloads.push(payload),
        );

        // The composed background has no authenticated profile here: the
        // bearer token lookup fails, so the backend token registration is
        // skipped while the FCM message subscription is still established
        // (current behavior).
        await mv3Controller.controllerMessenger.call(
          'NotificationServicesPushController:enablePushNotifications',
          ['0xabc'],
        );

        expect(mockGetFirebaseApp).toHaveBeenCalled();
        expect(mockGetFirebaseMessaging).toHaveBeenCalledWith(mockFirebaseApp);
        expect(mockOnFirebaseBackgroundMessage).toHaveBeenCalledTimes(1);
        expect(pushController.state.fcmToken).toBe('');
        expect(pushController.state.isUpdatingFCMToken).toBe(false);

        // Simulate a push message arriving from FCM.
        const receivedHandler =
          mockOnFirebaseBackgroundMessage.mock.calls[0][1];
        await receivedHandler({
          data: {
            notification_id: 'received-id',
            notification_type: 'wallet_activity',
            notification_subtype: 'eth_received',
          },
        });
        expect(receivedPayloads).toHaveLength(1);
        expect(receivedPayloads[0]).toMatchObject({
          notification_id: 'received-id',
          notification_type: 'wallet_activity',
        });

        // Simulate the service worker `notificationclick` event with the
        // listener the enable path registered on the service worker global.
        const clickListener = globalThis.self.addEventListener.mock.calls.find(
          ([eventName]) => eventName === 'notificationclick',
        )?.[1];
        expect(clickListener).toBeDefined();

        const closeSpy = jest.fn();
        const waitUntilSpy = jest.fn();
        clickListener({
          notification: {
            close: closeSpy,
            data: {
              notification_id: 'click-id',
              notification_type: 'wallet_activity',
              notification_subtype: 'eth_received',
            },
          },
          waitUntil: waitUntilSpy,
        });

        expect(clickedPayloads).toHaveLength(1);
        expect(clickedPayloads[0]).toMatchObject({
          notification_id: 'click-id',
          notification_type: 'wallet_activity',
        });
        expect(closeSpy).toHaveBeenCalled();
        expect(mockOpenWindow).toHaveBeenCalledWith(
          'chrome-extension://fake-extension-id/home.html#notifications/click-id',
        );
        expect(waitUntilSpy).toHaveBeenCalled();
      } finally {
        if (originalInTest === undefined) {
          delete process.env.IN_TEST;
        } else {
          process.env.IN_TEST = originalInTest;
        }
      }
    });

    it('does not touch FCM when the push feature is disabled', async () => {
      // `test/helpers/setup-helper.js` sets `IN_TEST` for unit tests and the
      // `isManifestV3` mock defaults to false, mirroring the MV2 and test
      // builds where `isPushFeatureEnabled: isManifestV3 && !IN_TEST` is off.
      const disabledController = new MetaMaskController({
        initLangCode: 'en_US',
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        platform: { _showNotification: jest.fn() },
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      await disabledController.controllerMessenger.call(
        'NotificationServicesPushController:enablePushNotifications',
        ['0xabc'],
      );

      expect(mockGetFirebaseApp).not.toHaveBeenCalled();
      expect(mockGetFirebaseMessaging).not.toHaveBeenCalled();
      expect(mockOnFirebaseBackgroundMessage).not.toHaveBeenCalled();
      expect(mockGetFirebaseToken).not.toHaveBeenCalled();
      expect(
        disabledController.messengerClientsByName
          .NotificationServicesPushController.state,
      ).toMatchObject({ fcmToken: '', isUpdatingFCMToken: false });
      expect(globalThis.self.addEventListener).not.toHaveBeenCalledWith(
        'notificationclick',
        expect.any(Function),
      );
    });
  });

  describe('MetaMaskController Behaviour', () => {
    let metamaskController;

    beforeEach(() => {
      jest.spyOn(MetaMaskController.prototype, 'resetStates');
      jest
        .spyOn(environment, 'getIsPerpsIncludedInBuild')
        .mockReturnValue(true);

      jest.spyOn(Messenger.prototype, 'subscribe');

      metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: {
          ...cloneDeep(firstTimeState),
          PreferencesController: {
            useExternalServices: false,
          },
        },
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        browser: browserPolyfillMock,
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: true,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      // Mock RemoteFeatureFlagController to prevent network requests in tests
      jest
        .spyOn(
          metamaskController.remoteFeatureFlagController,
          'updateRemoteFeatureFlags',
        )
        .mockResolvedValue();

      // Mock MultichainAccountService to avoid creating wallets in tests (it's being mocked
      // on a per-test basis when needed)
      jest.spyOn(
        metamaskController.multichainAccountService,
        'createMultichainAccountWallet',
      );

      jest.spyOn(
        metamaskController.seedlessOnboardingController,
        'authenticate',
      );
    });

    describe('should reset states on first time profile load', () => {
      it('in mv2, it should reset state without attempting to call browser storage', () => {
        expect(metamaskController.resetStates).toHaveBeenCalledTimes(1);
        expect(browserPolyfillMock.storage.session.set).not.toHaveBeenCalled();
      });
    });

    describe('#handleWatchAssetRequest', () => {
      const watchAssetNetworkClientId = NETWORK_CONFIGURATION_ID_1;
      const watchAssetTokenAddress =
        '0x073Ec1fAd5cC742951e44Ae96680A7Ba13b8C668';

      describe('ERC-20 via AssetsController', () => {
        let addRequestSpy;

        beforeEach(() => {
          jest
            .spyOn(metamaskController.accountsController, 'getSelectedAccount')
            .mockReturnValue({
              id: 'test-internal-account-id',
              address: watchAssetTokenAddress,
            });

          jest
            .spyOn(metamaskController.assetsController, 'addCustomAsset')
            .mockResolvedValue(undefined);

          // Intercept only the watch-asset approval request; delegate every
          // other messenger call to the real implementation.
          const originalCall = metamaskController.controllerMessenger.call.bind(
            metamaskController.controllerMessenger,
          );
          addRequestSpy = jest.fn().mockResolvedValue(undefined);
          jest
            .spyOn(metamaskController.controllerMessenger, 'call')
            .mockImplementation((action, ...args) => {
              if (action === 'ApprovalController:addRequest') {
                return addRequestSpy(...args);
              }
              return originalCall(action, ...args);
            });
        });

        it('shows the watch asset confirmation before persisting on AssetsController', async () => {
          const asset = {
            address: watchAssetTokenAddress,
            symbol: 'TST',
            name: 'Test Token',
            decimals: '4',
            image: 'https://example.com/icon.svg',
          };

          await metamaskController.handleWatchAssetRequest({
            asset,
            type: ERC20,
            origin: 'https://example.com',
            networkClientId: watchAssetNetworkClientId,
          });

          const expectedAssetId = toAssetId(
            watchAssetTokenAddress,
            MAINNET_CHAIN_ID,
          );
          expect(expectedAssetId).toBeDefined();

          expect(addRequestSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              origin: 'https://example.com',
              type: ApprovalType.WatchAsset,
              requestData: expect.objectContaining({
                interactingAddress: watchAssetTokenAddress,
                asset: {
                  address: watchAssetTokenAddress,
                  decimals: '4',
                  symbol: 'TST',
                  image: 'https://example.com/icon.svg',
                  chainId: MAINNET_CHAIN_ID,
                },
              }),
            }),
            true,
          );

          expect(
            metamaskController.assetsController.addCustomAsset,
          ).toHaveBeenCalledWith('test-internal-account-id', expectedAssetId, {
            address: watchAssetTokenAddress,
            symbol: 'TST',
            name: 'Test Token',
            decimals: 4,
            chainId: MAINNET_CHAIN_ID,
            unlisted: false,
            iconUrl: 'https://example.com/icon.svg',
          });

          const approvalOrder = addRequestSpy.mock.invocationCallOrder[0];
          const addOrder =
            metamaskController.assetsController.addCustomAsset.mock
              .invocationCallOrder[0];
          expect(approvalOrder).toBeDefined();
          expect(addOrder).toBeDefined();
          expect(approvalOrder).toBeLessThan(addOrder);
        });

        it('does not persist on AssetsController when the confirmation is rejected', async () => {
          addRequestSpy.mockRejectedValue(
            new Error('User rejected the request'),
          );

          const asset = {
            address: watchAssetTokenAddress,
            symbol: 'TST',
            decimals: 4,
          };

          await expect(
            metamaskController.handleWatchAssetRequest({
              asset,
              type: ERC20,
              origin: 'https://example.com',
              networkClientId: watchAssetNetworkClientId,
            }),
          ).rejects.toThrow('User rejected the request');

          expect(
            metamaskController.assetsController.addCustomAsset,
          ).not.toHaveBeenCalled();
        });

        it('throws invalid params when networkClientId is missing', async () => {
          const asset = {
            address: watchAssetTokenAddress,
            symbol: 'TST',
            decimals: 4,
          };

          await expect(
            metamaskController.handleWatchAssetRequest({
              asset,
              type: ERC20,
              origin: 'https://example.com',
              networkClientId: '',
            }),
          ).rejects.toMatchObject({
            code: errorCodes.rpc.invalidParams,
            message:
              'wallet_watchAsset requires a network context (networkClientId).',
          });

          expect(addRequestSpy).not.toHaveBeenCalled();
          expect(
            metamaskController.assetsController.addCustomAsset,
          ).not.toHaveBeenCalled();
        });

        it('throws invalid params when decimals are invalid', async () => {
          const asset = {
            address: watchAssetTokenAddress,
            symbol: 'TST',
            decimals: 'not-a-number',
          };

          await expect(
            metamaskController.handleWatchAssetRequest({
              asset,
              type: ERC20,
              origin: 'https://example.com',
              networkClientId: watchAssetNetworkClientId,
            }),
          ).rejects.toMatchObject({
            code: errorCodes.rpc.invalidParams,
            message: 'Invalid ERC-20 decimals: not-a-number.',
          });

          expect(addRequestSpy).not.toHaveBeenCalled();
          expect(
            metamaskController.assetsController.addCustomAsset,
          ).not.toHaveBeenCalled();
        });

        it('throws internal error when network configuration has no chainId', async () => {
          jest
            .spyOn(
              metamaskController.networkController,
              'getNetworkConfigurationByNetworkClientId',
            )
            .mockReturnValue({});

          const asset = {
            address: watchAssetTokenAddress,
            symbol: 'TST',
            decimals: 4,
          };

          await expect(
            metamaskController.handleWatchAssetRequest({
              asset,
              type: ERC20,
              origin: 'https://example.com',
              networkClientId: watchAssetNetworkClientId,
            }),
          ).rejects.toMatchObject({
            code: errorCodes.rpc.internal,
            message: 'Active network configuration is missing chainId.',
          });

          expect(addRequestSpy).not.toHaveBeenCalled();
          expect(
            metamaskController.assetsController.addCustomAsset,
          ).not.toHaveBeenCalled();
        });
      });
    });

    describe('on new version install', () => {
      const mockOnInstalledEventDetails = {
        reason: 'update',
        previousVersion: '1.0.0',
      };
      browserPolyfillMock.runtime.onInstalled.addListener.mockImplementation(
        (handler) => {
          handler(mockOnInstalledEventDetails);
        },
      );

      const metamaskVersion = process.env.METAMASK_VERSION;
      afterEach(() => {
        // reset `METAMASK_VERSION` env var
        process.env.METAMASK_VERSION = metamaskVersion;
      });

      it('should details with LoggingController', async () => {
        const mockVersion = '1.3.7';
        process.env.METAMASK_VERSION = mockVersion;

        jest.spyOn(LoggingController.prototype, 'add');

        const localController = new MetaMaskController({
          initLangCode: 'en_US',
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          platform: {
            _showNotification: jest.fn(),
          },
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        expect(localController.loggingController.add).toHaveBeenCalledTimes(1);
        expect(localController.loggingController.add).toHaveBeenCalledWith({
          type: LogType.GenericLog,
          data: {
            event: LOG_EVENT.VERSION_UPDATE,
            previousVersion: mockOnInstalledEventDetails.previousVersion,
            version: mockVersion,
          },
        });
      });

      it('should openExtensionInBrowser if version is 8.1.0', () => {
        const mockVersion = '8.1.0';
        process.env.METAMASK_VERSION = mockVersion;

        const openExtensionInBrowserMock = jest.fn();

        // eslint-disable-next-line no-new
        new MetaMaskController({
          initLangCode: 'en_US',
          platform: {
            openExtensionInBrowser: openExtensionInBrowserMock,
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        expect(openExtensionInBrowserMock).toHaveBeenCalledTimes(1);
      });
    });

    describe('getTransactionMetricsRequest', () => {
      it('getSmartTransactionsPreferenceEnabled returns selector result from metamask state', () => {
        metamaskController.preferencesController.update((state) => {
          state.preferences.smartTransactionsOptInStatus = false;
        });
        const { getSmartTransactionsPreferenceEnabled } =
          metamaskController.getTransactionMetricsRequest();
        expect(getSmartTransactionsPreferenceEnabled()).toBe(false);
      });

      it('getSmartTransactionsEnabled returns selector result for a given chainId', () => {
        const { getSmartTransactionsEnabled } =
          metamaskController.getTransactionMetricsRequest();
        expect(getSmartTransactionsEnabled(MAINNET_CHAIN_ID)).toBe(false);
      });
    });

    it('disconnects active Perps when Basic Functionality is disabled', async () => {
      jest
        .spyOn(environment, 'getIsPerpsIncludedInBuild')
        .mockReturnValue(true);
      mockMessengerControllerAction(
        { messenger: metamaskController.controllerMessenger },
        'PerpsController:getWebSocketConnectionState',
        () => 'connected',
      );
      const disconnect = jest.spyOn(
        metamaskController.messengerClientApi,
        'perpsDisconnect',
      );
      const publishPreferences = (useExternalServices) =>
        metamaskController.controllerMessenger.publish(
          'PreferencesController:stateChange',
          {
            ...metamaskController.preferencesController.state,
            useExternalServices,
          },
          getMockPatches(),
        );
      publishPreferences(true);
      expect(disconnect).not.toHaveBeenCalled();

      publishPreferences(false);
      await waitForAllPromises();

      expect(disconnect).toHaveBeenCalledTimes(1);
    });

    describe('_onLock', () => {
      it('disconnects an active perps websocket', async () => {
        jest
          .spyOn(environment, 'getIsPerpsIncludedInBuild')
          .mockReturnValue(true);
        const perpsDisconnect = jest.fn().mockResolvedValue(undefined);

        metamaskController.messengerClientsByName.PerpsController = {
          stopMarketDataPreload: jest.fn(),
        };
        jest
          .spyOn(metamaskController.messengerClientApi, 'perpsDisconnect')
          .mockImplementation(perpsDisconnect);
        mockMessengerControllerAction(
          { messenger: metamaskController.controllerMessenger },
          'PerpsController:getWebSocketConnectionState',
          () => 'connected',
        );

        metamaskController._onLock();
        await waitForAllPromises();

        expect(perpsDisconnect).toHaveBeenCalledTimes(1);
      });

      it('does not disconnect perps when no perps controller is available', async () => {
        jest
          .spyOn(environment, 'getIsPerpsIncludedInBuild')
          .mockReturnValue(true);
        const perpsDisconnect = jest.fn().mockResolvedValue(undefined);

        delete metamaskController.messengerClientsByName.PerpsController;
        jest
          .spyOn(metamaskController.messengerClientApi, 'perpsDisconnect')
          .mockImplementation(perpsDisconnect);
        mockMessengerControllerAction(
          { messenger: metamaskController.controllerMessenger },
          'PerpsController:getWebSocketConnectionState',
          () => 'connected',
        );

        metamaskController._onLock();
        await waitForAllPromises();

        expect(perpsDisconnect).not.toHaveBeenCalled();
      });

      it('does not disconnect perps when connection is already disconnected', async () => {
        jest
          .spyOn(environment, 'getIsPerpsIncludedInBuild')
          .mockReturnValue(true);
        const perpsDisconnect = jest.fn().mockResolvedValue(undefined);

        metamaskController.messengerClientsByName.PerpsController = {
          stopMarketDataPreload: jest.fn(),
        };
        jest
          .spyOn(metamaskController.messengerClientApi, 'perpsDisconnect')
          .mockImplementation(perpsDisconnect);
        mockMessengerControllerAction(
          { messenger: metamaskController.controllerMessenger },
          'PerpsController:getWebSocketConnectionState',
          () => 'disconnected',
        );

        metamaskController._onLock();
        await waitForAllPromises();

        expect(perpsDisconnect).not.toHaveBeenCalled();
      });
    });

    describe('#createNewVaultAndKeychain', () => {
      it('can only create new vault on keyringController once', async () => {
        const password = 'a-fake-password';

        const vault1 =
          await metamaskController.legacyBackgroundApiService.createNewVaultAndKeychain(
            password,
          );
        const vault2 =
          await metamaskController.legacyBackgroundApiService.createNewVaultAndKeychain(
            password,
          );

        expect(vault1).toStrictEqual(vault2);
      });
    });

    describe('#createSeedPhraseBackup', () => {
      it('should create a seed phrase backup', async () => {
        const password = 'a-fake-password';
        const mockSeedPhrase =
          'mock seed phrase one two three four five six seven eight nine ten';
        const mockEncodedSeedPhrase = Array.from(
          Buffer.from(mockSeedPhrase, 'utf8').values(),
        );

        const createToprfKeyAndBackupSeedPhraseSpy =
          mockMessengerControllerAction(
            metamaskController.seedlessOnboardingController,
            'SeedlessOnboardingController:createToprfKeyAndBackupSeedPhrase',
          ).mockResolvedValueOnce();

        const storeKeyringEncryptionKeyMock = mockMessengerControllerAction(
          metamaskController.seedlessOnboardingController,
          'SeedlessOnboardingController:storeKeyringEncryptionKey',
        );

        const primaryKeyring =
          await metamaskController.legacyBackgroundApiService.createNewVaultAndKeychain(
            password,
          );

        await metamaskController.messengerClientsByName.SeedlessOnboardingService.createSeedPhraseBackup(
          password,
          mockEncodedSeedPhrase,
          primaryKeyring.metadata.id,
        );

        expect(createToprfKeyAndBackupSeedPhraseSpy).toHaveBeenCalled();
        expect(storeKeyringEncryptionKeyMock).toHaveBeenCalled();
      });
    });

    describe('#createNewVaultAndRestore', () => {
      it('should be able to call newVaultAndRestore despite a mistake.', async () => {
        const password = 'what-what-what';
        jest.spyOn(metamaskController, 'getBalance').mockResolvedValue('0x0');

        await metamaskController.legacyBackgroundApiService
          .createNewVaultAndRestore(password, TEST_SEED.slice(0, -1))
          .catch(() => null);
        await metamaskController.legacyBackgroundApiService.createNewVaultAndRestore(
          password,
          TEST_SEED,
        );

        const accounts = metamaskController.accountsController.listAccounts();
        expect(accounts).toHaveLength(1);
        expect(accounts[0].address).toBe(TEST_ADDRESS);
      });

      it('should clear previous identities after vault restoration', async () => {
        jest.spyOn(metamaskController, 'getBalance').mockResolvedValue('0x0');

        await metamaskController.legacyBackgroundApiService.createNewVaultAndRestore(
          'foobar1337',
          TEST_SEED,
        );

        const firstVaultAccounts = cloneDeep(
          metamaskController.accountsController.listAccounts(),
        );
        expect(firstVaultAccounts).toHaveLength(1);
        expect(firstVaultAccounts[0].address).toBe(TEST_ADDRESS);

        const selectedAccount =
          metamaskController.accountsController.getSelectedAccount();
        metamaskController.accountsController.setAccountName(
          selectedAccount.id,
          'Account Foo',
        );

        const labelledFirstVaultAccounts = cloneDeep(
          metamaskController.accountsController.listAccounts(),
        );

        expect(labelledFirstVaultAccounts[0].address).toBe(TEST_ADDRESS);
        expect(labelledFirstVaultAccounts[0].metadata.name).toBe('Account Foo');

        await metamaskController.legacyBackgroundApiService.createNewVaultAndRestore(
          'foobar1337',
          TEST_SEED_ALT,
        );

        const secondVaultAccounts = cloneDeep(
          metamaskController.accountsController.listAccounts(),
        );

        expect(secondVaultAccounts).toHaveLength(1);
        expect(
          metamaskController.accountsController.getSelectedAccount().address,
        ).toBe(TEST_ADDRESS_ALT);
        expect(secondVaultAccounts[0].address).toBe(TEST_ADDRESS_ALT);
        expect(secondVaultAccounts[0].metadata.name).toBe('');
      });

      it('should restore any consecutive accounts with balances without extra zero balance accounts', async () => {
        // Give account 1 a balance
        jest
          .spyOn(metamaskController, 'getBalance')
          .mockImplementation((address) => {
            switch (address) {
              case TEST_ADDRESS:
                return Promise.resolve('0x14ced5122ce0a000');
              case TEST_ADDRESS_2:
              case TEST_ADDRESS_3:
                return Promise.resolve('0x0');
              default:
                return Promise.reject(
                  new Error('unexpected argument to mocked getBalance'),
                );
            }
          });

        jest
          .spyOn(metamaskController.onboardingController, 'state', 'get')
          .mockReturnValue({ completedOnboarding: true });

        // TokensController was removed; token membership is derived from AssetsController.
        jest
          .spyOn(metamaskController.assetsController, 'state', 'get')
          .mockReturnValue({
            assetsInfo: {},
            assetsBalance: {},
            customAssets: {},
            assetPreferences: {},
          });

        await metamaskController.legacyBackgroundApiService.createNewVaultAndRestore(
          'foobar1337',
          TEST_SEED,
        );

        // Expect first account to be selected
        const accounts = cloneDeep(
          metamaskController.accountsController.listAccounts(),
        );

        const selectedAccount =
          metamaskController.accountsController.getSelectedAccount();

        expect(selectedAccount.address).toBe(TEST_ADDRESS);

        expect(accounts).toHaveLength(1);
        expect(accounts[0].address).toBe(TEST_ADDRESS);
        expect(accounts[0].metadata.name).toBe('');
      });

      it('calls discoverAndCreateAccounts when onboarding is complete', async () => {
        jest
          .spyOn(metamaskController.onboardingController, 'state', 'get')
          .mockReturnValue({ completedOnboarding: true });

        jest
          .spyOn(metamaskController.preferencesController, 'state', 'get')
          .mockReturnValue({
            useExternalServices: true,
          });

        // IA-assisted solution: Stub required since @metamask/account-tree-controller@7.5.4 (core#9343):
        // the sync body is no longer wrapped in traceFn (which this suite's trace
        // mock swallowed), so it now runs for real and hangs in tests.
        jest
          .spyOn(
            metamaskController.accountTreeController,
            'syncWithUserStorageAtLeastOnce',
          )
          .mockResolvedValue();

        mockMessengerControllerAction(
          metamaskController.accountTreeController,
          'AccountTreeController:syncWithUserStorageAtLeastOnce',
        ).mockResolvedValue(undefined);

        jest
          .spyOn(
            metamaskController.legacyBackgroundApiService,
            'discoverAndCreateAccounts',
          )
          .mockResolvedValue({});

        await metamaskController.legacyBackgroundApiService.createNewVaultAndRestore(
          'foo',
          TEST_SEED,
        );

        expect(
          metamaskController.legacyBackgroundApiService
            .discoverAndCreateAccounts,
        ).toHaveBeenCalled();
      });
    });

    describe('#getBalance', () => {
      it('should return the balance from AssetsController-derived AccountTracker state', async () => {
        const balance = '0x14ced5122ce0a000';
        const accountId = 'test-account-id';
        const nativeAssetId = 'eip155:1/slip44:60';

        jest.spyOn(metamaskController, '_getMetaMaskState').mockReturnValue({
          metamask: {
            assetsInfo: {
              [nativeAssetId]: { type: 'native', decimals: 18 },
            },
            assetsBalance: {
              [accountId]: {
                [nativeAssetId]: { amount: '1.49937' },
              },
            },
            internalAccounts: {
              accounts: {
                [accountId]: { address: TEST_ADDRESS, type: 'eip155:eoa' },
              },
            },
          },
        });

        const gotten = await metamaskController.getBalance(TEST_ADDRESS);

        expect(balance).toStrictEqual(gotten);
      });

      it('should ask the network for a balance when not known in derived AccountTracker state', async () => {
        const balance = '0x14ced5122ce0a000';
        const { provider } = createTestProviderTools({
          scaffold: {
            eth_getBalance: balance,
          },
        });

        jest.spyOn(metamaskController, '_getMetaMaskState').mockReturnValue({
          metamask: {
            accountsByChainId: {},
          },
        });

        const gotten = await metamaskController.getBalance(
          TEST_ADDRESS,
          provider,
        );

        expect(balance).toStrictEqual(gotten);
      });
    });

    describe('#getPermittedAccounts', () => {
      it('gets the CAIP-25 caveat value for the origin', async () => {
        const internalAccounts = [
          {
            address: '0xdead',
            id: 'cf8dace4-9439-4bd4-b3a8-88c821c8fcb3',
            metadata: {
              name: 'Test Account',
              lastSelected: 1,
              keyring: {
                type: 'HD Key Tree',
              },
            },
            options: {},
            methods: ETH_EOA_METHODS,
            type: EthAccountType.Eoa,
          },
          {
            address: '0xbeef',
            id: 'ff8fda69-d416-4d25-80a2-efb77bc7d4ad',
            metadata: {
              name: 'Test Account',
              lastSelected: 3,
              keyring: {
                type: 'HD Key Tree',
              },
            },
            options: {},
            methods: ETH_EOA_METHODS,
            type: EthAccountType.Eoa,
          },
        ];
        jest
          .spyOn(metamaskController.accountsController, 'listAccounts')
          .mockReturnValueOnce(internalAccounts);

        jest
          .spyOn(metamaskController.permissionController, 'getCaveat')
          .mockReturnValue({
            value: {
              requiredScopes: {},
              optionalScopes: {
                'eip155:1': {
                  accounts: ['eip155:1:0xdead', 'eip155:1:0xbeef'],
                },
              },
            },
          });

        jest.mocked(getEthAccounts).mockReturnValue(['0xdead', '0xbeef']);

        metamaskController.getPermittedAccounts('test.com');

        expect(
          metamaskController.permissionController.getCaveat,
        ).toHaveBeenCalledWith(
          'test.com',
          Caip25EndowmentPermissionName,
          Caip25CaveatType,
        );
      });

      it('returns empty array if there is no CAIP-25 permission for the origin', async () => {
        jest
          .spyOn(metamaskController.permissionController, 'getCaveat')
          .mockReturnValue(undefined);

        expect(
          metamaskController.getPermittedAccounts('test.com'),
        ).toStrictEqual([]);
      });

      describe('the wallet is locked', () => {
        beforeEach(() => {
          jest.spyOn(metamaskController, 'isUnlocked').mockReturnValue(false);
        });

        it('returns accounts if there is a CAIP-25 permission for the origin', async () => {
          jest
            .spyOn(metamaskController.permissionController, 'getCaveat')
            .mockReturnValue({
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'eip155:1': {
                    accounts: ['eip155:1:0xdead', 'eip155:1:0xbeef'],
                  },
                },
              },
            });
          jest.mocked(getEthAccounts).mockReturnValue(['0xdead', '0xbeef']);
          jest
            .spyOn(metamaskController, 'sortAddressesByLastSelected')
            .mockReturnValue(['not_empty']);

          expect(
            metamaskController.getPermittedAccounts('test.com'),
          ).toStrictEqual(['not_empty']);
        });
      });

      describe('the wallet is unlocked', () => {
        beforeEach(() => {
          jest.spyOn(metamaskController, 'isUnlocked').mockReturnValue(true);
        });

        it('sorts the eth accounts from the CAIP-25 permission', async () => {
          jest
            .spyOn(metamaskController.permissionController, 'getCaveat')
            .mockReturnValue({
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'eip155:1': {
                    accounts: ['eip155:1:0xdead', 'eip155:1:0xbeef'],
                  },
                },
              },
            });
          jest.mocked(getEthAccounts).mockReturnValue(['0xdead', '0xbeef']);
          jest
            .spyOn(metamaskController, 'sortAddressesByLastSelected')
            .mockReturnValue([]);

          metamaskController.getPermittedAccounts('test.com');
          expect(
            metamaskController.sortAddressesByLastSelected,
          ).toHaveBeenCalledWith(['0xdead', '0xbeef']);
        });

        it('returns the sorted eth accounts from the CAIP-25 permission', async () => {
          jest
            .spyOn(metamaskController.permissionController, 'getCaveat')
            .mockReturnValue({
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'eip155:1': {
                    accounts: ['eip155:1:0xdead', 'eip155:1:0xbeef'],
                  },
                },
              },
            });
          jest.mocked(getEthAccounts).mockReturnValue(['0xdead', '0xbeef']);
          jest
            .spyOn(metamaskController, 'sortAddressesByLastSelected')
            .mockReturnValue(['0xbeef', '0xdead']);

          expect(
            metamaskController.getPermittedAccounts('test.com'),
          ).toStrictEqual(['0xbeef', '0xdead']);
        });
      });
    });

    describe('#requestPermissionApproval', () => {
      it('requests permissions for the origin from the ApprovalController', async () => {
        jest
          .spyOn(
            metamaskController.approvalController,
            'addAndShowApprovalRequest',
          )
          .mockResolvedValue();

        await metamaskController.requestPermissionApproval('test.com', {
          eth_accounts: {},
        });

        expect(
          metamaskController.approvalController.addAndShowApprovalRequest,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            id: expect.stringMatching(/.{21}/u),
            origin: 'test.com',
            requestData: {
              metadata: {
                id: expect.stringMatching(/.{21}/u),
                origin: 'test.com',
              },
              permissions: {
                eth_accounts: {},
              },
            },
            type: 'wallet_requestPermissions',
          }),
        );

        const [params] =
          metamaskController.approvalController.addAndShowApprovalRequest.mock
            .calls[0];
        expect(params.id).toStrictEqual(params.requestData.metadata.id);
      });

      it('returns the result from the ApprovalController', async () => {
        jest
          .spyOn(
            metamaskController.approvalController,
            'addAndShowApprovalRequest',
          )
          .mockResolvedValue('approvalResult');

        const result = await metamaskController.requestPermissionApproval(
          'test.com',
          {
            eth_accounts: {},
          },
        );

        expect(result).toStrictEqual('approvalResult');
      });
    });

    describe('wallet_requestExecutionPermissions (processRequestExecutionPermissions)', () => {
      beforeEach(() => {
        jest
          .mocked(gatorPermissionFeatureFlags.getEnabledAdvancedPermissions)
          .mockReturnValue(['token-approval-revocation']);
        jest.mocked(forwardRequestToSnap).mockResolvedValue({});
      });

      /**
       * Run wallet_requestExecutionPermissions through the controller's
       * metamask middleware and return the JSON-RPC response.
       * @param params - The parameters for the wallet_requestExecutionPermissions request.
       * @returns The JSON-RPC response.
       */
      async function requestExecutionPermissions(params) {
        const engine = new JsonRpcEngine();
        engine.push(metamaskController.metamaskMiddleware);
        const request = {
          jsonrpc: '2.0',
          id: 1,
          method: 'wallet_requestExecutionPermissions',
          params,
        };
        return await engine.handle(request);
      }

      const createWalletRequestExecutionPermissionsParamsForChains = (
        chainIds,
      ) => {
        return chainIds.map((chainId) => ({
          chainId,
          to: '0x0000000000000000000000000000000000000000',
          permission: {
            type: 'token-approval-revocation',
            data: {
              erc20Approve: true,
              erc721Approve: true,
              erc721SetApprovalForAll: true,
              permit2Approve: true,
              permit2Lockdown: true,
              permit2InvalidateNonces: true,
            },
            isAdjustmentAllowed: true,
          },
        }));
      };

      it('rejects when a requested chain is not in EIP-7702 supportedChains', async () => {
        jest
          .spyOn(metamaskController.remoteFeatureFlagController, 'state', 'get')
          .mockReturnValue({
            remoteFeatureFlags: {
              confirmations_eip_7702: {
                supportedChains: ['0x1', '0x5'],
              },
            },
            cacheTimestamp: 0,
          });

        const params = createWalletRequestExecutionPermissionsParamsForChains([
          '0x99',
        ]);
        const response = await requestExecutionPermissions(params);

        expect(response.error).toBeDefined();
        expect(response.error.code).toStrictEqual(
          errorCodes.rpc.methodNotSupported,
        );
        expect(response.error.message).toMatch(
          /wallet_requestExecutionPermissions is not supported on chains '0x99'/u,
        );
      });

      it('rejects when any of multiple requested chains are unsupported', async () => {
        jest
          .spyOn(metamaskController.remoteFeatureFlagController, 'state', 'get')
          .mockReturnValue({
            remoteFeatureFlags: {
              confirmations_eip_7702: {
                supportedChains: ['0x1'],
              },
            },
            cacheTimestamp: 0,
          });

        const params = createWalletRequestExecutionPermissionsParamsForChains([
          '0x1',
          '0x5',
        ]);
        const response = await requestExecutionPermissions(params);

        expect(response.error).toBeDefined();
        expect(response.error.code).toStrictEqual(
          errorCodes.rpc.methodNotSupported,
        );
        expect(response.error.message).toMatch(
          /wallet_requestExecutionPermissions is not supported on chains .*0x5/u,
        );
      });

      it('does not reject when all requested chains are supported', async () => {
        jest
          .spyOn(metamaskController.remoteFeatureFlagController, 'state', 'get')
          .mockReturnValue({
            remoteFeatureFlags: {
              confirmations_eip_7702: {
                supportedChains: ['0x1', '0x5', '0x539'],
              },
            },
            cacheTimestamp: 0,
          });

        const params = createWalletRequestExecutionPermissionsParamsForChains([
          '0x1',
          '0x539',
        ]);
        const response = await requestExecutionPermissions(params);

        expect(response.error).toBeUndefined();
      });

      it('does not reject when chainId matches supported chain (case-insensitive)', async () => {
        jest
          .spyOn(metamaskController.remoteFeatureFlagController, 'state', 'get')
          .mockReturnValue({
            remoteFeatureFlags: {
              confirmations_eip_7702: {
                supportedChains: ['0xaa'],
              },
            },
            cacheTimestamp: 0,
          });

        const params = createWalletRequestExecutionPermissionsParamsForChains([
          '0xAA',
        ]);
        const response = await requestExecutionPermissions(params);

        expect(response.error).toBeUndefined();
      });
    });

    describe('wallet_getSupportedExecutionPermissions (processGetSupportedExecutionPermissions)', () => {
      beforeEach(() => {
        jest
          .spyOn(metamaskController.remoteFeatureFlagController, 'state', 'get')
          .mockReturnValue({
            remoteFeatureFlags: {
              confirmations_eip_7702: {
                supportedChains: ['0x1', '0x5'],
              },
            },
            cacheTimestamp: 0,
          });
        jest
          .mocked(gatorPermissionFeatureFlags.getEnabledAdvancedPermissions)
          .mockReturnValue(['token-approval-revocation']);
      });

      /**
       * Run wallet_getSupportedExecutionPermissions through the controller's
       * metamask middleware and return the JSON-RPC response.
       * @returns The JSON-RPC response.
       */
      async function getSupportedExecutionPermissions() {
        const engine = new JsonRpcEngine();
        engine.push(metamaskController.metamaskMiddleware);
        const request = {
          jsonrpc: '2.0',
          id: 1,
          method: 'wallet_getSupportedExecutionPermissions',
          params: [],
        };
        return await engine.handle(request);
      }

      it('returns an empty object when the permissions kernel returns null', async () => {
        jest.mocked(forwardRequestToSnap).mockResolvedValue(null);

        const response = await getSupportedExecutionPermissions();

        expect(response.error).toBeUndefined();
        expect(response.result).toStrictEqual({});
      });

      it('returns an empty object when the permissions kernel returns undefined', async () => {
        jest.mocked(forwardRequestToSnap).mockResolvedValue(undefined);

        const response = await getSupportedExecutionPermissions();

        expect(response.error).toBeUndefined();
        expect(response.result).toStrictEqual({});
      });

      it('omits permission types that are not enabled in the environment', async () => {
        jest.mocked(forwardRequestToSnap).mockResolvedValue({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
          },
          'some-other-permission': {
            ruleTypes: ['b'],
          },
        });

        const response = await getSupportedExecutionPermissions();

        expect(response.result).toStrictEqual({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: ['0x1', '0x5'],
          },
        });
      });

      it('fills chainIds from EIP-7702 supported chains when the kernel omits chainIds', async () => {
        jest.mocked(forwardRequestToSnap).mockResolvedValue({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
          },
        });

        const response = await getSupportedExecutionPermissions();

        expect(response.result).toStrictEqual({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: ['0x1', '0x5'],
          },
        });
      });

      it('lowercases and filters kernel chainIds to EIP-7702 supported chains', async () => {
        jest.mocked(forwardRequestToSnap).mockResolvedValue({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: ['0x1', '0X5', '0x99', '0xAA'],
          },
        });

        const response = await getSupportedExecutionPermissions();

        expect(response.result).toStrictEqual({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: ['0x1', '0x5'],
          },
        });
      });

      it('keeps chainIds empty when the kernel sends an empty chainIds array', async () => {
        jest.mocked(forwardRequestToSnap).mockResolvedValue({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: [],
          },
        });

        const response = await getSupportedExecutionPermissions();

        expect(response.result).toStrictEqual({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: [],
          },
        });
      });

      it('uses EIP-7702 supported chains when kernel chainIds is null', async () => {
        jest.mocked(forwardRequestToSnap).mockResolvedValue({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: null,
          },
        });

        const response = await getSupportedExecutionPermissions();

        expect(response.result).toStrictEqual({
          'token-approval-revocation': {
            ruleTypes: ['expiry'],
            chainIds: ['0x1', '0x5'],
          },
        });
      });
    });

    describe('requestApprovalPermittedChainsPermission', () => {
      it('requests approval', async () => {
        jest
          .spyOn(
            metamaskController.permissionController,
            'requestPermissionsIncremental',
          )
          .mockResolvedValue();

        await metamaskController.requestApprovalPermittedChainsPermission(
          'test.com',
          '0x1',
        );

        expect(
          metamaskController.permissionController.requestPermissionsIncremental,
        ).toHaveBeenCalledWith(
          { origin: 'test.com' },
          {
            [Caip25EndowmentPermissionName]: {
              caveats: [
                {
                  type: Caip25CaveatType,
                  value: {
                    requiredScopes: {},
                    optionalScopes: {
                      'eip155:1': {
                        accounts: [],
                      },
                    },
                    sessionProperties: {},
                    isMultichainOrigin: false,
                  },
                },
              ],
            },
          },
        );
      });

      it('throws if the approval is rejected', async () => {
        jest
          .spyOn(
            metamaskController.permissionController,
            'requestPermissionsIncremental',
          )
          .mockRejectedValue(new Error('approval rejected'));

        await expect(() =>
          metamaskController.requestApprovalPermittedChainsPermission(
            'test.com',
            '0x1',
          ),
        ).rejects.toThrow(new Error('approval rejected'));
      });
    });

    describe('#sortAddressesByLastSelected', () => {
      const setupMocks = ({ addressToAccount, accountIdToGroupId, groups }) => {
        jest
          .spyOn(metamaskController.accountsController, 'getAccountByAddress')
          .mockImplementation((address) => addressToAccount[address]);

        jest
          .spyOn(metamaskController.accountTreeController, 'getAccountContext')
          .mockImplementation((accountId) => {
            const groupId = accountIdToGroupId[accountId];
            return groupId === undefined ? undefined : { groupId };
          });

        jest
          .spyOn(
            metamaskController.accountTreeController,
            'getAccountGroupObject',
          )
          .mockImplementation((groupId) => groups[groupId]);
      };

      it('returns the addresses in lastSelected order using the associated AccountGroup', () => {
        setupMocks({
          addressToAccount: {
            addr1: { id: 'id-1', address: 'addr1' },
            addr2: { id: 'id-2', address: 'addr2' },
            addr3: { id: 'id-3', address: 'addr3' },
            addr4: { id: 'id-4', address: 'addr4' },
          },
          accountIdToGroupId: {
            'id-1': 'group-1',
            'id-2': 'group-2',
            'id-3': 'group-3',
            'id-4': 'group-4',
          },
          groups: {
            'group-1': { metadata: { lastSelected: 1 } },
            'group-2': { metadata: { lastSelected: undefined } },
            'group-3': { metadata: { lastSelected: 3 } },
            'group-4': { metadata: { lastSelected: 3 } },
          },
        });

        expect(
          metamaskController.sortAddressesByLastSelected([
            'addr1',
            'addr2',
            'addr3',
            'addr4',
          ]),
        ).toStrictEqual(['addr3', 'addr4', 'addr1', 'addr2']);
      });

      it('handles missing account by treating lastSelected as 0', () => {
        setupMocks({
          addressToAccount: {
            addr1: { id: 'id-1', address: 'addr1' },
            addr2: undefined,
          },
          accountIdToGroupId: {
            'id-1': 'group-1',
          },
          groups: {
            'group-1': { metadata: { lastSelected: 5 } },
          },
        });

        expect(
          metamaskController.sortAddressesByLastSelected(['addr1', 'addr2']),
        ).toStrictEqual(['addr1', 'addr2']);
      });

      it('handles missing context by treating lastSelected as 0', () => {
        setupMocks({
          addressToAccount: {
            addr1: { id: 'id-1', address: 'addr1' },
            addr2: { id: 'id-2', address: 'addr2' },
          },
          accountIdToGroupId: {
            'id-1': 'group-1',
            'id-2': undefined,
          },
          groups: {
            'group-1': { metadata: { lastSelected: 10 } },
          },
        });

        expect(
          metamaskController.sortAddressesByLastSelected(['addr1', 'addr2']),
        ).toStrictEqual(['addr1', 'addr2']);
      });

      it('handles missing group by treating lastSelected as 0', () => {
        setupMocks({
          addressToAccount: {
            addr1: { id: 'id-1', address: 'addr1' },
            addr2: { id: 'id-2', address: 'addr2' },
          },
          accountIdToGroupId: {
            'id-1': 'group-1',
            'id-2': 'group-unknown',
          },
          groups: {
            'group-1': { metadata: { lastSelected: 7 } },
          },
        });

        expect(
          metamaskController.sortAddressesByLastSelected(['addr1', 'addr2']),
        ).toStrictEqual(['addr1', 'addr2']);
      });

      it('caches the lastSelected lookup for repeated addresses', () => {
        const getAccountByAddressSpy = jest
          .spyOn(metamaskController.accountsController, 'getAccountByAddress')
          .mockImplementation((address) => ({ id: `id-${address}`, address }));
        jest
          .spyOn(metamaskController.accountTreeController, 'getAccountContext')
          .mockImplementation((accountId) => ({
            groupId: `group-${accountId}`,
          }));
        jest
          .spyOn(
            metamaskController.accountTreeController,
            'getAccountGroupObject',
          )
          .mockImplementation((groupId) => ({
            metadata: { lastSelected: groupId === 'group-id-addr1' ? 2 : 1 },
          }));

        metamaskController.sortAddressesByLastSelected([
          'addr1',
          'addr2',
          'addr1',
          'addr2',
        ]);

        // Each unique address should only be looked up once thanks to the cache.
        expect(getAccountByAddressSpy).toHaveBeenCalledTimes(2);
      });
    });

    describe('#sortAccountIdsByLastSelected', () => {
      const setupParseMock = (mapping) => {
        jest.mocked(parseCaipAccountId).mockImplementation((id) => mapping[id]);
      };

      it('returns the input as-is when there is one account or less', () => {
        expect(
          metamaskController.sortAccountIdsByLastSelected(['eip155:1:0xaaa']),
        ).toStrictEqual(['eip155:1:0xaaa']);

        expect(
          metamaskController.sortAccountIdsByLastSelected([]),
        ).toStrictEqual([]);
      });

      it('sorts CAIP account IDs by their address lastSelected value', () => {
        setupParseMock({
          'eip155:1:0xaaa': { address: '0xaaa' },
          'eip155:1:0xccc': { address: '0xccc' },
          'eip155:1:0xbbb': { address: '0xbbb' },
        });
        jest
          .spyOn(metamaskController, 'sortAddressesByLastSelected')
          .mockReturnValue(['0xccc', '0xbbb', '0xaaa']);

        const result = metamaskController.sortAccountIdsByLastSelected([
          'eip155:1:0xaaa',
          'eip155:1:0xccc',
          'eip155:1:0xbbb',
        ]);

        expect(
          metamaskController.sortAddressesByLastSelected,
        ).toHaveBeenCalledWith(['0xaaa', '0xccc', '0xbbb']);

        expect(result).toStrictEqual([
          'eip155:1:0xccc',
          'eip155:1:0xbbb',
          'eip155:1:0xaaa',
        ]);
      });

      it('deduplicates addresses across different chains before sorting', () => {
        setupParseMock({
          'eip155:1:0xaaa': { address: '0xaaa' },
          'eip155:137:0xaaa': { address: '0xaaa' },
          'eip155:1:0xbbb': { address: '0xbbb' },
        });
        const sortSpy = jest
          .spyOn(metamaskController, 'sortAddressesByLastSelected')
          .mockImplementation((addresses) => addresses);

        metamaskController.sortAccountIdsByLastSelected([
          'eip155:1:0xaaa',
          'eip155:137:0xaaa',
          'eip155:1:0xbbb',
        ]);

        expect(sortSpy).toHaveBeenCalledWith(['0xaaa', '0xbbb']);
      });

      it('preserves relative order of account IDs sharing the same address', () => {
        setupParseMock({
          'eip155:1:0xaaa': { address: '0xaaa' },
          'eip155:137:0xaaa': { address: '0xaaa' },
          'eip155:1:0xbbb': { address: '0xbbb' },
          'eip155:137:0xbbb': { address: '0xbbb' },
        });
        jest
          .spyOn(metamaskController, 'sortAddressesByLastSelected')
          .mockReturnValue(['0xbbb', '0xaaa']);

        const result = metamaskController.sortAccountIdsByLastSelected([
          'eip155:1:0xaaa',
          'eip155:137:0xaaa',
          'eip155:1:0xbbb',
          'eip155:137:0xbbb',
        ]);

        expect(result).toStrictEqual([
          'eip155:1:0xbbb',
          'eip155:137:0xbbb',
          'eip155:1:0xaaa',
          'eip155:137:0xaaa',
        ]);
      });

      it('does not mutate the original array', () => {
        setupParseMock({
          'eip155:1:0xaaa': { address: '0xaaa' },
          'eip155:1:0xbbb': { address: '0xbbb' },
        });
        jest
          .spyOn(metamaskController, 'sortAddressesByLastSelected')
          .mockReturnValue(['0xbbb', '0xaaa']);

        const original = ['eip155:1:0xaaa', 'eip155:1:0xbbb'];
        metamaskController.sortAccountIdsByLastSelected(original);

        expect(original).toStrictEqual(['eip155:1:0xaaa', 'eip155:1:0xbbb']);
      });
    });

    describe('NetworkConfiguration is removed', () => {
      it('should remove the permitted chain from all existing permissions', () => {
        jest
          .spyOn(metamaskController, 'removeAllScopePermissions')
          .mockReturnValue();

        metamaskController.controllerMessenger.publish(
          'NetworkController:networkRemoved',
          {
            chainId: '0xa',
          },
        );

        expect(
          metamaskController.removeAllScopePermissions,
        ).toHaveBeenCalledWith('eip155:10');
      });
    });

    describe('hardware keyrings', () => {
      beforeEach(async () => {
        await metamaskController.legacyBackgroundApiService.createNewVaultAndKeychain(
          'test@123',
        );
      });

      describe('getHardwareTypeForMetric', () => {
        it.each([
          KeyringTypeV2.Ledger,
          KeyringTypeV2.Lattice,
          KeyringTypeV2.Trezor,
          KeyringTypeV2.OneKey,
          KeyringTypeV2.Qr,
        ])('should return the correct type for %s', async (type) => {
          jest
            .spyOn(metamaskController.keyringController, 'withKeyringV2')
            .mockImplementation((_, fn) => fn({ keyring: { type } }));

          const result =
            await metamaskController.getHardwareTypeForMetric('0x123');

          expect(result).toBe(KEYRING_DEVICE_PROPERTY_MAP[type]);
          expect(result).toBeDefined();
        });
      });
    });

    describe('isEip7702Supported', () => {
      const ADDRESS = '0x123';
      const CHAIN_ID = '0x1';

      const mockKeyringType = (type) =>
        jest
          .spyOn(metamaskController.keyringController, 'getKeyringForAccount')
          .mockResolvedValue({ type });

      const mockAtomicBatchSupport = () =>
        jest
          .spyOn(metamaskController.txController, 'isAtomicBatchSupported')
          .mockResolvedValue([
            {
              chainId: CHAIN_ID,
              isSupported: false,
              upgradeContractAddress: '0xabc',
            },
          ]);

      it.each([InternalKeyringType.hdKeyTree, InternalKeyringType.imported])(
        'consults atomic batch support for %s keyrings',
        async (type) => {
          mockKeyringType(type);
          const isAtomicBatchSupported = mockAtomicBatchSupport();

          const result = await metamaskController.isEip7702Supported({
            address: ADDRESS,
            chainId: CHAIN_ID,
          });

          expect(isAtomicBatchSupported).toHaveBeenCalledWith({
            address: ADDRESS,
            chainIds: [CHAIN_ID],
          });
          expect(result.upgradeContractAddress).toBe('0xabc');
        },
      );

      it.each([
        KeyringTypeV2.Ledger,
        KeyringTypeV2.Trezor,
        SnapKeyringType.snap,
      ])('reports %s keyrings as unsupported', async (type) => {
        mockKeyringType(type);
        const isAtomicBatchSupported = mockAtomicBatchSupport();

        const result = await metamaskController.isEip7702Supported({
          address: ADDRESS,
          chainId: CHAIN_ID,
        });

        expect(result).toStrictEqual({
          isSupported: false,
          upgradeContractAddress: null,
        });
        expect(isAtomicBatchSupported).not.toHaveBeenCalled();
      });

      it('reports unsupported when the keyring lookup fails', async () => {
        jest
          .spyOn(metamaskController.keyringController, 'getKeyringForAccount')
          .mockRejectedValue(
            new Error('No keyring found for the requested account.'),
          );
        const isAtomicBatchSupported = mockAtomicBatchSupport();

        const result = await metamaskController.isEip7702Supported({
          address: ADDRESS,
          chainId: CHAIN_ID,
        });

        expect(result).toStrictEqual({
          isSupported: false,
          upgradeContractAddress: null,
        });
        expect(isAtomicBatchSupported).not.toHaveBeenCalled();
      });
    });

    describe('getEip5792Capabilities', () => {
      const setup = ({
        isAtomicBatchSupported = true,
        sentinelNetworks = {
          1: {
            relayTransactions: true,
            sendBundle: true,
            sponsorship: { enabled: true },
          },
        },
        useTransactionSimulations = true,
      } = {}) => {
        const account = createMockInternalAccount({
          address: TEST_ADDRESS,
          type: EthAccountType.Eoa,
        });

        mockRootMessengerAction(
          metamaskController.controllerMessenger,
          'AccountsController:getState',
        ).mockReturnValue({
          internalAccounts: {
            accounts: { [account.id]: account },
            selectedAccount: account.id,
          },
        });

        mockRootMessengerAction(
          metamaskController.controllerMessenger,
          'PreferencesController:getState',
        ).mockReturnValue({
          useTransactionSimulations,
        });

        const isAtomicBatchSupportedMock = mockRootMessengerAction(
          metamaskController.controllerMessenger,
          'TransactionController:isAtomicBatchSupported',
        ).mockResolvedValue([
          {
            chainId: MAINNET_CHAIN_ID,
            isSupported: isAtomicBatchSupported,
          },
        ]);

        const getNetworksMock = mockRootMessengerAction(
          metamaskController.controllerMessenger,
          'SentinelApiService:getNetworks',
        ).mockResolvedValue(sentinelNetworks);

        const sentinelCallSpy = jest
          .spyOn(getSentinelApiMessenger(), 'call')
          .mockImplementation(async (action) => {
            if (action === 'SentinelApiService:getNetwork') {
              return sentinelNetworks[1];
            }
            return sentinelNetworks;
          });

        return {
          cleanup: () => sentinelCallSpy.mockRestore(),
          getNetworksMock,
          isAtomicBatchSupportedMock,
        };
      };

      it('delegates SentinelApiService:getNetworks and TransactionController:isAtomicBatchSupported to resolve gasSponsorship', async () => {
        const { cleanup, getNetworksMock, isAtomicBatchSupportedMock } =
          setup();

        try {
          const capabilities = await metamaskController.getEip5792Capabilities(
            TEST_ADDRESS,
            [MAINNET_CHAIN_ID],
          );

          expect(isAtomicBatchSupportedMock).toHaveBeenCalledWith({
            address: TEST_ADDRESS,
            chainIds: [MAINNET_CHAIN_ID],
          });
          expect(getNetworksMock).toHaveBeenCalledTimes(1);
          expect(capabilities).toStrictEqual({
            [MAINNET_CHAIN_ID]: {
              alternateGasFees: { supported: true },
              atomic: { status: 'supported' },
              auxiliaryFunds: { supported: true },
              gasSponsorship: { supported: true },
            },
          });
        } finally {
          cleanup();
        }
      });

      it('omits gasSponsorship when Sentinel sponsorship is disabled', async () => {
        const { cleanup } = setup({
          sentinelNetworks: {
            1: {
              relayTransactions: true,
              sendBundle: true,
              sponsorship: { enabled: false },
            },
          },
        });

        try {
          const capabilities = await metamaskController.getEip5792Capabilities(
            TEST_ADDRESS,
            [MAINNET_CHAIN_ID],
          );

          expect(capabilities[MAINNET_CHAIN_ID]).not.toHaveProperty(
            'gasSponsorship',
          );
          expect(capabilities[MAINNET_CHAIN_ID]).toStrictEqual({
            alternateGasFees: { supported: true },
            atomic: { status: 'supported' },
            auxiliaryFunds: { supported: true },
          });
        } finally {
          cleanup();
        }
      });

      it('skips SentinelApiService:getNetworks when simulations are disabled', async () => {
        const { cleanup, getNetworksMock } = setup({
          useTransactionSimulations: false,
        });

        try {
          const capabilities = await metamaskController.getEip5792Capabilities(
            TEST_ADDRESS,
            [MAINNET_CHAIN_ID],
          );

          expect(getNetworksMock).not.toHaveBeenCalled();
          expect(capabilities[MAINNET_CHAIN_ID]).toStrictEqual({
            atomic: { status: 'supported' },
            auxiliaryFunds: { supported: true },
          });
        } finally {
          cleanup();
        }
      });

      it('hydrates sessionCapabilities through the delegated eip5792 messenger', async () => {
        const { cleanup, getNetworksMock } = setup();

        try {
          const initial =
            await metamaskController.sessionCapabilities.getCapabilities({
              address: TEST_ADDRESS,
              chainIds: [MAINNET_CHAIN_ID],
            });
          expect(initial).toStrictEqual({});

          await flushPromises();

          const cached =
            await metamaskController.sessionCapabilities.getCapabilities({
              address: TEST_ADDRESS,
              chainIds: [MAINNET_CHAIN_ID],
            });

          expect(getNetworksMock).toHaveBeenCalledTimes(1);
          expect(cached).toStrictEqual({
            [MAINNET_CHAIN_ID]: {
              alternateGasFees: { supported: true },
              atomic: { status: 'supported' },
              auxiliaryFunds: { supported: true },
              gasSponsorship: { supported: true },
            },
          });
        } finally {
          cleanup();
        }
      });
    });

    describe('NFT source', () => {
      const NFT_ADDRESS = '0x06012c8cf97BEaD5deAe237070F9587f8E7A266d';

      it('passes the detected source when adding an NFT found in transaction logs', async () => {
        const addNft = jest
          .spyOn(metamaskController.nftController, 'addNft')
          .mockResolvedValue(undefined);
        const { address: selectedAddress } =
          metamaskController.accountsController.getSelectedAccount();
        const pad = (hex) => `0x${hex.replace('0x', '').padStart(64, '0')}`;

        await metamaskController._updateNFTOwnership({
          type: 'contractInteraction',
          chainId: '0x1',
          txParams: { from: selectedAddress },
          txReceipt: {
            logs: [
              {
                address: NFT_ADDRESS,
                data: '0x',
                topics: [
                  TOKEN_TRANSFER_LOG_TOPIC_HASH,
                  pad('0x1'),
                  pad(selectedAddress),
                  pad('0x7'),
                ],
              },
            ],
          },
        });

        expect(addNft).toHaveBeenCalledWith(
          NFT_ADDRESS,
          '7',
          expect.anything(),
          { source: 'detected' },
        );
      });
    });

    describe('setArcUsageNoticeShown', () => {
      it('flips the flag and tracks the viewed event only once', () => {
        const { setArcUsageNoticeShown } = metamaskController.getApi();
        jest.mocked(trackEvent).mockClear();

        setArcUsageNoticeShown();
        setArcUsageNoticeShown();

        expect(
          metamaskController.appStateController.state.arcUsageNoticeShown,
        ).toBe(true);
        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Network Usage Notice Toast Viewed',
            properties: expect.objectContaining({
              category: 'Home',
              network_name: 'arc',
              chain_id_caip: 'eip155:5042',
            }),
          }),
        );
      });
    });

    describe('#setupPhishingCommunication', () => {
      beforeEach(() => {
        jest.spyOn(metamaskController, 'safelistPhishingDomain');
        jest.spyOn(metamaskController, 'backToSafetyPhishingWarning');
        metamaskController.preferencesController.setUsePhishDetect(true);
      });
      afterEach(() => {
        jest.clearAllMocks();
      });
      it('creates a phishing stream with safelistPhishingDomain and backToSafetyPhishingWarning handler', async () => {
        const safelistPhishingDomainRequest = {
          name: 'metamask-phishing-safelist',
          data: {
            id: 1,
            method: 'safelistPhishingDomain',
            params: ['mockHostname'],
          },
        };
        const backToSafetyPhishingWarningRequest = {
          name: 'metamask-phishing-safelist',
          data: { id: 2, method: 'backToSafetyPhishingWarning', params: [] },
        };

        const { promise, resolve } = withResolvers();
        const { promise: promiseStream, resolve: resolveStream } =
          withResolvers();
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.name !== 'metamask-phishing-safelist') {
            cb();
            return;
          }
          resolve();
          cb(null, chunk);
        });

        metamaskController.setupPhishingCommunication({
          connectionStream: streamTest,
        });

        streamTest.write(safelistPhishingDomainRequest, null, () => {
          expect(
            metamaskController.safelistPhishingDomain,
          ).toHaveBeenCalledWith('mockHostname');
        });
        streamTest.write(backToSafetyPhishingWarningRequest, null, () => {
          expect(
            metamaskController.backToSafetyPhishingWarning,
          ).toHaveBeenCalled();
          resolveStream();
        });

        await promise;
        streamTest.end();
        await promiseStream;
      });
    });

    describe('#setUpCookieHandlerCommunication', () => {
      let localMetaMaskController;
      beforeEach(() => {
        localMetaMaskController = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState: {
            ...cloneDeep(firstTimeState),
            AnalyticsController: {
              analyticsId: 'MOCK_METRICS_ID',
              consentDecisionMade: true,
              marketingConsentDecisionMade: true,
              optedIn: true,
              optedInToMarketing: true,
            },
          },
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });
        jest.spyOn(localMetaMaskController, 'getCookieFromMarketingPage');
      });
      afterEach(() => {
        jest.clearAllMocks();
      });
      it('creates a cookie handler communication stream with getCookieFromMarketingPage handler', async () => {
        const attributionRequest = {
          name: METAMASK_COOKIE_HANDLER,
          data: {
            id: 1,
            method: 'getCookieFromMarketingPage',
            params: [{ ga_client_id: 'XYZ.ABC' }],
          },
        };

        const { promise, resolve } = withResolvers();
        const { promise: promiseStream, resolve: resolveStream } =
          withResolvers();
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.name !== METAMASK_COOKIE_HANDLER) {
            cb();
            return;
          }
          resolve();
          cb(null, chunk);
        });

        localMetaMaskController.setUpCookieHandlerCommunication({
          connectionStream: streamTest,
        });

        streamTest.write(attributionRequest, null, () => {
          expect(
            localMetaMaskController.getCookieFromMarketingPage,
          ).toHaveBeenCalledWith({
            ga_client_id: 'XYZ.ABC',
          });
          resolveStream();
        });

        await promise;
        streamTest.end();
        await promiseStream;
      });
    });

    describe('snaps trackError', () => {
      const SNAP_ID = 'npm:@metamask/tron-wallet-snap';
      const WEBSITE_ORIGIN = 'https://dapp.example';
      const WEBSITE_URL = `${WEBSITE_ORIGIN}/path?token=abc123`;
      const SENTRY_EVENT_ID = 'sentry-event-id';

      // Sets up the provider engine for a subject and returns the `trackError`
      // hook the controller passed to the snaps method middleware.
      const getTrackErrorHook = ({ origin, subjectType, sender }) => {
        metamaskController.setupProviderEngineEip1193({
          origin,
          subjectType,
          sender,
        });
        const [, hooks] = createSnapsMethodMiddleware.mock.calls.at(-1);
        return hooks.trackError;
      };

      beforeEach(() => {
        createSnapsMethodMiddleware.mockClear();
        globalThis.sentry = {
          ...globalThis.sentry,
          captureException: jest.fn().mockReturnValue(SENTRY_EVENT_ID),
        };
      });

      it('reports snap errors with feature and snap_id tags', () => {
        const trackError = getTrackErrorHook({
          origin: SNAP_ID,
          subjectType: SubjectType.Snap,
          sender: { snapId: SNAP_ID },
        });
        const error = new Error('Snap error');

        expect(trackError(error)).toBe(SENTRY_EVENT_ID);
        expect(globalThis.sentry.captureException).toHaveBeenCalledTimes(1);
        expect(globalThis.sentry.captureException).toHaveBeenCalledWith(error, {
          tags: { feature: 'snaps', snap_id: SNAP_ID },
        });
      });

      it('reports website errors without tags', () => {
        const trackError = getTrackErrorHook({
          origin: WEBSITE_ORIGIN,
          subjectType: SubjectType.Website,
          sender: { url: WEBSITE_URL, tab: { id: 1 } },
        });
        const error = new Error('Website error');

        expect(trackError(error)).toBe(SENTRY_EVENT_ID);
        expect(globalThis.sentry.captureException).toHaveBeenCalledTimes(1);
        expect(globalThis.sentry.captureException).toHaveBeenCalledWith(error);
      });
    });

    describe('#setupUntrustedCommunicationEip1193', () => {
      beforeEach(() => {
        initializeMockMiddlewareLog();
        metamaskController.preferencesController.setSecurityAlertsEnabled(
          false,
        );
        jest
          .spyOn(metamaskController.onboardingController, 'state', 'get')
          .mockReturnValue({ completedOnboarding: true });
        metamaskController.preferencesController.setUsePhishDetect(true);
      });

      afterAll(() => {
        tearDownMockMiddlewareLog();
      });

      it('sets up phishing stream for untrusted communication', async () => {
        const phishingMessageSender = {
          url: 'http://test.metamask-phishing.io',
          tab: {},
        };

        const { promise, resolve } = withResolvers();
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.name !== 'phishing') {
            cb();
            return;
          }
          expect(chunk.data.hostname).toStrictEqual(
            new URL(phishingMessageSender.url).hostname,
          );
          resolve();
          cb();
        });

        metamaskController.setupUntrustedCommunicationEip1193({
          connectionStream: streamTest,
          sender: phishingMessageSender,
        });
        await promise;
        streamTest.end();
      });

      it('checks the sender hostname with the phishing controller', async () => {
        jest
          .spyOn(metamaskController.phishingController, 'maybeUpdateState')
          .mockResolvedValue();

        jest
          .spyOn(metamaskController.phishingController, 'test')
          .mockReturnValue({ result: 'mock' });

        jest.spyOn(metamaskController, 'sendPhishingWarning').mockReturnValue();
        const phishingMessageSender = {
          url: 'http://test.metamask-phishing.io',
          tab: {},
        };

        const { resolve } = withResolvers();
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.name !== 'phishing') {
            cb();
            return;
          }
          expect(chunk.data.hostname).toStrictEqual(
            new URL(phishingMessageSender.url).hostname,
          );
          resolve();
          cb();
        });

        metamaskController.setupUntrustedCommunicationEip1193({
          connectionStream: streamTest,
          sender: phishingMessageSender,
        });

        expect(
          metamaskController.phishingController.maybeUpdateState,
        ).toHaveBeenCalled();
        expect(metamaskController.phishingController.test).toHaveBeenCalled();
        expect(metamaskController.sendPhishingWarning).toHaveBeenCalledWith(
          expect.anything(),
          'test.metamask-phishing.io',
        );
        streamTest.end();
      });

      it('adds a tabId, frameId, origin and networkClient to requests', async () => {
        const messageSender = {
          url: 'http://mycrypto.com',
          tab: { id: 456 },
          frameId: 0,
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.data && chunk.data.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        metamaskController.setupUntrustedCommunicationEip1193({
          connectionStream: streamTest,
          sender: messageSender,
        });

        const message = {
          id: 1999133338649204,
          jsonrpc: '2.0',
          method: 'eth_chainId',
        };
        await new Promise((resolve) => {
          streamTest.write(
            {
              name: 'metamask-provider',
              data: message,
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'origin',
                  'http://mycrypto.com',
                );
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'tabId',
                  456,
                );
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'frameId',
                  0,
                );
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'networkClientId',
                  'networkConfigurationId1',
                );
                resolve();
              });
            },
          );
        });
        streamTest.end();
      });

      it('should add only origin to request if tabId not provided', async () => {
        const messageSender = {
          url: 'http://mycrypto.com',
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.data && chunk.data.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        metamaskController.setupUntrustedCommunicationEip1193({
          connectionStream: streamTest,
          sender: messageSender,
        });

        const message = {
          jsonrpc: '2.0',
          method: 'eth_chainId',
        };
        await new Promise((resolve) => {
          streamTest.write(
            {
              name: 'metamask-provider',
              data: message,
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests[0]).not.toHaveProperty(
                  'tabId',
                );
                expect(loggerMiddlewareMock.requests[0]).not.toHaveProperty(
                  'frameId',
                );
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'origin',
                  'http://mycrypto.com',
                );
                resolve();
              });
            },
          );
        });
        streamTest.end();
      });

      it('should only process `metamask-provider` multiplex formatted messages', async () => {
        const messageSender = {
          url: 'http://mycrypto.com',
          tab: { id: 456 },
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.data && chunk.data.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        metamaskController.setupUntrustedCommunicationEip1193({
          connectionStream: streamTest,
          sender: messageSender,
        });

        const message = {
          jsonrpc: '2.0',
          method: 'eth_chainId',
        };
        await new Promise((resolve) => {
          streamTest.write(
            {
              type: 'caip-348',
              data: {
                method: 'wallet_invokeMethod',
                params: {
                  scope: 'eip155:1',
                  request: message,
                },
              },
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests).toHaveLength(0);
                resolve();
              });
            },
          );
        });
        await new Promise((resolve) => {
          streamTest.write(
            {
              name: 'metamask-provider',
              data: message,
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests.length).toBeGreaterThan(0);

                const expectedEntry = {
                  jsonrpc: '2.0',
                  method: 'eth_chainId',
                  origin: 'http://mycrypto.com',
                  tabId: 456,
                };
                expect(loggerMiddlewareMock.requests).toStrictEqual(
                  expect.arrayContaining([
                    expect.objectContaining(expectedEntry),
                  ]),
                );

                resolve();
              });
            },
          );
        });
        streamTest.end();
      });

      it('refuses a sandboxed (opaque-origin) frame instead of authorizing it as the URL origin', async () => {
        // Chrome/Firefox report `origin: "null"` for a frame sandboxed without
        // `allow-same-origin`, while `url` stays the http(s) document that was
        // served. Deriving the principal from `url` would give this frame
        // `http://mycrypto.com`'s session.
        const opaqueSender = {
          origin: 'null',
          url: 'http://mycrypto.com/embedded-untrusted.html',
          tab: { id: 456 },
          frameId: 3,
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.data && chunk.data.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        metamaskController.setupUntrustedCommunicationEip1193({
          connectionStream: streamTest,
          sender: opaqueSender,
        });

        await new Promise((resolve) => {
          streamTest.write(
            {
              name: 'metamask-provider',
              data: { jsonrpc: '2.0', method: 'eth_chainId' },
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests).toHaveLength(0);
                resolve();
              });
            },
          );
        });
        streamTest.end();
      });

      it('still serves a non-sandboxed frame at the same url (control)', async () => {
        // Same url as the opaque case; only `origin` differs. Guards against a
        // fix that rejects the whole frame class rather than the opaque one.
        const ordinarySender = {
          origin: 'http://mycrypto.com',
          url: 'http://mycrypto.com/embedded-untrusted.html',
          tab: { id: 456 },
          frameId: 4,
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk.data && chunk.data.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        metamaskController.setupUntrustedCommunicationEip1193({
          connectionStream: streamTest,
          sender: ordinarySender,
        });

        await new Promise((resolve) => {
          streamTest.write(
            {
              name: 'metamask-provider',
              data: { jsonrpc: '2.0', method: 'eth_chainId' },
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'origin',
                  'http://mycrypto.com',
                );
                resolve();
              });
            },
          );
        });
        streamTest.end();
      });
    });

    describe('#setupUntrustedCommunicationCaip', () => {
      let localMetamaskController;
      beforeEach(() => {
        localMetamaskController = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState: {
            ...cloneDeep(firstTimeState),
            PreferencesController: {
              useExternalServices: false,
            },
          },
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });
        initializeMockMiddlewareLog();
        jest
          .spyOn(localMetamaskController.onboardingController, 'state', 'get')
          .mockReturnValue({ completedOnboarding: true });
      });

      afterAll(() => {
        tearDownMockMiddlewareLog();
      });

      it('refuses a sandboxed (opaque-origin) frame instead of authorizing it as the URL origin', async () => {
        const opaqueSender = {
          origin: 'null',
          url: 'http://mycrypto.com/embedded-untrusted.html',
          tab: { id: 456 },
          frameId: 3,
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk && chunk.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        localMetamaskController.setupUntrustedCommunicationCaip({
          connectionStream: streamTest,
          sender: opaqueSender,
        });

        await new Promise((resolve) => {
          streamTest.write(
            {
              method: 'wallet_invokeMethod',
              params: {
                scope: 'eip155:1',
                request: { jsonrpc: '2.0', method: 'eth_chainId' },
              },
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests).toHaveLength(0);
                resolve();
              });
            },
          );
        });
        streamTest.end();
      });

      it('adds a tabId, frameId and origin to requests', async () => {
        const messageSender = {
          url: 'http://mycrypto.com',
          tab: { id: 456 },
          frameId: 0,
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk && chunk.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        localMetamaskController.setupUntrustedCommunicationCaip({
          connectionStream: streamTest,
          sender: messageSender,
        });

        const message = {
          jsonrpc: '2.0',
          method: 'eth_chainId',
        };
        await new Promise((resolve) => {
          streamTest.write(
            {
              method: 'wallet_invokeMethod',
              params: {
                scope: 'eip155:1',
                request: message,
              },
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'origin',
                  'http://mycrypto.com',
                );
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'tabId',
                  456,
                );
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'frameId',
                  0,
                );
                resolve();
              });
            },
          );
        });
        streamTest.end();
      });

      it('should add only origin to request if tabId not provided', async () => {
        const messageSender = {
          url: 'http://mycrypto.com',
        };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk && chunk.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        localMetamaskController.setupUntrustedCommunicationCaip({
          connectionStream: streamTest,
          sender: messageSender,
        });

        const message = {
          jsonrpc: '2.0',
          method: 'eth_chainId',
        };
        await new Promise((resolve) => {
          streamTest.write(
            {
              method: 'wallet_invokeMethod',
              params: {
                scope: 'eip155:1',
                request: message,
              },
            },
            null,
            () => {
              setTimeout(() => {
                expect(loggerMiddlewareMock.requests[0]).not.toHaveProperty(
                  'tabId',
                );
                expect(loggerMiddlewareMock.requests[0]).not.toHaveProperty(
                  'frameId',
                );
                expect(loggerMiddlewareMock.requests[0]).toHaveProperty(
                  'origin',
                  'http://mycrypto.com',
                );
                resolve();
              });
            },
          );
        });
        streamTest.end();
      });

      it('scans the origin for wallet_createSession', async () => {
        localMetamaskController.preferencesController.setSecurityAlertsEnabled(
          true,
        );

        const scanUrlSpy = jest
          .spyOn(localMetamaskController.phishingController, 'scanUrl')
          .mockResolvedValue({});

        const messageSender = { url: 'http://mycrypto.com' };
        const streamTest = createThroughStream((chunk, _, cb) => {
          if (chunk && chunk.method) {
            cb(null, chunk);
            return;
          }
          cb();
        });

        localMetamaskController.setupUntrustedCommunicationCaip({
          connectionStream: streamTest,
          sender: messageSender,
        });

        streamTest.write(
          {
            id: 1,
            jsonrpc: '2.0',
            method: 'wallet_createSession',
            params: {
              requiredScopes: {
                'eip155:1': { methods: [], notifications: [] },
              },
            },
          },
          null,
          () => undefined,
        );

        await waitForAllPromises();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(scanUrlSpy).toHaveBeenCalledWith(
          'http://mycrypto.com',
          RequestSourceFlow.DappConnection,
        );

        streamTest.end();
      });
    });

    describe('#setupTrustedCommunication', () => {
      it('sets up controller JSON-RPC api for trusted communication', async () => {
        const messageSender = {
          url: 'http://mycrypto.com',
          tab: {},
        };
        const { promise, resolve } = withResolvers();
        const streamTest = createThroughStream((chunk, _, cb) => {
          expect(chunk.name).toStrictEqual('controller');
          resolve();
          cb();
        });

        metamaskController.setupTrustedCommunication(streamTest, messageSender);

        await promise;
        streamTest.end();
      });

      it('uses a new multiplex to set up a connection', () => {
        jest.spyOn(metamaskController, 'setupControllerConnection');

        const streamTest = createThroughStream((chunk, _, cb) => {
          cb(chunk);
        });

        metamaskController.setupTrustedCommunication(streamTest, {});

        expect(metamaskController.setupControllerConnection).toHaveBeenCalled();
        expect(
          metamaskController.setupControllerConnection,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            _name: 'controller',
            _parent: expect.any(ObjectMultiplex),
          }),
        );
      });

      describe('perps stream bridge wiring', () => {
        const connectPerpsBridge = () => {
          perpsStreamBridgeOptions.length = 0;
          mockPerpsStreamCanEmit.mockReturnValue(true);
          metamaskController.messengerClientsByName.PerpsController = {
            state: {},
            stopMarketDataPreload: jest.fn(),
          };

          const streamTest = createThroughStream((chunk, _, cb) => {
            cb(chunk);
          });
          metamaskController.setupTrustedCommunication(streamTest, {});

          return {
            bridgeOptions: perpsStreamBridgeOptions[0],
            streamTest,
          };
        };

        it('resolves the selected address from the accounts controller', () => {
          const { bridgeOptions, streamTest } = connectPerpsBridge();
          jest
            .spyOn(metamaskController.accountsController, 'getSelectedAccount')
            .mockReturnValue({ address: '0xabc' });

          expect(bridgeOptions.getSelectedAddress()).toBe('0xabc');
          streamTest.end();
        });

        it('withholds preload permission when Perps is not in the build', () => {
          const { bridgeOptions, streamTest } = connectPerpsBridge();
          jest
            .spyOn(environment, 'getIsPerpsIncludedInBuild')
            .mockReturnValue(false);

          expect(bridgeOptions.isPreloadAllowed()).toBe(false);
          streamTest.end();
        });

        it('asks the bridge whether it owns each stream channel', () => {
          const { bridgeOptions, streamTest } = connectPerpsBridge();

          // A channel the bridge disowns must be dropped before the write, so
          // the guard has to run for every channel rather than once per stream.
          mockPerpsStreamCanEmit.mockReturnValue(false);
          expect(() =>
            bridgeOptions.emit('prices', { coin: 'BTC' }, {}),
          ).not.toThrow();

          mockPerpsStreamCanEmit.mockReturnValue(true);
          bridgeOptions.emit('markets', { coin: 'ETH' }, {});

          expect(mockPerpsStreamCanEmit.mock.calls).toStrictEqual([
            ['prices'],
            ['markets'],
          ]);
          streamTest.end();
        });
      });

      const createTestStream = () => {
        const {
          promise: onFinishedCallbackPromise,
          resolve: onFinishedCallbackResolve,
        } = withResolvers();
        const { promise: onStreamEndPromise, resolve: onStreamEndResolve } =
          withResolvers();
        const testStream = createThroughStream((chunk, _, cb) => {
          expect(chunk.name).toStrictEqual('controller');
          onStreamEndResolve();
          cb();
        });

        return {
          onFinishedCallbackPromise,
          onStreamEndPromise,
          onFinishedCallbackResolve,
          testStream,
        };
      };

      it('sets up a controller connection which emits a controllerConnectionChanged event when the controller connection is created and ended, and activeControllerConnections are updated accordingly', async () => {
        const mockControllerConnectionChangedHandler = jest.fn();

        const {
          onStreamEndPromise,
          onFinishedCallbackPromise,
          onFinishedCallbackResolve,
          testStream,
        } = createTestStream();

        metamaskController.on(
          'controllerConnectionChanged',
          (activeControllerConnections) => {
            mockControllerConnectionChangedHandler(activeControllerConnections);
            if (
              mockControllerConnectionChangedHandler.mock.calls.length === 2
            ) {
              onFinishedCallbackResolve();
            }
          },
        );

        expect(metamaskController.activeControllerConnections).toBe(0);

        metamaskController.setupTrustedCommunication(testStream, {});

        expect(mockControllerConnectionChangedHandler).toHaveBeenCalledTimes(1);
        expect(mockControllerConnectionChangedHandler).toHaveBeenLastCalledWith(
          1,
        );

        expect(metamaskController.activeControllerConnections).toBe(1);

        await onStreamEndPromise;
        testStream.end();

        await onFinishedCallbackPromise;

        expect(metamaskController.activeControllerConnections).toBe(0);
        expect(mockControllerConnectionChangedHandler).toHaveBeenCalledTimes(2);
        expect(mockControllerConnectionChangedHandler).toHaveBeenLastCalledWith(
          0,
        );
      });

      it('can be called multiple times to set up multiple controller connections, which can be ended independently', async () => {
        const mockControllerConnectionChangedHandler = jest.fn();

        const testStreams = [
          createTestStream(),
          createTestStream(),
          createTestStream(),
          createTestStream(),
          createTestStream(),
        ];
        metamaskController.on(
          'controllerConnectionChanged',
          (activeControllerConnections) => {
            const initialChangeHandlerCallCount =
              mockControllerConnectionChangedHandler.mock.calls.length;
            mockControllerConnectionChangedHandler(activeControllerConnections);

            if (
              initialChangeHandlerCallCount === 5 &&
              activeControllerConnections === 4
            ) {
              testStreams[1].onFinishedCallbackResolve();
            }
            if (
              initialChangeHandlerCallCount === 7 &&
              activeControllerConnections === 2
            ) {
              testStreams[3].onFinishedCallbackResolve();
              testStreams[4].onFinishedCallbackResolve();
            }
            if (
              initialChangeHandlerCallCount === 9 &&
              activeControllerConnections === 0
            ) {
              testStreams[2].onFinishedCallbackResolve();
              testStreams[0].onFinishedCallbackResolve();
            }
          },
        );

        metamaskController.setupTrustedCommunication(
          testStreams[0].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[1].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[2].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[3].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[4].testStream,
          {},
        );

        expect(metamaskController.activeControllerConnections).toBe(5);

        await testStreams[1].promise;
        testStreams[1].testStream.end();

        await testStreams[1].onFinishedCallbackPromise;

        expect(metamaskController.activeControllerConnections).toBe(4);

        await testStreams[3].promise;
        testStreams[3].testStream.end();

        await testStreams[4].promise;
        testStreams[4].testStream.end();

        await testStreams[3].onFinishedCallbackPromise;
        await testStreams[4].onFinishedCallbackPromise;

        expect(metamaskController.activeControllerConnections).toBe(2);

        await testStreams[2].promise;
        testStreams[2].testStream.end();

        await testStreams[0].promise;
        testStreams[0].testStream.end();

        await testStreams[2].onFinishedCallbackPromise;
        await testStreams[0].onFinishedCallbackPromise;

        expect(metamaskController.activeControllerConnections).toBe(0);
      });

      it('defers the perps disconnect until after the grace window when the last controller connection closes', async () => {
        jest.useFakeTimers({
          doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
        });
        jest
          .spyOn(environment, 'getIsPerpsIncludedInBuild')
          .mockReturnValue(true);
        const perpsDisconnect = jest.fn().mockResolvedValue(undefined);

        metamaskController.messengerClientsByName.PerpsController = {
          stopMarketDataPreload: jest.fn(),
        };
        jest
          .spyOn(metamaskController.messengerClientApi, 'perpsDisconnect')
          .mockImplementation(perpsDisconnect);
        mockMessengerControllerAction(
          { messenger: metamaskController.controllerMessenger },
          'PerpsController:getWebSocketConnectionState',
          () => 'connected',
        );

        const firstStream = createTestStream();
        const secondStream = createTestStream();

        metamaskController.setupTrustedCommunication(
          firstStream.testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          secondStream.testStream,
          {},
        );

        await firstStream.onStreamEndPromise;
        firstStream.testStream.end();
        await waitForAllPromises();

        // One connection still open → no grace timer, no disconnect.
        expect(perpsDisconnect).not.toHaveBeenCalled();
        expect(metamaskController.perpsDisconnectTimer).toBeNull();

        await secondStream.onStreamEndPromise;
        secondStream.testStream.end();
        await waitForAllPromises();

        // Final connection closed → grace timer armed, still no disconnect.
        expect(perpsDisconnect).not.toHaveBeenCalled();
        expect(metamaskController.perpsDisconnectTimer).not.toBeNull();

        jest.advanceTimersByTime(60 * 1000);
        await waitForAllPromises();

        expect(perpsDisconnect).toHaveBeenCalledTimes(1);
        expect(metamaskController.perpsDisconnectTimer).toBeNull();

        jest.useRealTimers();
      });

      it('cancels the deferred perps disconnect when a UI reconnects within the grace window', async () => {
        jest.useFakeTimers({
          doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
        });
        jest
          .spyOn(environment, 'getIsPerpsIncludedInBuild')
          .mockReturnValue(true);
        const perpsDisconnect = jest.fn().mockResolvedValue(undefined);

        metamaskController.messengerClientsByName.PerpsController = {
          stopMarketDataPreload: jest.fn(),
        };
        jest
          .spyOn(metamaskController.messengerClientApi, 'perpsDisconnect')
          .mockImplementation(perpsDisconnect);
        mockMessengerControllerAction(
          { messenger: metamaskController.controllerMessenger },
          'PerpsController:getWebSocketConnectionState',
          () => 'connected',
        );

        const firstStream = createTestStream();
        metamaskController.setupTrustedCommunication(
          firstStream.testStream,
          {},
        );

        await firstStream.onStreamEndPromise;
        firstStream.testStream.end();
        await waitForAllPromises();

        expect(metamaskController.perpsDisconnectTimer).not.toBeNull();

        // UI reopens before the grace window expires — timer must clear
        // and the WS must stay live.
        jest.advanceTimersByTime(30 * 1000);
        const reopened = createTestStream();
        metamaskController.setupTrustedCommunication(reopened.testStream, {});
        await waitForAllPromises();

        expect(metamaskController.perpsDisconnectTimer).toBeNull();

        jest.advanceTimersByTime(60 * 1000);
        await waitForAllPromises();

        expect(perpsDisconnect).not.toHaveBeenCalled();

        await reopened.onStreamEndPromise;
        reopened.testStream.end();
        await waitForAllPromises();
        jest.advanceTimersByTime(60 * 1000);
        await waitForAllPromises();

        expect(perpsDisconnect).toHaveBeenCalledTimes(1);

        jest.useRealTimers();
      });

      it('bypasses the grace window and disconnects perps immediately on wallet lock', async () => {
        jest.useFakeTimers({
          doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
        });
        jest
          .spyOn(environment, 'getIsPerpsIncludedInBuild')
          .mockReturnValue(true);
        const perpsDisconnect = jest.fn().mockResolvedValue(undefined);

        metamaskController.messengerClientsByName.PerpsController = {
          stopMarketDataPreload: jest.fn(),
        };
        jest
          .spyOn(metamaskController.messengerClientApi, 'perpsDisconnect')
          .mockImplementation(perpsDisconnect);
        mockMessengerControllerAction(
          { messenger: metamaskController.controllerMessenger },
          'PerpsController:getWebSocketConnectionState',
          () => 'connected',
        );

        const firstStream = createTestStream();
        metamaskController.setupTrustedCommunication(
          firstStream.testStream,
          {},
        );

        await firstStream.onStreamEndPromise;
        firstStream.testStream.end();
        await waitForAllPromises();

        expect(perpsDisconnect).not.toHaveBeenCalled();
        expect(metamaskController.perpsDisconnectTimer).not.toBeNull();

        metamaskController._onLock();
        await waitForAllPromises();

        expect(perpsDisconnect).toHaveBeenCalledTimes(1);
        expect(metamaskController.perpsDisconnectTimer).toBeNull();

        jest.useRealTimers();
      });

      // this test could be improved by testing for actual behavior of handlers,
      // without touching rawListeners from test
      it('attaches listeners for trusted communication streams and removes them as streams close', async () => {
        jest
          .spyOn(metamaskController, 'triggerNetworkrequests')
          .mockImplementation();
        jest
          .spyOn(metamaskController.onboardingController, 'state', 'get')
          .mockReturnValue({ completedOnboarding: true });
        const mockControllerConnectionChangedHandler = jest.fn();

        const testStreams = [
          createTestStream(),
          createTestStream(2),
          createTestStream(3),
          createTestStream(4),
          createTestStream(5),
        ];
        const baseUpdateListenerCount =
          metamaskController.rawListeners('update').length;

        metamaskController.on(
          'controllerConnectionChanged',
          (activeControllerConnections) => {
            const initialChangeHandlerCallCount =
              mockControllerConnectionChangedHandler.mock.calls.length;
            mockControllerConnectionChangedHandler(activeControllerConnections);
            if (
              initialChangeHandlerCallCount === 8 &&
              activeControllerConnections === 1
            ) {
              testStreams[1].onFinishedCallbackResolve();
              testStreams[3].onFinishedCallbackResolve();
              testStreams[4].onFinishedCallbackResolve();
              testStreams[2].onFinishedCallbackResolve();
            }
            if (
              initialChangeHandlerCallCount === 9 &&
              activeControllerConnections === 0
            ) {
              testStreams[0].onFinishedCallbackResolve();
            }
          },
        );

        metamaskController.setupTrustedCommunication(
          testStreams[0].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[1].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[2].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[3].testStream,
          {},
        );
        metamaskController.setupTrustedCommunication(
          testStreams[4].testStream,
          {},
        );

        await testStreams[1].promise;

        expect(metamaskController.rawListeners('update')).toHaveLength(
          baseUpdateListenerCount + 5,
        );

        testStreams[1].testStream.end();
        await testStreams[3].promise;
        testStreams[3].testStream.end();
        testStreams[3].testStream.end();

        await testStreams[4].promise;
        testStreams[4].testStream.end();
        await testStreams[2].promise;
        testStreams[2].testStream.end();
        await testStreams[1].onFinishedCallbackPromise;
        await testStreams[3].onFinishedCallbackPromise;
        await testStreams[4].onFinishedCallbackPromise;
        await testStreams[2].onFinishedCallbackPromise;
        expect(metamaskController.rawListeners('update')).toHaveLength(
          baseUpdateListenerCount + 1,
        );

        await testStreams[0].promise;
        testStreams[0].testStream.end();

        await testStreams[0].onFinishedCallbackPromise;

        expect(metamaskController.rawListeners('update')).toHaveLength(
          baseUpdateListenerCount,
        );
      });
    });

    describe('RemoteFeatureFlagController', () => {
      let localMetamaskController;

      beforeEach(() => {
        localMetamaskController = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState: {
            ...cloneDeep(firstTimeState),
            PreferencesController: {
              useExternalServices: false,
            },
          },
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        // Mock RemoteFeatureFlagController to prevent network requests in tests
        jest
          .spyOn(
            localMetamaskController.remoteFeatureFlagController,
            'updateRemoteFeatureFlags',
          )
          .mockResolvedValue();
      });

      afterEach(async () => {
        jest.clearAllMocks();
        // Ensure all async operations complete before next test
        await flushPromises();
      });

      async function simulateLocalPreferencesChange(preferences) {
        localMetamaskController.controllerMessenger.publish(
          'PreferencesController:stateChange',
          preferences,
          getMockPatches(),
        );
        // Wait for all async operations to complete
        await flushPromises();
      }

      it('should initialize RemoteFeatureFlagController in disabled state when useExternalServices is false', async () => {
        const { remoteFeatureFlagController, preferencesController } =
          localMetamaskController;

        expect(preferencesController.state.useExternalServices).toBe(false);
        expect(remoteFeatureFlagController.state).toStrictEqual({
          remoteFeatureFlags: {},
          localOverrides: {},
          rawRemoteFeatureFlags: {},
          cacheTimestamp: 0,
        });
      });

      it('should disable feature flag fetching when useExternalServices is disabled', async () => {
        const { remoteFeatureFlagController } = localMetamaskController;

        // First enable external services
        await simulateLocalPreferencesChange({
          useExternalServices: true,
        });

        // Then disable them
        await simulateLocalPreferencesChange({
          useExternalServices: false,
        });

        expect(remoteFeatureFlagController.state).toStrictEqual({
          remoteFeatureFlags: {},
          localOverrides: {},
          rawRemoteFeatureFlags: {},
          cacheTimestamp: 0,
        });
      });

      it('should handle errors during feature flag updates', async () => {
        const { remoteFeatureFlagController } = localMetamaskController;

        // Replace the global mock with an error mock for this test
        jest
          .spyOn(remoteFeatureFlagController, 'updateRemoteFeatureFlags')
          .mockImplementation(() =>
            Promise.reject(
              new Error('Network error during feature flag update'),
            ),
          );

        // Trigger the error scenario and wait for async operations
        await simulateLocalPreferencesChange({
          useExternalServices: true,
        });

        // Verify the controller state remains unchanged after error
        expect(remoteFeatureFlagController.state).toStrictEqual({
          remoteFeatureFlags: {},
          localOverrides: {},
          rawRemoteFeatureFlags: {},
          cacheTimestamp: 0,
        });
      });

      it('should maintain feature flag state across preference toggles', async () => {
        const { remoteFeatureFlagController } = localMetamaskController;
        const mockFlags = { testFlag: true };

        jest
          .spyOn(remoteFeatureFlagController, 'updateRemoteFeatureFlags')
          .mockResolvedValue(mockFlags);

        // Enable external services
        await simulateLocalPreferencesChange({
          useExternalServices: true,
        });

        // Disable external services
        await simulateLocalPreferencesChange({
          useExternalServices: false,
        });

        // Verify state is cleared
        expect(remoteFeatureFlagController.state).toStrictEqual({
          remoteFeatureFlags: {},
          localOverrides: {},
          rawRemoteFeatureFlags: {},
          cacheTimestamp: 0,
        });
      });
    });

    describe('RampsController wiring', () => {
      it('always assigns rampsController and background API', () => {
        const controller = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState: cloneDeep(firstTimeState),
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        expect(controller.rampsController).toBeDefined();
        expect(
          Object.keys(controller.messengerClientApi)
            .filter(
              (key) =>
                key.startsWith('getRamps') ||
                key.startsWith('setRamps') ||
                key.startsWith('addRamps') ||
                key.startsWith('removeRamps') ||
                key.startsWith('refreshRamps'),
            )
            .sort(),
        ).toMatchSnapshot();
      });
    });

    describe('NetworkController state', () => {
      it('fixes selectedNetworkClientId from network controller state if it is invalid', () => {
        metamaskController = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState: {
            ...cloneDeep(firstTimeState),
            NetworkController: {
              ...cloneDeep(firstTimeState.NetworkController),
              selectedNetworkClientId: 'invalid-client-id',
            },
          },
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        expect(
          metamaskController.networkController.state.selectedNetworkClientId,
        ).toBe(
          metamaskController.networkController.state
            .networkConfigurationsByChainId[CHAIN_IDS.MAINNET].rpcEndpoints[0]
            .networkClientId,
        );
      });

      it('ensures default networks contain failover RPCs', () => {
        const networksWithFailoverUrls = [
          CHAIN_IDS.MAINNET,
          CHAIN_IDS.LINEA_MAINNET,
          CHAIN_IDS.BASE,
          CHAIN_IDS.ARBITRUM,
          CHAIN_IDS.POLYGON,
          CHAIN_IDS.OPTIMISM,
          CHAIN_IDS.SEI,
          CHAIN_IDS.MONAD,
          CHAIN_IDS.BSC,
        ];
        const networksWithoutFailoverUrls = [
          CHAIN_IDS.SEPOLIA,
          CHAIN_IDS.LINEA_SEPOLIA,
          '0x18c7', // MegaETH Testnet
          '0x279f', // Monad Testnet
        ];

        // Give every failover network a mock url so the assertions do not
        // depend on the QuickNode env being set.
        jest
          .spyOn(NetworkFailoverModule, 'getFailoverUrlsByChainId')
          .mockReturnValue(
            Object.fromEntries(
              networksWithFailoverUrls.map((chainId) => [
                chainId,
                ['https://mock_rpc'],
              ]),
            ),
          );

        const initState = cloneDeep(firstTimeState);
        delete initState.NetworkController;
        metamaskController = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState,
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        const networkState = metamaskController.networkController.state;

        // Assert - ensure networks with failovers have failovers, and other networks do not have failovers
        // NOTE - if a network enabled by default is missing a failover, double check if it needs to be inserted
        Object.keys(networkState.networkConfigurationsByChainId).forEach(
          (
            /** @type {import('@metamask/byte-utils').Hex} */
            chainId,
          ) => {
            // Assert ensure we are checking all known networks
            // NOTE - if network is missing, append it to either with failover or wthout failovers
            expect([
              ...networksWithFailoverUrls,
              ...networksWithoutFailoverUrls,
            ]).toContain(chainId);
          },
        );

        const getFailoverRpcUrls = (chainId) => {
          const { networkClientId } =
            networkState.networkConfigurationsByChainId[chainId]
              .rpcEndpoints[0];
          return metamaskController.networkController.getNetworkClientById(
            networkClientId,
          ).configuration.failoverRpcUrls;
        };

        // Assert - networks have failovers
        networksWithFailoverUrls.forEach((chainId) => {
          if (chainId === CHAIN_IDS.SEI) {
            return;
          }
          expect(getFailoverRpcUrls(chainId)).toHaveLength(1);
        });

        // Assert - networks without failovers
        networksWithoutFailoverUrls.forEach((chainId) => {
          expect(getFailoverRpcUrls(chainId)).toHaveLength(0);
        });
      });

      it('updates network names for new users (Linea and Base)', () => {
        const initState = cloneDeep(firstTimeState);
        delete initState.NetworkController;

        metamaskController = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState,
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        const networkState = metamaskController.networkController.state;

        expect(
          networkState.networkConfigurationsByChainId[CHAIN_IDS.LINEA_MAINNET]
            .name,
        ).toBe('Linea');

        expect(
          networkState.networkConfigurationsByChainId[CHAIN_IDS.BASE].name,
        ).toBe('Base');
      });

      it('does not update network names for existing users', () => {
        const initState = cloneDeep(firstTimeState);
        initState.NetworkController = mockNetworkState(
          {
            chainId: CHAIN_IDS.MAINNET,
            nickname: 'Ethereum Mainnet',
          },
          {
            chainId: CHAIN_IDS.LINEA_MAINNET,
            nickname: 'Linea Mainnet',
          },
          {
            chainId: CHAIN_IDS.BASE,
            nickname: 'Base Mainnet',
          },
        );

        metamaskController = new MetaMaskController({
          showUserConfirmation: noop,
          encryptor: mockEncryptor,
          initState,
          initLangCode: 'en_US',
          platform: {
            showTransactionNotification: () => undefined,
            getVersion: () => 'foo',
          },
          browser: browserPolyfillMock,
          getRequestAccountTabIds: () => ({}),
          getOpenMetamaskTabsIds: () => ({}),
          notificationManager: {
            closePopup: jest.fn(),
            markAsAutomaticallyClosed: jest.fn(),
          },
          infuraProjectId: 'foo',
          isFirstMetaMaskControllerSetup: true,
          cronjobControllerStorageManager:
            createMockCronjobControllerStorageManager(),
          controllerMessenger: new Messenger({
            namespace: MOCK_ANY_NAMESPACE,
          }),
        });

        const networkState = metamaskController.networkController.state;

        expect(
          networkState.networkConfigurationsByChainId[CHAIN_IDS.LINEA_MAINNET]
            .name,
        ).toBe('Linea Mainnet');

        expect(
          networkState.networkConfigurationsByChainId[CHAIN_IDS.BASE].name,
        ).toBe('Base Mainnet');
      });
    });

    describe('#syncSeedPhrases', () => {
      let fetchAllSecretDataMock;
      let getSecretDataBackupStateMock;
      let getIsSocialLoginFlowMock;
      let importMnemonicToVaultMock;
      let seedlessOnboardingService;

      beforeEach(async () => {
        // Unlock the keyring controller first
        await metamaskController.legacyBackgroundApiService.createNewVaultAndKeychain(
          'test-password',
        );

        getIsSocialLoginFlowMock = mockMessengerControllerAction(
          metamaskController.onboardingController,
          'OnboardingController:getIsSocialLoginFlow',
        );
        fetchAllSecretDataMock = mockMessengerControllerAction(
          metamaskController.seedlessOnboardingController,
          'SeedlessOnboardingController:fetchAllSecretData',
        );
        getSecretDataBackupStateMock = mockMessengerControllerAction(
          metamaskController.seedlessOnboardingController,
          'SeedlessOnboardingController:getSecretDataBackupState',
        );
        mockMessengerControllerAction(
          metamaskController.seedlessOnboardingController,
          'SeedlessOnboardingController:updateBackupMetadataState',
        );
        importMnemonicToVaultMock = mockRootMessengerAction(
          metamaskController.controllerMessenger,
          'LegacyBackgroundApiService:importMnemonicToVault',
        );
        importMnemonicToVaultMock.mockResolvedValue();
        seedlessOnboardingService =
          metamaskController.messengerClientsByName.SeedlessOnboardingService;
        jest.spyOn(utils, 'convertEnglishWordlistIndicesToCodepoints');
      });

      afterEach(() => {
        jest.clearAllMocks();
      });

      it('should throw error if not in social login flow', async () => {
        getIsSocialLoginFlowMock.mockReturnValue(false);

        await expect(
          seedlessOnboardingService.syncSeedPhrases(),
        ).rejects.toThrow(
          'Syncing seed phrases is only available for social login flow',
        );
      });

      it('should throw error if no root SRP found', async () => {
        getIsSocialLoginFlowMock.mockReturnValue(true);
        fetchAllSecretDataMock.mockResolvedValue([]); // Empty array means no root SRP

        await expect(
          seedlessOnboardingService.syncSeedPhrases(),
        ).rejects.toThrow('No root SRP found');
      });

      it('should import new seed phrases that are not in local state', async () => {
        const mockRootSRP = new Uint8Array([1, 2, 3, 4]);
        const mockOtherSRP1 = new Uint8Array([5, 6, 7, 8]);
        const mockOtherSRP2 = new Uint8Array([9, 10, 11, 12]);
        const mockMnemonic =
          'setup olympic issue mobile velvet surge alcohol burger horse view reopen gentle';

        getIsSocialLoginFlowMock.mockReturnValue(true);
        fetchAllSecretDataMock.mockResolvedValue(
          [mockRootSRP, mockOtherSRP1, mockOtherSRP2].map((srp) => ({
            data: srp,
            type: 'mnemonic',
          })),
        );

        // First SRP exists in local state, second doesn't
        getSecretDataBackupStateMock
          .mockReturnValueOnce({
            hash: 'existing-hash',
            type: 'mnemonic',
          }) // First SRP exists
          .mockReturnValueOnce(null); // Second SRP doesn't exist

        utils.convertEnglishWordlistIndicesToCodepoints.mockReturnValueOnce(
          Buffer.from(mockMnemonic, 'utf8'),
        );

        await seedlessOnboardingService.syncSeedPhrases();

        // Should only import the second SRP (the one that doesn't exist locally)
        expect(importMnemonicToVaultMock).toHaveBeenCalledTimes(1);
        expect(importMnemonicToVaultMock).toHaveBeenCalledWith(mockMnemonic, {
          shouldCreateSocialBackup: false,
          shouldSelectAccount: false,
        });
      });

      it('should not import seed phrases that already exist in local state', async () => {
        const mockRootSRP = new Uint8Array([1, 2, 3, 4]);
        const mockOtherSRP = new Uint8Array([5, 6, 7, 8]);

        getIsSocialLoginFlowMock.mockReturnValue(true);
        fetchAllSecretDataMock.mockResolvedValue(
          [mockRootSRP, mockOtherSRP].map((srp) => ({
            data: srp,
            type: 'mnemonic',
          })),
        );

        // Both SRPs exist in local state
        getSecretDataBackupStateMock.mockReturnValue({
          hash: 'existing-hash',
          type: 'mnemonic',
        });

        await seedlessOnboardingService.syncSeedPhrases();

        // Should not import any SRPs since they all exist locally
        expect(importMnemonicToVaultMock).not.toHaveBeenCalled();
      });

      it('should handle multiple seed phrases that need to be imported', async () => {
        const mockRootSRP = new Uint8Array([1, 2, 3, 4]);
        const mockOtherSRP1 = new Uint8Array([5, 6, 7, 8]);
        const mockOtherSRP2 = new Uint8Array([9, 10, 11, 12]);
        const mockMnemonic1 =
          'debris dizzy just program just float decrease vacant alarm reduce speak stadium';
        const mockMnemonic2 =
          'setup olympic issue mobile velvet surge alcohol burger horse view reopen gentle';

        getIsSocialLoginFlowMock.mockReturnValue(true);
        fetchAllSecretDataMock.mockResolvedValue(
          [mockRootSRP, mockOtherSRP1, mockOtherSRP2].map((srp) => ({
            data: srp,
            type: 'mnemonic',
          })),
        );

        // Both other SRPs don't exist in local state
        getSecretDataBackupStateMock
          .mockReturnValueOnce(null) // First other SRP doesn't exist
          .mockReturnValueOnce(null); // Second other SRP doesn't exist

        function isEqualUint8Array(arr1, arr2) {
          if (arr1.length !== arr2.length) {
            return false;
          }

          return arr1.every((value, index) => value === arr2[index]);
        }

        utils.convertEnglishWordlistIndicesToCodepoints.mockImplementation(
          (wordlistIndices) => {
            if (isEqualUint8Array(wordlistIndices, mockOtherSRP1)) {
              return Buffer.from(mockMnemonic1, 'utf8');
            } else if (isEqualUint8Array(wordlistIndices, mockOtherSRP2)) {
              return Buffer.from(mockMnemonic2, 'utf8');
            }

            return new Uint8Array(0);
          },
        );

        await seedlessOnboardingService.syncSeedPhrases();

        // Should import both SRPs that don't exist locally
        expect(importMnemonicToVaultMock).toHaveBeenCalledTimes(2);
        expect(importMnemonicToVaultMock).toHaveBeenNthCalledWith(
          1,
          mockMnemonic1,
          {
            shouldCreateSocialBackup: false,
            shouldSelectAccount: false,
          },
        );
      });
    });

    describe('#restoreSocialBackupAndGetSeedPhrase', () => {
      const mockPassword = 'test-password';
      const mockMnemonic =
        'debris dizzy just program just float decrease vacant alarm reduce speak stadium';
      const mockEncodedMnemonic = new Uint8Array([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      ]);
      const mockEncodedSeedPhrase = Array.from(
        Buffer.from(mockMnemonic, 'utf8').values(),
      );

      let restoreVaultWithPasswordMock;
      let createNewVaultAndRestoreMock;
      let seedlessOnboardingService;

      beforeEach(async () => {
        // Unlock the keyring controller first
        await metamaskController.legacyBackgroundApiService.createNewVaultAndKeychain(
          'test-password',
        );

        restoreVaultWithPasswordMock = mockMessengerControllerAction(
          metamaskController.seedlessOnboardingController,
          'SeedlessOnboardingController:restoreVaultWithPassword',
        );

        jest.spyOn(utils, 'convertEnglishWordlistIndicesToCodepoints');

        seedlessOnboardingService =
          metamaskController.messengerClientsByName.SeedlessOnboardingService;
        createNewVaultAndRestoreMock = spyOnRootMessengerAction(
          metamaskController.controllerMessenger,
          'LegacyBackgroundApiService:createNewVaultAndRestore',
        );
        jest.spyOn(seedlessOnboardingService, 'restoreSeedPhrasesToVault');
      });

      afterEach(() => {
        jest.clearAllMocks();
      });

      it('should successfully restore social backup and return seed phrase', async () => {
        const mockFirstSecretData = {
          data: mockEncodedMnemonic,
          type: 'mnemonic',
          timestamp: Date.now(),
          version: 1,
          itemId: 'primary-srp-id',
          dataType: 1, // PrimarySrp
        };
        const mockRemainingSecretData = [
          {
            data: new Uint8Array([11, 12, 13, 14]),
            type: 'mnemonic',
            timestamp: Date.now(),
            version: 1,
            itemId: 'imported-srp-id',
            dataType: 2, // ImportedSrp
          },
        ];

        restoreVaultWithPasswordMock.mockResolvedValue([
          mockFirstSecretData,
          ...mockRemainingSecretData,
        ]);

        utils.convertEnglishWordlistIndicesToCodepoints.mockReturnValue(
          Buffer.from(mockMnemonic, 'utf8'),
        );

        const result =
          await seedlessOnboardingService.restoreSocialBackupAndGetSeedPhrase(
            mockPassword,
          );

        expect(restoreVaultWithPasswordMock).toHaveBeenCalledWith({
          password: mockPassword,
        });
        expect(
          utils.convertEnglishWordlistIndicesToCodepoints,
        ).toHaveBeenCalledWith(mockEncodedMnemonic);
        expect(createNewVaultAndRestoreMock).toHaveBeenCalledWith(
          mockPassword,
          mockEncodedSeedPhrase,
        );
        expect(
          seedlessOnboardingService.restoreSeedPhrasesToVault,
        ).toHaveBeenCalledWith(mockRemainingSecretData);
        expect(result).toBe(mockMnemonic);
      });

      it('should handle case when no remaining secret data exists', async () => {
        const mockFirstSecretData = {
          data: mockEncodedMnemonic,
          type: 'mnemonic',
          timestamp: Date.now(),
          version: 1,
          itemId: 'primary-srp-id',
          dataType: 1, // PrimarySrp
        };

        restoreVaultWithPasswordMock.mockResolvedValue([mockFirstSecretData]);

        utils.convertEnglishWordlistIndicesToCodepoints.mockReturnValue(
          Buffer.from(mockMnemonic, 'utf8'),
        );

        const result =
          await seedlessOnboardingService.restoreSocialBackupAndGetSeedPhrase(
            mockPassword,
          );

        expect(createNewVaultAndRestoreMock).toHaveBeenCalledWith(
          mockPassword,
          mockEncodedSeedPhrase,
        );
        expect(
          seedlessOnboardingService.restoreSeedPhrasesToVault,
        ).not.toHaveBeenCalled();
        expect(result).toBe(mockMnemonic);
      });

      it('should handle multiple remaining secret data items', async () => {
        const mockFirstSecretData = {
          data: mockEncodedMnemonic,
          type: 'mnemonic',
          timestamp: Date.now(),
          version: 1,
          itemId: 'primary-srp-id',
          dataType: 1, // PrimarySrp
        };
        const mockRemainingSecretData = [
          {
            data: new Uint8Array([11, 12, 13, 14]),
            type: 'mnemonic',
            timestamp: Date.now(),
            version: 1,
            itemId: 'imported-srp-id-1',
            dataType: 2, // ImportedSrp
          },
          {
            data: new Uint8Array([15, 16, 17, 18]),
            type: 'privateKey',
            timestamp: Date.now(),
            version: 1,
            itemId: 'imported-pk-id',
            dataType: 3, // ImportedPrivateKey
          },
          {
            data: new Uint8Array([19, 20, 21, 22]),
            type: 'mnemonic',
            timestamp: Date.now(),
            version: 1,
            itemId: 'imported-srp-id-2',
            dataType: 2, // ImportedSrp
          },
        ];

        restoreVaultWithPasswordMock.mockResolvedValue([
          mockFirstSecretData,
          ...mockRemainingSecretData,
        ]);

        utils.convertEnglishWordlistIndicesToCodepoints.mockReturnValue(
          Buffer.from(mockMnemonic, 'utf8'),
        );

        const result =
          await seedlessOnboardingService.restoreSocialBackupAndGetSeedPhrase(
            mockPassword,
          );

        expect(
          seedlessOnboardingService.restoreSeedPhrasesToVault,
        ).toHaveBeenCalledWith(mockRemainingSecretData);
        expect(result).toBe(mockMnemonic);
      });

      it('should handle errors from restoreVaultWithPassword', async () => {
        const mockError = new Error('Failed to fetch secret data');
        restoreVaultWithPasswordMock.mockRejectedValue(mockError);

        await expect(
          seedlessOnboardingService.restoreSocialBackupAndGetSeedPhrase(
            mockPassword,
          ),
        ).rejects.toThrow('Failed to fetch secret data');
      });

      it('should handle errors from createNewVaultAndRestore', async () => {
        const mockFirstSecretData = {
          data: mockEncodedMnemonic,
          type: 'mnemonic',
          timestamp: Date.now(),
          version: 1,
          itemId: 'primary-srp-id',
          dataType: 1, // PrimarySrp
        };

        restoreVaultWithPasswordMock.mockResolvedValue([mockFirstSecretData]);

        utils.convertEnglishWordlistIndicesToCodepoints.mockReturnValue(
          Buffer.from(mockMnemonic, 'utf8'),
        );

        const mockError = new Error('Failed to create vault');
        createNewVaultAndRestoreMock.mockRejectedValue(mockError);

        await expect(
          seedlessOnboardingService.restoreSocialBackupAndGetSeedPhrase(
            mockPassword,
          ),
        ).rejects.toThrow('Failed to create vault');
      });

      it('should handle errors from restoreSeedPhrasesToVault', async () => {
        const mockFirstSecretData = {
          data: mockEncodedMnemonic,
          type: 'mnemonic',
          timestamp: Date.now(),
          version: 1,
          itemId: 'primary-srp-id',
          dataType: 1, // PrimarySrp
        };
        const mockRemainingSecretData = [
          {
            data: new Uint8Array([11, 12, 13, 14]),
            type: 'mnemonic',
            timestamp: Date.now(),
            version: 1,
            itemId: 'imported-srp-id',
            dataType: 2, // ImportedSrp
          },
        ];

        restoreVaultWithPasswordMock.mockResolvedValue([
          mockFirstSecretData,
          ...mockRemainingSecretData,
        ]);

        utils.convertEnglishWordlistIndicesToCodepoints.mockReturnValue(
          Buffer.from(mockMnemonic, 'utf8'),
        );

        const mockError = new Error('Failed to restore seed phrases');
        seedlessOnboardingService.restoreSeedPhrasesToVault.mockRejectedValue(
          mockError,
        );

        await expect(
          seedlessOnboardingService.restoreSocialBackupAndGetSeedPhrase(
            mockPassword,
          ),
        ).rejects.toThrow('Failed to restore seed phrases');
      });
    });

    describe('#addNewSeedPhraseBackup', () => {
      it('should call addNewSecretData with ImportedSrp dataType', async () => {
        await metamaskController.legacyBackgroundApiService.createNewVaultAndKeychain(
          'test-password',
        );

        // Mock completedOnboarding to allow migration to run
        jest
          .spyOn(metamaskController.onboardingController, 'state', 'get')
          .mockReturnValue({ completedOnboarding: true });

        // Migrations now run via the messenger action on LBAS's messenger
        // (bound handlers), so replace the SeedlessOnboardingController handler.
        mockMessengerControllerAction(
          metamaskController.seedlessOnboardingController,
          'SeedlessOnboardingController:runMigrations',
        ).mockResolvedValue(false);

        const addNewSecretDataSpy = mockMessengerControllerAction(
          metamaskController.seedlessOnboardingController,
          'SeedlessOnboardingController:addNewSecretData',
        ).mockResolvedValue();

        const mockMnemonic =
          'debris dizzy just program just float decrease vacant alarm reduce speak stadium';
        const mockKeyringId = 'test-keyring-id';

        await metamaskController.messengerClientsByName.SeedlessOnboardingService.addNewSeedPhraseBackup(
          mockMnemonic,
          mockKeyringId,
          true,
        );

        expect(addNewSecretDataSpy).toHaveBeenCalledWith(
          expect.any(Uint8Array),
          2, // EncAccountDataType.ImportedSrp
          {
            keyringId: mockKeyringId,
          },
        );
      });
    });
  });

  describe('MV3 Specific behaviour', () => {
    beforeAll(async () => {
      mockIsManifestV3.mockReturnValue(true);
      globalThis.isFirstTimeProfileLoaded = true;
    });

    beforeEach(async () => {
      jest.spyOn(MetaMaskController.prototype, 'resetStates');
    });

    it('should reset state', () => {
      browserPolyfillMock.storage.session.set.mockReset();

      const metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: cloneDeep(firstTimeState),
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: true,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      expect(metamaskController.resetStates).toHaveBeenCalledTimes(1);
      expect(browserPolyfillMock.storage.session.set).toHaveBeenCalledTimes(1);
      expect(browserPolyfillMock.storage.session.set).toHaveBeenCalledWith({
        isFirstMetaMaskControllerSetup: false,
      });
    });

    it('in mv3, it should not reset states if isFirstMetaMaskControllerSetup is false', () => {
      browserPolyfillMock.storage.session.set.mockReset();

      const metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: cloneDeep(firstTimeState),
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: false,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      expect(metamaskController.resetStates).not.toHaveBeenCalled();
      expect(browserPolyfillMock.storage.session.set).not.toHaveBeenCalled();
    });
  });

  describe('discoverAndCreateAccounts', () => {
    let metamaskController;
    let getMultichainAccountWalletSpy;
    const password = 'what-what-what';

    beforeEach(async () => {
      // Spy before construction so messenger-bound handlers capture the mock.
      getMultichainAccountWalletSpy = jest.spyOn(
        MultichainAccountService.prototype,
        'getMultichainAccountWallet',
      );

      metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: cloneDeep(firstTimeState),
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: true,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      await metamaskController.legacyBackgroundApiService.createNewVaultAndRestore(
        password,
        TEST_SEED,
      );
    });

    afterEach(() => {
      getMultichainAccountWalletSpy.mockRestore();
    });

    it('uses first HD keyring id when none provided and returns counts', async () => {
      const primaryId =
        metamaskController.keyringController.state.keyrings[0].metadata.id;

      const wallet = {
        discoverAccounts: jest
          .fn()
          .mockResolvedValue([
            { type: SolAccountType.DataAccount },
            { type: EthAccountType.Eoa },
          ]),
      };

      getMultichainAccountWalletSpy.mockReturnValue(wallet);

      const result =
        await metamaskController.legacyBackgroundApiService.discoverAndCreateAccounts();

      expect(getMultichainAccountWalletSpy).toHaveBeenCalledWith({
        entropySource: primaryId,
      });
      expect(wallet.discoverAccounts).toHaveBeenCalledTimes(1);
      expect(result).toStrictEqual({ Bitcoin: 0, Solana: 1, Tron: 0 });
    });

    it('passes provided keyring id to wallet getter', async () => {
      const providedId = 'test-keyring-id';

      const wallet = {
        discoverAccounts: jest
          .fn()
          .mockResolvedValue([
            { type: SolAccountType.DataAccount },
            { type: EthAccountType.Eoa },
          ]),
      };

      getMultichainAccountWalletSpy.mockReturnValue(wallet);

      const result =
        await metamaskController.legacyBackgroundApiService.discoverAndCreateAccounts(
          providedId,
        );

      expect(getMultichainAccountWalletSpy).toHaveBeenCalledWith({
        entropySource: providedId,
      });

      expect(result).toStrictEqual({ Bitcoin: 0, Solana: 1, Tron: 0 });
    });

    it('returns zero counts and warns when no HD keyring can be derived (no keyring id provided or HD keyring found)', async () => {
      mockMessengerControllerAction(
        metamaskController.keyringController,
        'KeyringController:getState',
        () => ({ keyrings: [] }),
      );

      const warnSpy = jest.spyOn(log, 'warn');

      const result =
        await metamaskController.legacyBackgroundApiService.discoverAndCreateAccounts();

      expect(result).toStrictEqual({ Bitcoin: 0, Solana: 0, Tron: 0 });
      expect(warnSpy).toHaveBeenCalledWith(
        'Failed to add accounts with balance. Error: No keyring id to discover accounts for',
      );

      warnSpy.mockRestore();
    });

    it('returns zero counts on discovery error', async () => {
      const wallet = {
        discoverAccounts: jest.fn().mockRejectedValue(new Error('boom')),
      };

      getMultichainAccountWalletSpy.mockReturnValue(wallet);

      const warnSpy = jest.spyOn(log, 'warn');

      const result =
        await metamaskController.legacyBackgroundApiService.discoverAndCreateAccounts();
      expect(result).toStrictEqual({ Bitcoin: 0, Solana: 0, Tron: 0 });
      expect(warnSpy).toHaveBeenCalledWith(
        'Failed to add accounts with balance. Error: boom',
      );

      warnSpy.mockRestore();
    });

    it('emits a backdated Discover Accounts span when accounts were discovered', async () => {
      trace.mockClear();
      endTrace.mockClear();

      const wallet = {
        discoverAccounts: jest
          .fn()
          .mockResolvedValue([{ type: SolAccountType.DataAccount }]),
      };

      getMultichainAccountWalletSpy.mockReturnValue(wallet);

      await metamaskController.legacyBackgroundApiService.discoverAndCreateAccounts(
        'test-keyring-id',
      );

      expect(trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.DiscoverAccounts,
          startTime: expect.any(Number),
        }),
      );
      expect(endTrace).toHaveBeenCalledWith({
        name: TraceName.DiscoverAccounts,
      });
    });

    it('does not emit a Discover Accounts span when nothing was discovered', async () => {
      trace.mockClear();
      endTrace.mockClear();

      const wallet = {
        discoverAccounts: jest.fn().mockResolvedValue([]),
      };

      getMultichainAccountWalletSpy.mockReturnValue(wallet);

      const result =
        await metamaskController.legacyBackgroundApiService.discoverAndCreateAccounts(
          'test-keyring-id',
        );

      expect(result).toStrictEqual({ Bitcoin: 0, Solana: 0, Tron: 0 });
      expect(trace).not.toHaveBeenCalled();
      expect(endTrace).not.toHaveBeenCalled();
    });
  });

  describe('OnboardingController:stateChange subscription', () => {
    let metamaskController;
    let messengerCallSpy;
    const password = 'pw';

    async function publishOnboardingState(state) {
      metamaskController.controllerMessenger.publish(
        'OnboardingController:stateChange',
        state,
        getMockPatches(),
      );
      await flushPromises();
    }

    beforeEach(async () => {
      metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: cloneDeep(firstTimeState),
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: true,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      const realCall = metamaskController.controllerMessenger.call.bind(
        metamaskController.controllerMessenger,
      );
      messengerCallSpy = jest
        .spyOn(metamaskController.controllerMessenger, 'call')
        .mockImplementation((actionType, ...args) => {
          if (
            actionType ===
            'LegacyBackgroundApiService:discoverAndCreateAccounts'
          ) {
            return Promise.resolve({});
          }
          return realCall(actionType, ...args);
        });

      jest
        .spyOn(metamaskController, 'postOnboardingInitialization')
        .mockImplementation(noop);
      jest
        .spyOn(metamaskController, 'triggerNetworkrequests')
        .mockImplementation(noop);

      await metamaskController.legacyBackgroundApiService.createNewVaultAndRestore(
        password,
        TEST_SEED,
      );
    });

    it('calls discoverAndCreateAccounts for each HD keyring when firstTimeFlowType is socialImport', async () => {
      const syncMock = jest
        .spyOn(
          metamaskController.accountTreeController,
          'syncWithUserStorageAtLeastOnce',
        )
        .mockResolvedValue(undefined);

      // prev=false
      await publishOnboardingState({
        completedOnboarding: false,
        firstTimeFlowType: FirstTimeFlowType.socialImport,
      });
      // curr=true
      await publishOnboardingState({
        completedOnboarding: true,
        firstTimeFlowType: FirstTimeFlowType.socialImport,
      });

      // Allow async subscription handler to run
      await new Promise((resolve) => setImmediate(resolve));

      const { keyrings } = metamaskController.keyringController.state;
      const hdIds = keyrings
        .filter((keyring) => keyring.type === 'HD Key Tree')
        .map((keyring) => keyring.metadata.id);

      expect(syncMock).toHaveBeenCalledTimes(1);
      const discoverCalls = messengerCallSpy.mock.calls.filter(
        ([actionType]) =>
          actionType === 'LegacyBackgroundApiService:discoverAndCreateAccounts',
      );
      expect(discoverCalls).toHaveLength(hdIds.length);
      hdIds.forEach((id) => {
        expect(discoverCalls).toContainEqual([
          'LegacyBackgroundApiService:discoverAndCreateAccounts',
          id,
        ]);
      });
    });

    it('calls discoverAndCreateAccounts when firstTimeFlowType is not socialImport', async () => {
      const syncMock = jest
        .spyOn(
          metamaskController.accountTreeController,
          'syncWithUserStorageAtLeastOnce',
        )
        .mockResolvedValue(undefined);

      await publishOnboardingState({
        completedOnboarding: false,
        firstTimeFlowType: FirstTimeFlowType.create,
      });

      await publishOnboardingState({
        completedOnboarding: true,
        firstTimeFlowType: FirstTimeFlowType.create,
      });

      // Allow async subscription handler to run
      await new Promise((resolve) => setImmediate(resolve));

      expect(syncMock).toHaveBeenCalledTimes(1);
      const discoverCalls = messengerCallSpy.mock.calls.filter(
        ([actionType]) =>
          actionType === 'LegacyBackgroundApiService:discoverAndCreateAccounts',
      );
      expect(discoverCalls).toHaveLength(1);
    });

    describe('BridgeStatusController:destinationTransactionCompleted', () => {
      const evmAssetId = 'eip155:1/slip44:60';
      const nonEvmAssetId =
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501';

      function publishBridgeCompletion(assetId) {
        metamaskController.controllerMessenger.publish(
          'BridgeStatusController:destinationTransactionCompleted',
          assetId,
        );
      }

      it('refreshes EVM token assets for the selected account', async () => {
        const getAssets = jest
          .spyOn(metamaskController.assetsController, 'getAssets')
          .mockResolvedValue({});

        publishBridgeCompletion(evmAssetId);
        await flushPromises();

        expect(getAssets).toHaveBeenCalledTimes(1);
        expect(getAssets).toHaveBeenCalledWith(
          [metamaskController.accountsController.getSelectedAccount()],
          {
            chainIds: ['eip155:1'],
            assetTypes: ['token', 'metadata'],
            forceUpdate: true,
          },
        );
      });

      it('skips the refresh for a non-EVM destination', async () => {
        const getAssets = jest
          .spyOn(metamaskController.assetsController, 'getAssets')
          .mockResolvedValue({});

        publishBridgeCompletion(nonEvmAssetId);
        await flushPromises();

        expect(getAssets).not.toHaveBeenCalled();
      });

      it('skips the refresh when the assets controller is missing', async () => {
        const getAssets = jest
          .spyOn(metamaskController.assetsController, 'getAssets')
          .mockResolvedValue({});
        metamaskController.assetsController = undefined;

        publishBridgeCompletion(evmAssetId);
        await flushPromises();

        expect(getAssets).not.toHaveBeenCalled();
      });

      it('skips the refresh when no account is selected', async () => {
        jest
          .spyOn(metamaskController.accountsController, 'getSelectedAccount')
          .mockReturnValue(undefined);
        const getAssets = jest
          .spyOn(metamaskController.assetsController, 'getAssets')
          .mockResolvedValue({});

        publishBridgeCompletion(evmAssetId);
        await flushPromises();

        expect(getAssets).not.toHaveBeenCalled();
      });

      it('logs an error when the bridge asset refresh fails', async () => {
        const error = new Error('bridge refresh failed');
        jest
          .spyOn(metamaskController.assetsController, 'getAssets')
          .mockRejectedValue(error);
        const logError = jest
          .spyOn(log, 'error')
          .mockImplementation(() => undefined);

        try {
          publishBridgeCompletion(evmAssetId);
          await flushPromises();

          expect(logError).toHaveBeenCalledWith(
            'Error refreshing assets after bridge',
            { err: error },
          );
        } finally {
          logError.mockRestore();
        }
      });
    });
  });

  describe('selectedAccountGroupChange subscription for wallet_sessionChanged', () => {
    let metamaskController;

    beforeEach(() => {
      metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: cloneDeep(firstTimeState),
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: true,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });
    });

    it('notifies wallet_sessionChanged for each authorized origin', () => {
      jest.useFakeTimers();

      const authA = {
        requiredScopes: {},
        optionalScopes: {},
        sessionProperties: {},
      };
      const authB = {
        requiredScopes: {},
        optionalScopes: {},
        sessionProperties: {},
      };

      jest.mocked(getAuthorizedScopesByOrigin).mockReturnValue(
        new Map([
          ['https://a.example', authA],
          ['https://b.example', authB],
        ]),
      );
      jest
        .spyOn(metamaskController, '_notifyAuthorizationChange')
        .mockImplementation(() => undefined);

      metamaskController.controllerMessenger.publish(
        'AccountTreeController:selectedAccountGroupChange',
        'group-1',
      );
      // TODO: Remove this setTimeout once https://github.com/MetaMask/core/pull/8261 is released
      jest.advanceTimersByTime(1000);

      expect(
        metamaskController._notifyAuthorizationChange,
      ).toHaveBeenCalledWith('https://a.example', authA);
      expect(
        metamaskController._notifyAuthorizationChange,
      ).toHaveBeenCalledWith('https://b.example', authB);
      expect(
        metamaskController._notifyAuthorizationChange,
      ).toHaveBeenCalledTimes(2);

      jest.useRealTimers();
    });
  });

  describe('selectedAccountGroupChange subscription for Solana', () => {
    let metamaskController;

    const mockOrigin = 'https://test-dapp.com';
    const mockSolanaAddress = '7ThGuS6a4KmX2rMFhqeCPHrRmmYEF7XoimGG53171xJa';
    const mockSolanaAccount = createMockInternalAccount({
      type: SolAccountType.DataAccount,
      address: mockSolanaAddress,
      name: 'Solana Account 1',
    });
    const mockEvmAccount = createMockInternalAccount({
      type: EthAccountType.Eoa,
      address: '0x742d35Cc6634C0532925a3b8D69b5b7f6Bb5b0bF',
      name: 'EVM Account 1',
    });

    const setupMocks = ({
      account = mockSolanaAccount,
      hasNotifications = true,
      hasPermittedAccounts = true,
    } = {}) => {
      jest
        .spyOn(
          metamaskController.accountTreeController,
          'getAccountsFromSelectedAccountGroup',
        )
        .mockReturnValue([account]);

      jest
        .mocked(getOriginsWithSessionProperty)
        .mockReturnValue(hasNotifications ? { [mockOrigin]: true } : {});

      const mockSolanaAccounts = hasPermittedAccounts
        ? new Map([
            [mockOrigin, [`${MultichainNetworks.SOLANA}:${mockSolanaAddress}`]],
          ])
        : new Map();

      jest
        .mocked(getPermittedAccountsForScopesByOrigin)
        .mockReturnValue(mockSolanaAccounts);

      jest.mocked(parseCaipAccountId).mockReturnValue({
        address: mockSolanaAddress,
      });

      const mockPermissionState = new Map();
      if (hasNotifications) {
        mockPermissionState.set(mockOrigin, {
          sessionProperties: {
            [KnownSessionProperties.SolanaAccountChangedNotifications]: true,
          },
        });
      }
      jest
        .spyOn(metamaskController.permissionController, 'state', 'get')
        .mockReturnValue(mockPermissionState);
    };

    const triggerSubscription = () => {
      metamaskController.controllerMessenger.publish(
        'AccountTreeController:selectedAccountGroupChange',
      );
    };

    beforeEach(async () => {
      metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: cloneDeep(firstTimeState),
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: true,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      jest
        .spyOn(metamaskController, '_notifyMultichainAccountChange')
        .mockImplementation(() => undefined);
    });

    it('notifies Solana account change when selected account group changes', async () => {
      setupMocks();
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).toHaveBeenCalledWith(
        mockOrigin,
        [mockSolanaAddress],
        MultichainNetworks.SOLANA,
      );
    });

    it('does not notify when account is not a Solana DataAccount', async () => {
      setupMocks({ account: mockEvmAccount });
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });

    it('does not notify when account address has not changed', async () => {
      setupMocks();

      // First call to set the lastSelectedSolanaAccountAddress
      triggerSubscription();

      // Reset the mock to check the second call
      jest.clearAllMocks();

      // Second call with same address should not trigger notification
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });

    it('does not notify when no origins have Solana account change notifications enabled', async () => {
      setupMocks({ hasNotifications: false, hasPermittedAccounts: false });
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });

    it('does not notify when no account is returned from selected account group', async () => {
      jest
        .spyOn(
          metamaskController.accountTreeController,
          'getAccountsFromSelectedAccountGroup',
        )
        .mockReturnValue([]);

      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });
  });

  describe('selectedAccountGroupChange subscription for Tron', () => {
    let metamaskController;

    const mockOrigin = 'https://test-dapp.com';
    const mockTronAddress = 'TYThGuS6a4KmX2rMFhqeCPHrRmmYEF7Xoi';
    const mockTronAccount = createMockInternalAccount({
      type: TrxAccountType.Eoa,
      address: mockTronAddress,
      name: 'Tron Account 1',
    });
    const mockEvmAccount = createMockInternalAccount({
      type: EthAccountType.Eoa,
      address: '0x742d35Cc6634C0532925a3b8D69b5b7f6Bb5b0bF',
      name: 'EVM Account 1',
    });

    const setupMocks = ({
      account = mockTronAccount,
      hasNotifications = true,
      hasPermittedAccounts = true,
    } = {}) => {
      jest
        .spyOn(
          metamaskController.accountTreeController,
          'getAccountsFromSelectedAccountGroup',
        )
        .mockReturnValue([account]);

      jest
        .mocked(getOriginsWithSessionProperty)
        .mockReturnValue(hasNotifications ? { [mockOrigin]: true } : {});

      const mockTronAccounts = hasPermittedAccounts
        ? new Map([
            [mockOrigin, [`${MultichainNetworks.TRON}:${mockTronAddress}`]],
          ])
        : new Map();

      jest
        .mocked(getPermittedAccountsForScopesByOrigin)
        .mockReturnValue(mockTronAccounts);

      jest.mocked(parseCaipAccountId).mockReturnValue({
        address: mockTronAddress,
      });

      const mockPermissionState = new Map();
      if (hasNotifications) {
        mockPermissionState.set(mockOrigin, {
          sessionProperties: {
            [KnownSessionProperties.TronAccountChangedNotifications]: true,
          },
        });
      }
      jest
        .spyOn(metamaskController.permissionController, 'state', 'get')
        .mockReturnValue(mockPermissionState);
    };

    const triggerSubscription = () => {
      metamaskController.controllerMessenger.publish(
        'AccountTreeController:selectedAccountGroupChange',
      );
    };

    beforeEach(async () => {
      metamaskController = new MetaMaskController({
        showUserConfirmation: noop,
        encryptor: mockEncryptor,
        initState: cloneDeep(firstTimeState),
        initLangCode: 'en_US',
        platform: {
          showTransactionNotification: () => undefined,
          getVersion: () => 'foo',
          switchToAnotherURL: jest.fn(),
        },
        browser: browserPolyfillMock,
        getRequestAccountTabIds: () => ({}),
        getOpenMetamaskTabsIds: () => ({}),
        notificationManager: {
          closePopup: jest.fn(),
          markAsAutomaticallyClosed: jest.fn(),
        },
        infuraProjectId: 'foo',
        isFirstMetaMaskControllerSetup: true,
        cronjobControllerStorageManager:
          createMockCronjobControllerStorageManager(),
        controllerMessenger: new Messenger({
          namespace: MOCK_ANY_NAMESPACE,
        }),
      });

      jest
        .spyOn(metamaskController, '_notifyMultichainAccountChange')
        .mockImplementation(() => undefined);
    });

    it('notifies Tron account change when selected account group changes', async () => {
      setupMocks();
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).toHaveBeenCalledWith(
        mockOrigin,
        [mockTronAddress],
        MultichainNetworks.TRON,
      );
    });

    it('does not notify when account is not a Tron DataAccount', async () => {
      setupMocks({ account: mockEvmAccount });
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });

    it('should not notify when account address has not changed', async () => {
      setupMocks();

      // First call to set the lastSelectedTronAccountAddress
      triggerSubscription();

      // Reset the mock to check the second call
      jest.clearAllMocks();

      // Second call with same address should not trigger notification
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });

    it('does not notify when no origins have Tron account change notifications enabled', async () => {
      setupMocks({ hasNotifications: false, hasPermittedAccounts: false });
      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });

    it('does not notify when no account is returned from selected account group', async () => {
      jest
        .spyOn(
          metamaskController.accountTreeController,
          'getAccountsFromSelectedAccountGroup',
        )
        .mockReturnValue([]);

      triggerSubscription();

      expect(
        metamaskController._notifyMultichainAccountChange,
      ).not.toHaveBeenCalled();
    });
  });
});
