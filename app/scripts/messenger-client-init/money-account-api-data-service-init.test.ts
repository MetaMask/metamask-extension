import {
  Env,
  MoneyAccountApiDataService,
  type MoneyAccountApiDataServiceMessenger,
} from '@metamask/money-account-api-data-service';
import { Env as ProfileSyncEnv } from '@metamask/profile-sync-controller/sdk';
import { loadAuthenticationConfig } from '../../../shared/lib/authentication/config';
import { getRootMessenger } from '../lib/messenger';
import type { MessengerClientInitRequest } from './types';
import { buildControllerInitRequestMock } from './test/utils';
import { getMoneyAccountApiDataServiceMessenger } from './messengers';
import { MoneyAccountApiDataServiceInit } from './money-account-api-data-service-init';

jest.mock('@metamask/money-account-api-data-service');
jest.mock('../../../shared/lib/authentication/config', () => ({
  loadAuthenticationConfig: jest.fn(),
}));

const mockLoadAuthenticationConfig = jest.mocked(loadAuthenticationConfig);

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<MoneyAccountApiDataServiceMessenger>
> {
  const baseMessenger = getRootMessenger<never, never>();

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getMoneyAccountApiDataServiceMessenger(baseMessenger),
    initMessenger: undefined,
  };
}

describe('MoneyAccountApiDataServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLoadAuthenticationConfig.mockReturnValue(ProfileSyncEnv.PRD);
  });

  it('initializes the service', () => {
    const { messengerClient } =
      MoneyAccountApiDataServiceInit(getInitRequestMock());

    expect(messengerClient).toBeInstanceOf(MoneyAccountApiDataService);
  });

  const ENV_CASES: [ProfileSyncEnv, Env][] = [
    [ProfileSyncEnv.DEV, Env.DEV],
    [ProfileSyncEnv.UAT, Env.UAT],
    [ProfileSyncEnv.PRD, Env.PRD],
  ];

  for (const [authEnv, expectedEnv] of ENV_CASES) {
    it(`maps authentication env ${authEnv} to MoneyAccountApiDataService env ${expectedEnv}`, () => {
      mockLoadAuthenticationConfig.mockReturnValue(authEnv);

      MoneyAccountApiDataServiceInit(getInitRequestMock());

      expect(jest.mocked(MoneyAccountApiDataService)).toHaveBeenCalledWith({
        messenger: expect.any(Object),
        env: expectedEnv,
      });
    });
  }

  it('returns null for persistedStateKey', () => {
    const result = MoneyAccountApiDataServiceInit(getInitRequestMock());

    expect(result.persistedStateKey).toBeNull();
  });

  it('returns null for memStateKey', () => {
    const result = MoneyAccountApiDataServiceInit(getInitRequestMock());

    expect(result.memStateKey).toBeNull();
  });
});
