import { PermissionInfoWithMetadata } from '@metamask/gator-permissions-controller';
import { Hex } from '@metamask/byte-utils';

export type GatorPermission = {
  permission: PermissionInfoWithMetadata;
  chainId: Hex;
  permissionType: string;
};

export type DisconnectAllGatorPermissionsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSkip: () => void;
  onRemoveAll: () => void;
  permissions?: GatorPermission[];
};

export type PermissionItemProps = {
  permission: GatorPermission;
};
