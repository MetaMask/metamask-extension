import {
  PerpNotificationsService,
  type PerpNotificationsServiceMessenger,
} from '@metamask/notification-services-controller/notification-services';
import { MessengerClientInitFunction } from './types';

export const PerpNotificationsServiceInit: MessengerClientInitFunction<
  PerpNotificationsService,
  PerpNotificationsServiceMessenger
> = ({ controllerMessenger }) => {
  const messengerClient = new PerpNotificationsService({
    messenger: controllerMessenger,
    fetch: globalThis.fetch.bind(globalThis),
  });

  return {
    messengerClient,
    memStateKey: null,
    persistedStateKey: null,
  };
};
