import {
  DataLakeApiService,
  type DataLakeApiServiceMessenger,
} from '@metamask/perps-controller';
import { MessengerClientInitFunction } from './types';

export const DataLakeApiServiceInit: MessengerClientInitFunction<
  DataLakeApiService,
  DataLakeApiServiceMessenger
> = ({ controllerMessenger }) => {
  const messengerClient = new DataLakeApiService({
    messenger: controllerMessenger,
    fetch: globalThis.fetch.bind(globalThis),
  });

  return {
    messengerClient,
    memStateKey: null,
    persistedStateKey: null,
  };
};
