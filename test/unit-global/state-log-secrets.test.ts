import defaultMockState from '../data/mock-state.json';
import { sanitizeUIState } from '../../app/scripts/lib/state-utils';
import * as metamaskBaseSelectors from '../../ui/ducks/metamask/base-selectors';
import * as selectors from '../../ui/selectors';
import { launchMetamaskUi } from '../../ui';

jest.mock('../../shared/lib/i18n', () => ({
  fetchLocale: jest.fn(() => ({})),
  loadRelativeTimeFormatLocaleData: jest.fn(),
}));

jest.mock('webextension-polyfill', () => ({
  runtime: {
    getPlatformInfo: jest
      .fn()
      .mockResolvedValue({ os: 'linux', arch: 'x86-64' }),
    sendMessage: jest.fn(() => Promise.resolve()),
    onMessage: { addListener: jest.fn(), removeListener: jest.fn() },
  },
}));

jest.mock('react-dom/client', () => ({
  createRoot: jest.fn(() => ({ render: jest.fn() })),
}));

jest.mock('../../ui/pages', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: () => null,
  router: {},
}));

jest.mock('../../ui/pages/confirmations/confirmation-performance');
jest.mock('../../ui/pages/home/home-performance');
jest.mock('../../ui/pages/unlock-page/unlock-performance');
jest.mock('../../ui/helpers/utils/web-vitals');
jest.mock('../../ui/helpers/utils/tags', () => ({
  getStartupTraceTags: () => ({}),
}));

jest.mock('../../ui/selectors', () => ({
  ...jest.requireActual('../../ui/selectors'),
  getNetworkToAutomaticallySwitchTo: jest.fn(),
}));

jest.mock('../../ui/ducks/metamask/base-selectors', () => ({
  ...jest.requireActual('../../ui/ducks/metamask/base-selectors'),
  getIsUnlocked: jest.fn(),
}));

type StateLogWindow = Window & {
  stateHooks?: Record<string, unknown>;
  logStateString: () => Promise<string>;
};

/**
 * For each controller state field that holds a secret, builds the field the
 * way its controller keeps it, with the given secret inside.
 */
const SECRET_FIELDS: Record<string, (secret: string) => unknown> = {
  accessToken: (secret) => secret,
  refreshToken: (secret) => secret,
  revokeToken: (secret) => secret,
  metadataAccessToken: (secret) => secret,
  vaultEncryptionKey: (secret) => secret,
  vaultEncryptionSalt: (secret) => secret,
  encryptedKeyringEncryptionKey: (secret) => secret,
  encryptedSeedlessEncryptionKey: (secret) => secret,
  encryptionKey: (secret) => secret,
  encryptionSalt: (secret) => secret,
  vault: (secret) => secret,
  socialLoginEmail: (secret) => secret,
  nodeAuthTokens: (secret) => [
    { authToken: secret, nodeIndex: 1, nodePubKey: 'public-key' },
  ],
  pendingToBeRevokedTokens: (secret) => [
    { refreshToken: secret, revokeToken: secret },
  ],
  srpSessionData: (secret) => ({
    'entropy-source': {
      token: { accessToken: secret, expiresIn: 3600 },
      profile: { profileId: 'profile-id' },
    },
  }),
  socialBackupsMetadata: (secret) => [{ id: 'backup-id', hash: secret }],
  rewardsSubscriptionTokens: (secret) => ({ 'subscription-id': secret }),
};

describe('state log', () => {
  const stateLogWindow = window as unknown as StateLogWindow;

  beforeEach(() => {
    jest.spyOn(global.platform, 'getVersion').mockReturnValue('1.0.0');
    jest
      .mocked(selectors.getNetworkToAutomaticallySwitchTo)
      .mockReturnValue(undefined);
    jest.mocked(metamaskBaseSelectors.getIsUnlocked).mockReturnValue(false);
    stateLogWindow.stateHooks = {};
  });

  afterEach(() => {
    delete stateLogWindow.stateHooks;
  });

  // Starts the UI with the background state sanitized as the background sends
  // it, and returns the state log a user would download.
  const getStateLog = async (backgroundState: Record<string, unknown>) => {
    await launchMetamaskUi({
      activeTab: {},
      container: document.createElement('div'),
      backgroundConnection: { startSendingPatches: jest.fn() },
      traceContext: undefined,
      initialState: sanitizeUIState({
        ...defaultMockState.metamask,
        currentLocale: 'en',
        logs: {},
        ...backgroundState,
      }),
    });
    return stateLogWindow.logStateString();
  };

  it('contains the rest of the wallet state', async () => {
    const stateLog = await getStateLog({});

    expect(stateLog).toContain('completedOnboarding');
  });

  for (const [field, buildField] of Object.entries(SECRET_FIELDS)) {
    it(`does not contain a secret held in ${field}`, async () => {
      const secret = `secret-value-of-${field}@example.test`;

      const stateLog = await getStateLog({ [field]: buildField(secret) });

      expect(stateLog).not.toContain(secret);
    });
  }
});
