import {
  LighterNotificationApiService,
  type LighterNotificationApiServiceMessenger,
} from '@metamask/perps-controller';
import { MessengerClientInitFunction } from './types';

export const LighterNotificationApiServiceInit: MessengerClientInitFunction<
  LighterNotificationApiService,
  LighterNotificationApiServiceMessenger
> = ({ controllerMessenger }) => {
  const messengerClient = new LighterNotificationApiService({
    messenger: controllerMessenger,
    fetch: globalThis.fetch.bind(globalThis),
  });

  return {
    messengerClient,
    memStateKey: null,
    persistedStateKey: null,
  };
};
