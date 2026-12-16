import {
  DataLakeApiService,
  type DataLakeApiServiceMessenger,
} from '@metamask/perps-controller';
import { getRootMessenger } from '../lib/messenger';
import { MessengerClientInitRequest } from './types';
import { buildControllerInitRequestMock } from './test/utils';
import { getDataLakeApiServiceMessenger } from './messengers/data-lake-api-service-messenger';
import { DataLakeApiServiceInit } from './data-lake-api-service-init';

jest.mock('@metamask/perps-controller', () => ({
  DataLakeApiService: jest.fn(),
}));

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<DataLakeApiServiceMessenger>
> {
  const baseMessenger = getRootMessenger<never, never>();

  return {
    ...buildControllerInitRequestMock(),
    controllerMessenger: getDataLakeApiServiceMessenger(baseMessenger),
    initMessenger: undefined,
  };
}

describe('DataLakeApiServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('initializes the service', () => {
    const { messengerClient } = DataLakeApiServiceInit(getInitRequestMock());

    expect(messengerClient).toBeInstanceOf(DataLakeApiService);
  });

  it('passes the messenger and a fetch function to the service', () => {
    const request = getInitRequestMock();

    DataLakeApiServiceInit(request);

    expect(DataLakeApiService).toHaveBeenCalledWith({
      messenger: request.controllerMessenger,
      fetch: expect.any(Function),
    });
  });

  it('does not persist or expose state', () => {
    const result = DataLakeApiServiceInit(getInitRequestMock());

    expect(result.memStateKey).toBeNull();
    expect(result.persistedStateKey).toBeNull();
  });
});
