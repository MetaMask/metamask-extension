import type { WalletOptions } from '@metamask/wallet';
import {
  getCaveatSpecifications,
  unrestrictedMethods,
} from '../../controllers/permissions';
import { getSnapPermissionSpecifications } from '../../controllers/permissions/snaps/specifications';
import { PermissionControllerInitMessenger } from '../messengers/permission-controller-messenger';

type PermissionControllerInstanceOptions = NonNullable<
  WalletOptions['instanceOptions']['permissionController']
>;

export function getPermissionControllerInstanceOptions(
  messenger: PermissionControllerInitMessenger,
): PermissionControllerInstanceOptions {
  return {
    caveatSpecifications: getCaveatSpecifications(),
    permissionSpecifications: getSnapPermissionSpecifications(messenger),
    unrestrictedMethods,
    isNonEvmScopeSupported: (scope) =>
      messenger.call('MultichainRoutingService:isSupportedScope', scope),
    getNonEvmAccountAddresses: (scope) =>
      messenger.call('MultichainRoutingService:getSupportedAccounts', scope),
  };
}
