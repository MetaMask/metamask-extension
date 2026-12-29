/**
 * @jest-environment node
 */
import { Duplex } from 'stream';
import { MOCK_ANY_NAMESPACE, Messenger } from '@metamask/messenger';
import { SubjectType } from '@metamask/permission-controller';
import fc from 'fast-check';
import browser from 'webextension-polyfill';
import MetaMaskController from '../../app/scripts/metamask-controller';
import mockEncryptor from '../lib/mock-encryptor';
import { flushPromises } from '../lib/timer-helpers';

jest.mock(
  '../../app/scripts/messenger-client-init/perps-controller-init',
  () => ({
    PerpsControllerInit: jest.fn().mockReturnValue({
      messengerClient: { state: {}, name: 'PerpsController' },
      api: {},
    }),
  }),
);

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

const NUM_RUNS = 100;
const ORIGINS = ['https://dapp.example', 'https://other.example'] as const;
const TAB_IDS = [1, 2] as const;
// The controller's `apiType` for each kind of connection it registers.
const API_TYPES = { caip: 'caip-multichain', eip1193: 'eip-1193' } as const;

type Api = keyof typeof API_TYPES;

type Address = { origin: string; tabId: number };

type Step =
  | ({ kind: 'open'; api: Api } & Address)
  | { kind: 'close'; pick: number }
  | ({
      kind: 'notify';
      channel: 'multichain' | 'eip1193' | 'config';
    } & Address);

type Connection = Address & {
  api: Api;
  stream: Duplex;
  received: unknown[];
  listeners: unknown[];
};

const address = {
  origin: fc.constantFrom(...ORIGINS),
  tabId: fc.constantFrom(...TAB_IDS),
};

const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('open' as const),
      api: fc.constantFrom('caip' as const, 'eip1193' as const),
      ...address,
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant('close' as const),
      pick: fc.nat(),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant('notify' as const),
      channel: fc.constantFrom(
        'multichain' as const,
        'eip1193' as const,
        'config' as const,
      ),
      ...address,
    }),
  },
);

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

