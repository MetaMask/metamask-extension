import {
  LighterNotificationApiService,
  type LighterNotificationApiServiceMessenger,
} from '@metamask/perps-controller';
import { getRootMessenger } from '../lib/messenger';
import { MessengerClientInitRequest } from './types';
import { buildControllerInitRequestMock } from './test/utils';
import { getLighterNotificationApiServiceMessenger } from './messengers/lighter-notification-api-service-messenger';
import { LighterNotificationApiServiceInit } from './lighter-notification-api-service-init';

jest.mock('@metamask/perps-controller', () => ({
  LighterNotificationApiService: jest.fn(),
}));

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<LighterNotificationApiServiceMessenger>
> {
  const baseMessenger = getRootMessenger<never, never>();

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger:
      getLighterNotificationApiServiceMessenger(baseMessenger),
    initMessenger: undefined,
  };
}

describe('LighterNotificationApiServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('initializes the service', () => {
    const { messengerClient } =
      LighterNotificationApiServiceInit(getInitRequestMock());

    expect(messengerClient).toBeInstanceOf(LighterNotificationApiService);
  });

  it('passes the messenger and a fetch function to the service', () => {
    const request = getInitRequestMock();

    LighterNotificationApiServiceInit(request);

    expect(LighterNotificationApiService).toHaveBeenCalledWith({
      messenger: request.controllerMessenger,
      fetch: expect.any(Function),
    });
  });

  it('does not persist or expose state', () => {
    const result = LighterNotificationApiServiceInit(getInitRequestMock());

    expect(result.memStateKey).toBeNull();
    expect(result.persistedStateKey).toBeNull();
  });
});
