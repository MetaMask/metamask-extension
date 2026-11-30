import {
  SecurityAlertsApiService,
  type SecurityAlertsApiServiceMessenger,
} from '@metamask/phishing-controller';
import type { MessengerClientInitFunction } from './types';

/**
 * Initialize the SecurityAlertsApiService, which serves the Token Approvals
 * dashboard (`SecurityAlertsApiService:getApprovalDashboard`).
 *
 * The service is stateless: it keeps no persisted or in-memory state. Its
 * base URL comes from `SECURITY_ALERTS_API_URL`, like the extension's other
 * Security Alerts API callers, falling back to the service's production
 * default when unset.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized service.
 */
export const SecurityAlertsApiServiceInit: MessengerClientInitFunction<
  SecurityAlertsApiService,
  SecurityAlertsApiServiceMessenger
> = ({ controllerMessenger }) => {
  const messengerClient = new SecurityAlertsApiService({
    messenger: controllerMessenger,
    fetch: globalThis.fetch.bind(globalThis),
    baseUrl: process.env.SECURITY_ALERTS_API_URL || undefined,
  });

  return { messengerClient, persistedStateKey: null, memStateKey: null };
};
