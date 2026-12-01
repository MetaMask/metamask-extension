import React from 'react';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { PermissionListItem } from './permission-list-item';

/**
 * A section of the Permissions hub: a heading and the rows under it.
 */
export type HubSection = {
  key: 'dapps' | 'assets' | 'approvals';
  title: string;
  /** Whether the section renders. */
  visible: boolean;
  rows: {
    label: string;
    /** Omitted when the count is only known after opening the page. */
    total?: number;
    route: string;
  }[];
};

type PermissionsHubSectionProps = {
  /**
   * The section heading
   */
  title: string;
  /**
   * The rows to list under the heading
   */
  rows: HubSection['rows'];
  /**
   * The function to call with a row's route when it is clicked
   */
  onSelect: (route: string) => void;
};

export const PermissionsHubSection = ({
  title,
  rows,
  onSelect,
}: PermissionsHubSectionProps) => (
  <>
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextAlternative}
      className="pl-4"
    >
      {title}
    </Text>
    {rows.map(({ label, total, route }) => (
      <PermissionListItem
        key={route}
        total={total}
        permissionGroupName={label}
        onClick={() => onSelect(route)}
      />
    ))}
  </>
);
