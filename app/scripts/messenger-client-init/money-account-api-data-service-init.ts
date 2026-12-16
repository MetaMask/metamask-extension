import {
  Env,
  MoneyAccountApiDataService,
  type MoneyAccountApiDataServiceMessenger,
} from '@metamask/money-account-api-data-service';
import { Env as ProfileSyncEnv } from '@metamask/profile-sync-controller/sdk';
import { loadAuthenticationConfig } from '../../../shared/lib/authentication/config';
import type { MessengerClientInitFunction } from './types';

/**
 * The environment MUST match AuthenticationController: a DEV/UAT-issued JWT
 * cannot be validated against PRD Money APIs and vice versa.
 *
 * @returns The MoneyAccountApiDataService environment.
 */
function getMoneyAccountApiDataServiceEnv(): Env {
  const authEnvironment = loadAuthenticationConfig();

  if (authEnvironment === ProfileSyncEnv.DEV) {
    return Env.DEV;
  }

  if (authEnvironment === ProfileSyncEnv.UAT) {
    return Env.UAT;
  }

  return Env.PRD;
}

/**
 * Initialize the MoneyAccountApiDataService.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized service.
 */
export const MoneyAccountApiDataServiceInit: MessengerClientInitFunction<
  MoneyAccountApiDataService,
  MoneyAccountApiDataServiceMessenger
> = ({ controllerMessenger }) => {
  const messengerClient = new MoneyAccountApiDataService({
    messenger: controllerMessenger,
    env: getMoneyAccountApiDataServiceEnv(),
  });

  return { messengerClient, persistedStateKey: null, memStateKey: null };
};
