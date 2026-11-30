import { defineAllowedRouteCapabilities } from '../../helpers/route-messenger-helpers';
import type { RouteMessengerFromCapabilities } from '../../messengers/route-messenger';

export const TOKEN_APPROVALS_ROUTE_ALLOWED_CAPABILITIES =
  defineAllowedRouteCapabilities({
    actions: ['SecurityAlertsApiService:getApprovalDashboard'],
    events: [],
  });

export type TokenApprovalsMessenger = RouteMessengerFromCapabilities<
  typeof TOKEN_APPROVALS_ROUTE_ALLOWED_CAPABILITIES
>;