// Shared emitters hold listeners for open connections only, and a notification
// reaches exactly the open connections it is addressed to.
describe('MetaMaskController dapp connection teardown', () => {
  let controller: ReturnType<typeof createController>;

  beforeAll(() => {
    controller = createController();
  });

  const sharedListeners = (): unknown[] =>
    [
      controller.multichainSubscriptionManager,
      controller.publicConfigStore,
    ].flatMap((emitter) =>
      emitter
        .eventNames()
        .flatMap((event: string | symbol) => emitter.rawListeners(event)),
    );

  const listenerIds = new Map<unknown, number>();
  const labelled = (listeners: unknown[]) =>
    listeners
      .map((listener) => {
        const id = listenerIds.get(listener) ?? listenerIds.size;
        listenerIds.set(listener, id);
        return `listener ${id}`;
      })
      .sort();

  const registrations = (): string[] =>
    Object.entries(
      controller.connections as Record<
        string,
        Record<string, { apiType: string }>
      >,
    )
      .flatMap(([origin, byId]) =>
        Object.values(byId).map(({ apiType }) => `${apiType} ${origin}`),
      )
      .sort();

  async function open(
    api: Api,
    { origin, tabId }: Address,
  ): Promise<Connection> {
    const before = new Set(sharedListeners());
    const received: unknown[] = [];
    const stream = new Duplex({
      objectMode: true,
      read: noop,
      write: (message, _encoding, callback) => {
        received.push(message);
        callback();
      },
    });
    const options = {
      connectionStream: stream,
      sender: { url: origin, tab: { id: tabId } },
      subjectType: SubjectType.Website,
    };
    if (api === 'caip') {
      controller.setupUntrustedCommunicationCaip(options);
    } else {
      controller.setupUntrustedCommunicationEip1193(options);
    }
    await flushPromises();
    const listeners = sharedListeners().filter(
      (listener) => !before.has(listener),
    );
    return { api, origin, tabId, stream, received, listeners };
  }

  async function close({ stream }: Connection) {
    stream.destroy();
    await flushPromises();
  }

  function send(
    channel: 'multichain' | 'eip1193' | 'config',
    { origin, tabId }: Address,
    marker: string,
  ) {
    const payload = { method: marker, params: {} };
    if (channel === 'multichain') {
      controller.multichainSubscriptionManager.emit(
        'notification',
        origin,
        tabId,
        payload,
      );
    } else if (channel === 'eip1193') {
      controller.notifyConnections(origin, payload, API_TYPES.eip1193);
    } else {
      controller.publicConfigStore.putState({ marker });
    }
  }

  const isAddressed = (
    connection: Connection,
    channel: 'multichain' | 'eip1193' | 'config',
    { origin, tabId }: Address,
  ) => {
    if (channel === 'multichain') {
      return (
        connection.api === 'caip' &&
        connection.origin === origin &&
        connection.tabId === tabId
      );
    }
    return (
      connection.api === 'eip1193' &&
      (channel === 'config' || connection.origin === origin)
    );
  };

  it('keeps one notification or config listener per open connection', async () => {
    // Proof that the generated sequences reach the cases the property is about.
    const reached = {
      caipClosedBesideAnother: 0,
      eip1193ClosedBesideAnother: 0,
      multichainDelivered: 0,
      eip1193Delivered: 0,
      configDelivered: 0,
    };
    let markers = 0;

    await fc.assert(
      fc.asyncProperty(
        fc.array(step, { minLength: 1, maxLength: 20, size: 'max' }),
        async (steps) => {
          const listenersBefore = sharedListeners();
          const registrationsBefore = registrations();
          const connections: Connection[] = [];

          const expectOnlyOpenConnectionsListening = () => {
            expect(labelled(sharedListeners())).toStrictEqual(
              labelled([
                ...listenersBefore,
                ...connections.flatMap(({ listeners }) => listeners),
              ]),
            );
            expect(registrations()).toStrictEqual(
              [
                ...registrationsBefore,
                ...connections.map(
                  ({ api, origin }) => `${API_TYPES[api]} ${origin}`,
                ),
              ].sort(),
            );
          };

          const closeAt = async (index: number) => {
            const [connection] = connections.splice(index, 1);
            if (connections.some(({ api }) => api === connection.api)) {
              reached[`${connection.api}ClosedBesideAnother`] += 1;
            }
            await close(connection);
            expectOnlyOpenConnectionsListening();
          };

          try {
            for (const next of steps) {
              if (next.kind === 'open') {
                const connection = await open(next.api, next);
                connections.push(connection);
                // One on an inspected emitter per connection: `notification` for
                // CAIP, config for EIP-1193.
                expect(connection.listeners).toHaveLength(1);
                expectOnlyOpenConnectionsListening();
              } else if (next.kind === 'close') {
                if (connections.length > 0) {
                  await closeAt(next.pick % connections.length);
                }
              } else {
                markers += 1;
                const marker = `<marker-${markers}>`;
                const seen = connections.map(({ received }) => received.length);
                send(next.channel, next, marker);
                await flushPromises();
                const delivered = connections.map(({ received }, index) =>
                  JSON.stringify(received.slice(seen[index])).includes(marker),
                );
                expect(delivered).toStrictEqual(
                  connections.map((connection) =>
                    isAddressed(connection, next.channel, next),
                  ),
                );
                if (delivered.includes(true)) {
                  reached[`${next.channel}Delivered`] += 1;
                }
              }
            }

            while (connections.length > 0) {
              await closeAt(0);
            }
          } finally {
            await Promise.all(connections.map(close));
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );

    for (const count of Object.values(reached)) {
      expect(count).toBeGreaterThan(0);
    }
  });
});
