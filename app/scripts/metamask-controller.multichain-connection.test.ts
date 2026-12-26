/**
 * @jest-environment node
 */
// An open CAIP multichain connection holds one `notification` listener on
// `multichainSubscriptionManager`. Tearing the connection down releases that
// listener and leaves every other open connection's listener delivering.
import { Duplex } from 'stream';
import { MOCK_ANY_NAMESPACE, Messenger } from '@metamask/messenger';
import { SubjectType } from '@metamask/permission-controller';
import browser from 'webextension-polyfill';
import mockEncryptor from '../../test/lib/mock-encryptor';
import { flushPromises } from '../../test/lib/timer-helpers';
import MetaMaskController from './metamask-controller';

jest.mock('./messenger-client-init/perps-controller-init', () => ({
  PerpsControllerInit: jest.fn().mockReturnValue({
    messengerClient: { state: {}, name: 'PerpsController' },
    api: {},
  }),
}));

jest.mock('webextension-polyfill', () => ({
  runtime: {
    id: 'fake-extension-id',
    onInstalled: { addListener: jest.fn() },
    onMessageExternal: { addListener: jest.fn() },
    getPlatformInfo: jest.fn().mockResolvedValue({ os: 'mac' }),
    setUninstallURL: jest.fn(),
  },
  storage: {
    local: {
      get: jest.fn().mockResolvedValue({}),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
    },
  },
}));

const ORIGIN = 'https://dapp.example';

const noop = () => undefined;

function createController() {
  return new MetaMaskController({
    showUserConfirmation: noop,
    encryptor: mockEncryptor,
    initLangCode: 'en_US',
    platform: {
      showTransactionNotification: noop,
      getVersion: () => 'foo',
    },
    browser,
    getRequestAccountTabIds: () => ({}),
    getOpenMetamaskTabsIds: () => ({}),
    notificationManager: {
      closePopup: jest.fn(),
      markAsAutomaticallyClosed: jest.fn(),
    },
    infuraProjectId: 'foo',
    cronjobControllerStorageManager: {
      init: noop,
      getInitialState: noop,
      set: noop,
    },
    controllerMessenger: new Messenger({ namespace: MOCK_ANY_NAMESPACE }),
  });
}

describe('MetaMaskController multichain connection teardown', () => {
  let controller: ReturnType<typeof createController>;

  const listenerCount = () =>
    controller.multichainSubscriptionManager.listenerCount('notification');

  function connect(tabId: number) {
    const received: unknown[] = [];
    const stream = new Duplex({
      objectMode: true,
      read: noop,
      write: (message, _encoding, callback) => {
        received.push(message);
        callback();
      },
    });
    controller.setupUntrustedCommunicationCaip({
      connectionStream: stream,
      sender: { url: ORIGIN, tab: { id: tabId } },
      subjectType: SubjectType.Website,
    });
    return { received, stream };
  }

  async function disconnect({ stream }: { stream: Duplex }) {
    stream.destroy();
    await flushPromises();
  }

  beforeEach(() => {
    controller = createController();
  });

  it("releases the closed connection's listener and keeps delivering to the open one", async () => {
    const initialCount = listenerCount();
    const closed = connect(1);
    const open = connect(2);
    expect(listenerCount()).toBe(initialCount + 2);

    await disconnect(closed);

    expect(listenerCount()).toBe(initialCount + 1);
    const notification = { method: 'wallet_notify', params: {} };
    controller.multichainSubscriptionManager.emit(
      'notification',
      ORIGIN,
      2,
      notification,
    );
    await flushPromises();
    expect(open.received).toStrictEqual([notification]);

    await disconnect(open);
    expect(listenerCount()).toBe(initialCount);
  });

  it('holds no listener from earlier connections after repeated reconnects', async () => {
    const initialCount = listenerCount();

    for (let attempt = 0; attempt < 3; attempt++) {
      await disconnect(connect(1));
    }

    expect(listenerCount()).toBe(initialCount);
  });
});
