import {
  PQAccountService,
  PQAccountServiceMessenger,
} from '../services/pq-account-service';
import { MessengerClientInitFunction } from './types';

export const PQAccountServiceInit: MessengerClientInitFunction<
  PQAccountService,
  PQAccountServiceMessenger
> = ({ controllerMessenger }) => {
  const messengerClient = new PQAccountService({
    messenger: controllerMessenger,
  });

  return {
    messengerClient,
    memStateKey: null,
    persistedStateKey: null,
  };
};
