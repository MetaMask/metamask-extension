import {
  ActionConstraint,
  MOCK_ANY_NAMESPACE,
  Messenger,
  MockAnyNamespace,
} from '@metamask/messenger';
import {
  SecurityAlertsApiService,
  type SecurityAlertsApiServiceMessenger,
} from '@metamask/phishing-controller';
import { buildControllerInitRequestMock } from './test/utils';
import { getSecurityAlertsApiServiceMessenger } from './messengers/security-alerts-api-service-messenger';
import { SecurityAlertsApiServiceInit } from './security-alerts-api-service-init';
import type { MessengerClientInitRequest } from './types';

jest.mock('@metamask/phishing-controller', () => ({
  ...jest.requireActual('@metamask/phishing-controller'),
  SecurityAlertsApiService: jest.fn(),
}));

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<SecurityAlertsApiServiceMessenger>
> {
  const baseMessenger = new Messenger<
    MockAnyNamespace,
    ActionConstraint,
    never
  >({ namespace: MOCK_ANY_NAMESPACE });

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getSecurityAlertsApiServiceMessenger(baseMessenger),
    initMessenger: undefined,
  };
}

describe('SecurityAlertsApiServiceInit', () => {
  const originalUrl = process.env.SECURITY_ALERTS_API_URL;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    process.env.SECURITY_ALERTS_API_URL = originalUrl;
  });

  it('initializes the service with a bound fetch and the configured base URL', () => {
    process.env.SECURITY_ALERTS_API_URL = 'https://saa.example.test';

    const { messengerClient } =
      SecurityAlertsApiServiceInit(getInitRequestMock());

    expect(messengerClient).toBeInstanceOf(SecurityAlertsApiService);
    expect(jest.mocked(SecurityAlertsApiService)).toHaveBeenCalledWith({
      messenger: expect.any(Object),
      fetch: expect.any(Function),
      baseUrl: 'https://saa.example.test',
    });
  });

  it('leaves the base URL to the service default when unset', () => {
    delete process.env.SECURITY_ALERTS_API_URL;

    SecurityAlertsApiServiceInit(getInitRequestMock());

    expect(jest.mocked(SecurityAlertsApiService)).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: undefined }),
    );
  });

  it('keeps no persisted or in-memory state', () => {
    const result = SecurityAlertsApiServiceInit(getInitRequestMock());

    expect(result.persistedStateKey).toBeNull();
    expect(result.memStateKey).toBeNull();
  });
});
