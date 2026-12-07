import {
  PerpNotificationsService,
  type PerpNotificationsServiceMessenger,
} from '@metamask/notification-services-controller/notification-services';
import { getRootMessenger } from '../lib/messenger';
import { MessengerClientInitRequest } from './types';
import { buildControllerInitRequestMock } from './test/utils';
import { getPerpNotificationsServiceMessenger } from './messengers/perp-notifications-service-messenger';
import { PerpNotificationsServiceInit } from './perp-notifications-service-init';

jest.mock(
  '@metamask/notification-services-controller/notification-services',
  () => ({
    PerpNotificationsService: jest.fn(),
  }),
);

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<PerpNotificationsServiceMessenger>
> {
  const baseMessenger = getRootMessenger<never, never>();

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getPerpNotificationsServiceMessenger(baseMessenger),
    initMessenger: undefined,
  };
}

describe('PerpNotificationsServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('initializes the service', () => {
    const { messengerClient } =
      PerpNotificationsServiceInit(getInitRequestMock());

    expect(messengerClient).toBeInstanceOf(PerpNotificationsService);
  });

  it('passes the messenger and a fetch function to the service', () => {
    const request = getInitRequestMock();

    PerpNotificationsServiceInit(request);

    expect(PerpNotificationsService).toHaveBeenCalledWith({
      messenger: request.controllerMessenger,
      fetch: expect.any(Function),
    });
  });

  it('does not persist or expose state', () => {
    const result = PerpNotificationsServiceInit(getInitRequestMock());

    expect(result.memStateKey).toBeNull();
    expect(result.persistedStateKey).toBeNull();
  });
});
