import {
  AccountProviderWrapper,
  MultichainAccountService,
  MultichainAccountServiceMessenger,
} from '@metamask/multichain-account-service';
import {
  ActionConstraint,
  MOCK_ANY_NAMESPACE,
  Messenger,
  MockAnyNamespace,
} from '@metamask/messenger';
import { RemoteFeatureFlagControllerGetStateAction } from '@metamask/remote-feature-flag-controller';
import { buildControllerInitRequestMock } from '../test/utils';
import { MessengerClientInitRequest } from '../types';
import {
  getMultichainAccountServiceInitMessenger,
  getMultichainAccountServiceMessenger,
  MultichainAccountServiceInitMessenger,
} from '../messengers/accounts';
import { PreferencesControllerGetStateAction } from '../../controllers/preferences-controller';
import { trace } from '../../../../shared/lib/trace';
import { MultichainAccountServiceInit } from './multichain-account-service-init';

jest.mock('@metamask/multichain-account-service');
jest.mock('../../../../shared/lib/trace', () => ({
  ...jest.requireActual('../../../../shared/lib/trace'),
  trace: jest.fn((_request, fn) => fn?.()),
}));

const PREFERENCES_STATE = { useExternalServices: false };

function buildInitRequestMock(
  remoteFeatureFlags: Record<string, unknown> = {},
): jest.Mocked<
  MessengerClientInitRequest<
    MultichainAccountServiceMessenger,
    MultichainAccountServiceInitMessenger
  >
> {
  const baseControllerMessenger = new Messenger<
    MockAnyNamespace,
    | PreferencesControllerGetStateAction
    | RemoteFeatureFlagControllerGetStateAction
    | ActionConstraint,
    never
  >({ namespace: MOCK_ANY_NAMESPACE });

  baseControllerMessenger.registerActionHandler(
    'PreferencesController:getState',
    jest.fn().mockReturnValue(PREFERENCES_STATE),
  );

  baseControllerMessenger.registerActionHandler(
    'RemoteFeatureFlagController:getState',
    jest.fn().mockReturnValue({ remoteFeatureFlags }),
  );

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getMultichainAccountServiceMessenger(
      baseControllerMessenger,
    ),
    initMessenger: getMultichainAccountServiceInitMessenger(
      baseControllerMessenger,
    ),
  };
}

