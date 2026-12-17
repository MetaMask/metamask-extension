import { getRootMessenger } from '../lib/messenger';
import {
  PQAccountService,
  PQAccountServiceMessenger,
} from '../services/pq-account-service';
import { MessengerClientInitRequest } from './types';
import { buildControllerInitRequestMock } from './test/utils';
import { PQAccountServiceInit } from './pq-account-service-init';
import { getPQAccountServiceMessenger } from './messengers/pq-account-service-messenger';

function buildInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<PQAccountServiceMessenger>
> {
  const baseControllerMessenger = getRootMessenger<never, never>();

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getPQAccountServiceMessenger(baseControllerMessenger),
    initMessenger: undefined,
  };
}

describe('PQAccountServiceInit', () => {
  it('returns the service instance', () => {
    const requestMock = buildInitRequestMock();

    expect(PQAccountServiceInit(requestMock).messengerClient).toBeInstanceOf(
      PQAccountService,
    );
  });
});
