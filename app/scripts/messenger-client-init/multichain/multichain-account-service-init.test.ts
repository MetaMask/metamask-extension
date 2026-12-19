import {
  AccountProviderWrapper,
  MultichainAccountService,
  MultichainAccountServiceMessenger,
  XlmAccountProvider,
} from '@metamask/multichain-account-service';
import {
  ActionConstraint,
  MOCK_ANY_NAMESPACE,
  Messenger,
  MockAnyNamespace,
} from '@metamask/messenger';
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

function buildInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<
    MultichainAccountServiceMessenger,
    MultichainAccountServiceInitMessenger
  >
> {
  const baseControllerMessenger = new Messenger<
    MockAnyNamespace,
    PreferencesControllerGetStateAction | ActionConstraint,
    never
  >({ namespace: MOCK_ANY_NAMESPACE });

  baseControllerMessenger.registerActionHandler(
    'PreferencesController:getState',
    jest.fn().mockReturnValue(PREFERENCES_STATE),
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
        providers: [expect.any(AccountProviderWrapper)],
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

    it('creates the Stellar provider with a 10 second create accounts timeout', () => {
      const requestMock = buildInitRequestMock();
      MultichainAccountServiceInit(requestMock);

      expect(jest.mocked(XlmAccountProvider)).toHaveBeenCalledWith(
        requestMock.controllerMessenger,
        expect.objectContaining({
          maxConcurrency: 1,
          createAccounts: { timeoutMs: 10000 },
        }),
      );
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

    it('does not call RemoteFeatureFlagController:getState during init', () => {
      const requestMock = buildInitRequestMock();
      const callSpy = jest.spyOn(
        requestMock.initMessenger,
        'call',
      ) as jest.Mock;

      MultichainAccountServiceInit(requestMock);

      expect(callSpy).not.toHaveBeenCalledWith(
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

    it('does not subscribe to RemoteFeatureFlagController:stateChange', () => {
      const requestMock = buildInitRequestMock();
      const subscribeSpy = jest.spyOn(requestMock.initMessenger, 'subscribe');

      MultichainAccountServiceInit(requestMock);

      expect(subscribeSpy).not.toHaveBeenCalledWith(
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
});
