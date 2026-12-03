import type { WalletOptions } from '@metamask/wallet';
import {
  getCaveatSpecifications,
  getPermissionSpecifications,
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
    permissionSpecifications: {
      ...getPermissionSpecifications(),
      ...getSnapPermissionSpecifications(messenger),
    },
    unrestrictedMethods,
  };
}