describe('MultichainAccountServiceInit', () => {
  const multichainAccountServiceClassMock = jest.mocked(
    MultichainAccountService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('return value', () => {
    it('returns controller as MultichainAccountService instance', () => {
      const requestMock = buildInitRequestMock();
      const result = MultichainAccountServiceInit(requestMock);

      expect(result.messengerClient).toBeInstanceOf(MultichainAccountService);
    });

    it('returns null memStateKey and persistedStateKey', () => {
      const requestMock = buildInitRequestMock();
      const result = MultichainAccountServiceInit(requestMock);

      expect(result.memStateKey).toBeNull();
      expect(result.persistedStateKey).toBeNull();
    });
  });

  describe('MultichainAccountService constructor', () => {
    it('is called with controller messenger, providers array, providerConfigs and config', () => {
      const requestMock = buildInitRequestMock();
      MultichainAccountServiceInit(requestMock);

      expect(multichainAccountServiceClassMock).toHaveBeenCalledWith({
        messenger: requestMock.controllerMessenger,
        providers: [
          expect.any(AccountProviderWrapper),
          expect.any(AccountProviderWrapper),
        ],
        providerConfigs: expect.any(Object),
        config: expect.any(Object),
        ensureOnboardingComplete: requestMock.ensureOnboardingComplete,
      });
    });

    it('passes Solana, Bitcoin, and Tron provider configs with maxConcurrency 1', () => {
      const requestMock = buildInitRequestMock();
      MultichainAccountServiceInit(requestMock);

      const callArg = multichainAccountServiceClassMock.mock.calls[0][0];
      expect(callArg.providerConfigs).toMatchObject({
        Solana: {
          maxConcurrency: 1,
          discovery: {
            timeoutMs: 2000,
            maxAttempts: 3,
            backOffMs: 1000,
          },
          createAccounts: {
            timeoutMs: 3000,
          },
        },
        Bitcoin: {
          maxConcurrency: 1,
        },
        Tron: {
          maxConcurrency: 1,
        },
      });
      expect(callArg.providerConfigs).not.toHaveProperty('Stellar');
    });

    it('passes config with trace function', () => {
      const requestMock = buildInitRequestMock();
      MultichainAccountServiceInit(requestMock);

      const callArg = multichainAccountServiceClassMock.mock.calls[0][0];
      expect(callArg.config).toBeDefined();
      expect(typeof (callArg.config as { trace: unknown }).trace).toBe(
        'function',
      );
    });
    type ConfigTrace = (
      request: { name: string; data?: Record<string, unknown> },
      fn: () => void,
    ) => void;

    function getConfigTrace(): ConfigTrace {
      MultichainAccountServiceInit(buildInitRequestMock());
      return (
        multichainAccountServiceClassMock.mock.calls[0][0].config as {
          trace: ConfigTrace;
        }
      ).trace;
    }

    for (const request of [
      { name: 'Provider Create Accounts (v2 - batched)' },
      { name: 'Wallet Alignment', data: { post: true } },
    ]) {
      it(`lets ${request.name} ${JSON.stringify(request.data ?? {})} nest under the active span`, () => {
        getConfigTrace()(request, () => undefined);

        expect(trace).toHaveBeenCalledWith(
          { ...request, allowActiveSpanFallback: true },
          expect.any(Function),
        );
      });
    }

    // `alignAccounts()`, `discoverAccounts()` and `alignAccountsOf()` data.
    for (const data of [{}, { discovery: true }, { groupIndex: 0 }]) {
      it(`roots Wallet Alignment ${JSON.stringify(data)} started outside a group creation`, () => {
        const request = { name: 'Wallet Alignment', data };

        getConfigTrace()(request, () => undefined);

        expect(trace).toHaveBeenCalledWith(
          { ...request, root: true },
          expect.any(Function),
        );
      });
    }

    it('roots other multichain account traces', () => {
      MultichainAccountServiceInit(buildInitRequestMock());
      const { trace: configTrace } = multichainAccountServiceClassMock.mock
        .calls[0][0].config as {
        trace: (request: { name: string }, fn: () => void) => void;
      };

      configTrace(
        { name: 'Wallet Create Multichain Account Group' },
        () => undefined,
      );

      expect(trace).toHaveBeenCalledWith(
        { name: 'Wallet Create Multichain Account Group' },
        expect.any(Function),
      );
    });
  });

  describe('init messenger usage', () => {
    it('calls PreferencesController:getState during init', () => {
      const requestMock = buildInitRequestMock();
      const callSpy = jest.spyOn(
        requestMock.initMessenger,
        'call',
      ) as jest.Mock;

      MultichainAccountServiceInit(requestMock);

      expect(callSpy).toHaveBeenCalledWith('PreferencesController:getState');
    });

    it('calls RemoteFeatureFlagController:getState during init', () => {
      const requestMock = buildInitRequestMock();
      const callSpy = jest.spyOn(
        requestMock.initMessenger,
        'call',
      ) as jest.Mock;

      MultichainAccountServiceInit(requestMock);

      expect(callSpy).toHaveBeenCalledWith(
        'RemoteFeatureFlagController:getState',
      );
    });
  });

  describe('subscriptions', () => {
    it('subscribes to PreferencesController:stateChange on initMessenger', () => {
      const requestMock = buildInitRequestMock();
      const subscribeSpy = jest.spyOn(requestMock.initMessenger, 'subscribe');

      MultichainAccountServiceInit(requestMock);

      expect(subscribeSpy).toHaveBeenCalledWith(
        'PreferencesController:stateChange',
        expect.any(Function),
      );
    });

    it('subscribes to RemoteFeatureFlagController:stateChange', () => {
      const requestMock = buildInitRequestMock();
      const subscribeSpy = jest.spyOn(requestMock.initMessenger, 'subscribe');

      MultichainAccountServiceInit(requestMock);

      expect(subscribeSpy).toHaveBeenCalledWith(
        'RemoteFeatureFlagController:stateChange',
        expect.any(Function),
      );
    });
  });

  describe('PreferencesController:stateChange handler', () => {
    it('calls setBasicFunctionality when useExternalServices changes', async () => {
      const requestMock = buildInitRequestMock();
      const subscribeSpy = jest.spyOn(requestMock.initMessenger, 'subscribe');

      const result = MultichainAccountServiceInit(requestMock);
      const setBasicFunctionalitySpy = jest
        .spyOn(result.messengerClient, 'setBasicFunctionality')
        .mockResolvedValue(undefined as never);

      const handler = subscribeSpy.mock.calls.find(
        (call) => call[0] === 'PreferencesController:stateChange',
      )?.[1];
      expect(handler).toBeDefined();

      await (handler as (payload: unknown) => Promise<boolean>)({
        useExternalServices: true,
      });

      expect(setBasicFunctionalitySpy).toHaveBeenCalledWith(true);
    });

    it('does not call setBasicFunctionality when useExternalServices is unchanged', async () => {
      const requestMock = buildInitRequestMock();
      const subscribeSpy = jest.spyOn(requestMock.initMessenger, 'subscribe');

      const result = MultichainAccountServiceInit(requestMock);
      const setBasicFunctionalitySpy = jest
        .spyOn(result.messengerClient, 'setBasicFunctionality')
        .mockResolvedValue(undefined as never);

      const handler = subscribeSpy.mock.calls.find(
        (call) => call[0] === 'PreferencesController:stateChange',
      )?.[1];
      expect(handler).toBeDefined();

      await (handler as (payload: unknown) => Promise<boolean>)({
        useExternalServices: false,
      });

      expect(setBasicFunctionalitySpy).not.toHaveBeenCalled();
    });
  });

  describe('XRP Ledger provider', () => {
    const mockSetEnabled = jest.fn();
    let mockAlignWallets: jest.Mock;

    beforeEach(() => {
      mockAlignWallets = jest.fn().mockResolvedValue(undefined);
      jest.mocked(AccountProviderWrapper).mockImplementation(
        () =>
          ({
            setEnabled: mockSetEnabled,
          }) as unknown as AccountProviderWrapper,
      );
      jest.mocked(MultichainAccountService).mockImplementation(
        () =>
          ({
            alignWallets: mockAlignWallets,
          }) as unknown as MultichainAccountService,
      );
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([true, false])(
      'sets the XRPL provider enabled to %s based on the xrplAccounts flag',
      (enabled: boolean) => {
        MultichainAccountServiceInit(
          buildInitRequestMock({ xrplAccounts: enabled }),
        );

        expect(mockSetEnabled).toHaveBeenCalledWith(enabled);
      },
    );

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      { initial: false, next: true, setEnabledCalls: 1, alignCalls: 1 },
      { initial: true, next: false, setEnabledCalls: 0, alignCalls: 0 },
      { initial: false, next: false, setEnabledCalls: 0, alignCalls: 0 },
      { initial: true, next: true, setEnabledCalls: 0, alignCalls: 0 },
    ])(
      'when xrplAccounts goes from $initial to $next, setEnabled=$setEnabledCalls alignWallets=$alignCalls',
      async ({
        initial,
        next,
        setEnabledCalls,
        alignCalls,
      }: {
        initial: boolean;
        next: boolean;
        setEnabledCalls: number;
        alignCalls: number;
      }) => {
        const requestMock = buildInitRequestMock({ xrplAccounts: initial });
        const subscribeSpy = jest.spyOn(requestMock.initMessenger, 'subscribe');

        const result = MultichainAccountServiceInit(requestMock);
        const alignWalletsSpy = jest
          .spyOn(result.messengerClient, 'alignWallets')
          .mockResolvedValue(undefined as never);

        // Startup alignment runs during init when the flag is already on.
        mockAlignWallets.mockClear();
        mockSetEnabled.mockClear();

        const handler = subscribeSpy.mock.calls.find(
          (call) => call[0] === 'RemoteFeatureFlagController:stateChange',
        )?.[1] as (payload: unknown) => unknown;

        await handler({ remoteFeatureFlags: { xrplAccounts: next } });

        expect(mockSetEnabled).toHaveBeenCalledTimes(setEnabledCalls);
        expect(alignWalletsSpy).toHaveBeenCalledTimes(alignCalls);
      },
    );

    describe('startup alignment', () => {
      it('aligns wallets once at startup when the flag is on', () => {
        MultichainAccountServiceInit(
          buildInitRequestMock({ xrplAccounts: true }),
        );

        expect(mockAlignWallets).toHaveBeenCalledTimes(1);
      });

      it('does not align wallets at startup when the flag is off', () => {
        MultichainAccountServiceInit(
          buildInitRequestMock({ xrplAccounts: false }),
        );

        expect(mockAlignWallets).not.toHaveBeenCalled();
      });
    });

    describe('manifest override', () => {
      const originalChrome = globalThis.chrome;

      function mockManifest(manifest: Record<string, unknown>) {
        globalThis.chrome = {
          runtime: { getManifest: jest.fn(() => manifest) },
        } as unknown as typeof chrome;
      }

      afterEach(() => {
        globalThis.chrome = originalChrome;
      });

      it('enables the provider and aligns at startup from the manifest override alone', () => {
        mockManifest({
          // eslint-disable-next-line @typescript-eslint/naming-convention -- manifest key
          _flags: { remoteFeatureFlags: { xrplAccounts: true } },
        });

        MultichainAccountServiceInit(buildInitRequestMock({}));

        expect(mockSetEnabled).toHaveBeenCalledWith(true);
        expect(mockAlignWallets).toHaveBeenCalledTimes(1);
      });

      it('enables the provider from controller state when the manifest has no override', () => {
        mockManifest({});

        MultichainAccountServiceInit(
          buildInitRequestMock({ xrplAccounts: true }),
        );

        expect(mockSetEnabled).toHaveBeenCalledWith(true);
      });

      it('lets controller state false override a manifest true', () => {
        mockManifest({
          // eslint-disable-next-line @typescript-eslint/naming-convention -- manifest key
          _flags: { remoteFeatureFlags: { xrplAccounts: true } },
        });

        MultichainAccountServiceInit(
          buildInitRequestMock({ xrplAccounts: false }),
        );

        expect(mockSetEnabled).toHaveBeenCalledWith(false);
        expect(mockAlignWallets).not.toHaveBeenCalled();
      });

      it('keeps the provider disabled when the manifest has no _flags (production)', () => {
        mockManifest({});

        MultichainAccountServiceInit(buildInitRequestMock({}));

        expect(mockSetEnabled).toHaveBeenCalledWith(false);
        expect(mockAlignWallets).not.toHaveBeenCalled();
      });
    });
  });
});
