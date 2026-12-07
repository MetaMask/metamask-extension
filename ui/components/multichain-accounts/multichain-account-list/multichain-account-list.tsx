import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';

import {
  AccountGroupId,
  AccountWalletId,
  AccountWalletType,
} from '@metamask/account-api';
import { upperFirst } from 'lodash';
import { useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { parseCaipAccountId } from '@metamask/utils';
import {
  Box,
  BoxBackgroundColor,
  Button,
  ButtonSize,
  ButtonVariant,
  Checkbox,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { MultichainAccountCell } from '../multichain-account-cell';
import type { MultichainAccountCellProps } from '../multichain-account-cell/multichain-account-cell';
import {
  AccountTreeWallets,
  MultichainAccountsState,
} from '../../../selectors/multichain-accounts/account-tree.types';
import {
  forgetDevice,
  removeAccount,
  setAccountGroupHidden,
  setAccountGroupPinned,
  setSelectedMultichainAccount,
} from '../../../store/actions';
import {
  DEFAULT_ROUTE,
  PREVIOUS_ROUTE,
} from '../../../helpers/constants/routes';
import { transitionBack } from '../../ui/transition';
import {
  MetaMetricsAccountHiddenLocation,
  MetaMetricsAccountRemovedLocation,
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { captureException } from '../../../../shared/lib/sentry';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { endTrace, trace, TraceName } from '../../../../shared/lib/trace';
import {
  ACCOUNT_OVERVIEW_TAB_KEY_TO_TRACE_NAME_MAP,
  AccountOverviewTabKey,
} from '../../../../shared/constants/app-state';
import {
  getAllPermittedAccountsForCurrentTab,
  getDefaultHomeActiveTabName,
  getHDEntropyIndex,
} from '../../../selectors';
import { getInternalAccountsObject } from '../../../selectors/accounts';
import { getPreferences } from '../../../../shared/lib/selectors/preferences';
import { MultichainAccountMenu } from '../multichain-account-menu';
import { AddMultichainAccount } from '../add-multichain-account';
import {
  DEVICE_KEYRING_MAP,
  HardwareDeviceNames,
} from '../../../../shared/constants/hardware-wallets';
import { MultichainAccountEditModal } from '../multichain-account-edit-modal';
import { AccountDeleteConfirmModal } from '../account-delete-confirm-modal';
import { getAccountGroupsByAddress } from '../../../selectors/multichain-accounts/account-tree';
import {
  STATUS_CONNECTED,
  STATUS_CONNECTED_TO_ANOTHER_ACCOUNT,
} from '../../../helpers/constants/connected-sites';
import { selectBalanceForAllWallets } from '../../../selectors/assets';
import { EMPTY_ARRAY } from '../../../selectors/shared';
import { useFormatters } from '../../../hooks/useFormatters';
import { getAccountGroupDisplayBalance } from '../../../helpers/utils/account-group-balance';
import { isPrivateKeyWallet } from '../../../helpers/utils/account-wallet';
import { VirtualizedList } from '../../ui/virtualized-list/virtualized-list';
import { useDispatch } from '../../../store/hooks';
import { useDisconnectAccountGroup } from '../../../hooks/useDisconnectAccountGroup';
import { useTrackAccountHidden } from '../hooks/useTrackAccountHidden';
import { useTrackAccountRemoved } from '../hooks/useTrackAccountRemoved';
import { useLiveAccountGroupFiatAdjustments } from './use-live-account-group-fiat-adjustments';

export type MultichainAccountListProps = {
  wallets: AccountTreeWallets;
  selectedAccountGroups: AccountGroupId[];
  handleAccountClick?: (accountGroupId: AccountGroupId) => void;
  isInSearchMode?: boolean;
  displayWalletHeader?: boolean;
  showAccountCheckbox?: boolean;
  showConnectionStatus?: boolean;
  showDefaultAddress?: boolean;
  /**
   * When true, account cells render in edit mode. Private-key wallet accounts
   * show delete controls; all other wallets show visibility controls. Menus are
   * suppressed and hidden accounts, which are omitted otherwise, are listed in
   * place under their own wallet.
   * @default false
   */
  isEditMode?: boolean;
  /**
   * Whether selecting an account with the default click handler navigates away
   * from the list. Set to false when embedded in a persistent surface such as a
   * side navigation. Ignored when a custom `handleAccountClick` is provided.
   * @default true
   */
  shouldNavigateOnSelect?: boolean;
  /**
   * Cell component rendered per account. Defaults to {@link MultichainAccountCell}.
   */
  accountCellComponent?: React.ComponentType<MultichainAccountCellProps>;
};

type WalletData = AccountTreeWallets[AccountWalletId];

type GroupData = AccountTreeWallets[AccountWalletId]['groups'][AccountGroupId];

/**
 * Finds an account group across every wallet in the tree.
 *
 * @param wallets - Account tree wallets.
 * @param groupId - Account group id to look up.
 * @returns The matching group, or undefined when it is no longer in the tree.
 */
function findAccountGroup(
  wallets: AccountTreeWallets,
  groupId: string,
): GroupData | undefined {
  for (const wallet of Object.values(wallets)) {
    const group = wallet.groups?.[groupId as AccountGroupId];
    if (group) {
      return group;
    }
  }
  return undefined;
}

/**
 * Resolves whether a group is currently treated as hidden, preferring any
 * optimistic override applied while a hide/reveal is still in flight.
 *
 * @param groupId - Account group id.
 * @param metadataHidden - Hidden flag from account tree metadata.
 * @param visibilityOverrides - Pending optimistic visibility map.
 * @returns Effective hidden state for list ordering and cell styling.
 */
function getEffectiveIsHidden(
  groupId: string,
  metadataHidden: boolean | undefined,
  visibilityOverrides: Record<string, boolean>,
): boolean {
  if (Object.prototype.hasOwnProperty.call(visibilityOverrides, groupId)) {
    return visibilityOverrides[groupId];
  }
  return metadataHidden ?? false;
}

/**
 * Resolves whether a group belongs to the pinned section. Hidden wins over
 * pinned, so an account that is on its way out of the section leaves it as soon
 * as the hide is optimistically applied rather than once the store settles.
 *
 * @param groupId - Account group id.
 * @param groupData - Account group from the tree.
 * @param visibilityOverrides - Pending optimistic visibility map.
 * @returns True when the group renders in the pinned section.
 */
function isPinnedInList(
  groupId: string,
  groupData: GroupData,
  visibilityOverrides: Record<string, boolean>,
): boolean {
  return (
    Boolean(groupData.metadata?.pinned) &&
    !getEffectiveIsHidden(
      groupId,
      groupData.metadata?.hidden,
      visibilityOverrides,
    )
  );
}

type WalletToRemove = {
  walletId: string;
  hardwareDevice: HardwareDeviceNames;
};

type ListItem =
  | {
      type: 'header';
      key: string;
      text: string;
      testId?: string;
      sectionKey?: string;
      isCollapsible?: boolean;
      isExpanded?: boolean;
      // Set on the header of a hardware wallet that can be removed.
      removableWallet?: WalletToRemove;
    }
  | {
      type: 'account';
      key: string;
      groupId: string;
      groupData: GroupData;
      walletId: string;
      showWalletName: boolean;
    }
  | {
      type: 'add-account';
      key: string;
      walletId: string;
      hardwareDevice?: HardwareDeviceNames;
    };

const KEYRING_TYPE_TO_HARDWARE_DEVICE = Object.fromEntries(
  Object.entries(DEVICE_KEYRING_MAP).map(([device, keyringType]) => [
    keyringType,
    device as HardwareDeviceNames,
  ]),
) as Partial<Record<string, HardwareDeviceNames>>;

export const MultichainAccountList = ({
  wallets,
  selectedAccountGroups,
  handleAccountClick,
  isInSearchMode = false,
  displayWalletHeader = true,
  showAccountCheckbox = false,
  showConnectionStatus = false,
  showDefaultAddress = false,
  isEditMode = false,
  shouldNavigateOnSelect = true,
  accountCellComponent: AccountCell = MultichainAccountCell,
}: MultichainAccountListProps) => {
  const showAccountMenu = !showAccountCheckbox && !isEditMode;

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [isPending, startTransition] = useTransition();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const disconnectAccountGroup = useDisconnectAccountGroup();
  const t = useI18nContext();
  const defaultHomeActiveTabName: AccountOverviewTabKey = useSelector(
    getDefaultHomeActiveTabName,
  );
  const { formatCurrencyWithMinThreshold } = useFormatters();
  const allBalances = useSelector(selectBalanceForAllWallets);
  const liveAdjustments = useLiveAccountGroupFiatAdjustments();
  const hdEntropyIndex = useSelector(getHDEntropyIndex);
  const { privacyMode } = useSelector(getPreferences);
  const internalAccountsById = useSelector(getInternalAccountsObject);
  const trackAccountHidden = useTrackAccountHidden();
  const trackAccountRemoved = useTrackAccountRemoved();

  useEffect(() => {
    endTrace({ name: TraceName.AccountList });
  }, []);

  const [isAccountRenameModalOpen, setIsAccountRenameModalOpen] =
    useState(false);

  const [renameAccountGroupId, setRenameAccountGroupId] = useState<
    string | undefined
  >(undefined);

  const [accountToDelete, setAccountToDelete] = useState<{
    groupId: AccountGroupId;
    accountName: string;
    address?: string;
    // Captured when the removal is requested, as the wallet leaves the tree
    // once the removal succeeds.
    wallet?: WalletData;
  } | null>(null);

  const [walletToRemove, setWalletToRemove] = useState<WalletToRemove | null>(
    null,
  );

  // Optimistic visibility so a hide/reveal shows on the cell before Redux
  // catches up.
  const [visibilityOverrides, setVisibilityOverrides] = useState<
    Record<string, boolean>
  >({});

  // Identifies the latest hide/reveal write per account group.
  const visibilityWriteIds = useRef<Record<string, number>>({});

  const [openMenuAccountId, setOpenMenuAccountId] =
    useState<AccountGroupId | null>(null);

  const permittedAccounts = useSelector(getAllPermittedAccountsForCurrentTab);
  const permittedAddresses = useMemo(
    () =>
      showConnectionStatus
        ? permittedAccounts.map(
            (caipAccountId) => parseCaipAccountId(caipAccountId).address,
          )
        : [],
    [permittedAccounts, showConnectionStatus],
  );

  // Memoize selector to avoid recreating it on every render
  const selectConnectedAccountGroups = useCallback(
    (state: MultichainAccountsState) => {
      if (!showConnectionStatus || permittedAddresses.length === 0) {
        return EMPTY_ARRAY;
      }
      return getAccountGroupsByAddress(state, permittedAddresses);
    },
    [showConnectionStatus, permittedAddresses],
  );

  const connectedAccountGroups = useSelector(selectConnectedAccountGroups);

  const [collapsedSectionKeys, setCollapsedSectionKeys] = useState<Set<string>>(
    () => new Set(),
  );

  const toggleSectionExpanded = useCallback((sectionKey: string) => {
    setCollapsedSectionKeys((prev) => {
      const next = new Set(prev);
      if (next.has(sectionKey)) {
        next.delete(sectionKey);
      } else {
        next.add(sectionKey);
      }
      return next;
    });
  }, []);

  const handleAccountRenameActionModalClose = useCallback(() => {
    setIsAccountRenameModalOpen(false);
    setRenameAccountGroupId(undefined);
  }, [setIsAccountRenameModalOpen, setRenameAccountGroupId]);

  const handleAccountRenameAction = useCallback(
    (accountGroupId: string) => {
      setRenameAccountGroupId(accountGroupId);
      setIsAccountRenameModalOpen(true);
      setOpenMenuAccountId(null);
    },
    [setIsAccountRenameModalOpen, setRenameAccountGroupId],
  );

  const handleAccountDeleteConfirmModalClose = useCallback(() => {
    setAccountToDelete(null);
  }, []);

  const handleAccountDeleteConfirm = useCallback(async () => {
    setAccountToDelete(null);
    if (!accountToDelete?.address) {
      return;
    }

    try {
      await dispatch(removeAccount(accountToDelete.address));
    } catch (error) {
      // Still reported to Sentry, but the account is still there, so there is
      // no removal to track.
      captureException(error);
      return;
    }
    trackAccountRemoved(
      accountToDelete.wallet,
      MetaMetricsAccountRemovedLocation.ManageAccounts,
    );
  }, [accountToDelete, dispatch, trackAccountRemoved]);

  const handleWalletRemoveConfirmModalClose = useCallback(() => {
    setWalletToRemove(null);
  }, []);

  const handleWalletRemoveConfirm = useCallback(async () => {
    setWalletToRemove(null);
    if (!walletToRemove) {
      return;
    }
    const { hardwareDevice } = walletToRemove;

    try {
      // Same path as "Forget this device" on the connect hardware page.
      await dispatch(forgetDevice(hardwareDevice));
    } catch (error) {
      // The wallet is still there, so there is no removal to track.
      captureException(error);
      return;
    }
    trackEvent(
      createEventBuilder(MetaMetricsEventName.HardwareWalletForgotten)
        .addProperties({
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
          // eslint-disable-next-line @typescript-eslint/naming-convention
          device_type: upperFirst(hardwareDevice),
        })
        .build(),
    ).catch(() => undefined);
  }, [walletToRemove, dispatch, trackEvent, createEventBuilder]);

  const handleVisibilityToggle = useCallback(
    async (accountGroupId: AccountGroupId, currentlyHidden: boolean) => {
      const nextHidden = !currentlyHidden;
      const writeId = (visibilityWriteIds.current[accountGroupId] ?? 0) + 1;
      visibilityWriteIds.current[accountGroupId] = writeId;

      setVisibilityOverrides((previous) => ({
        ...previous,
        [accountGroupId]: nextHidden,
      }));

      try {
        // The pinned section takes precedence over hidden accounts, so a pinned
        // account has to be unpinned as it is hidden or it would stay put
        // looking untouched. This mirrors the account menu's hide action.
        const group = findAccountGroup(wallets, accountGroupId);
        if (nextHidden) {
          if (group?.metadata.pinned) {
            await dispatch(setAccountGroupPinned(accountGroupId, false));
          }
          // A hidden account cannot be managed from the list, so leaving it
          // connected would strand dapp permissions out of the user's reach.
          await disconnectAccountGroup(accountGroupId);
        }

        await dispatch(setAccountGroupHidden(accountGroupId, nextHidden));

        trackAccountHidden(
          accountGroupId,
          nextHidden,
          MetaMetricsAccountHiddenLocation.ManageAccounts,
        );
      } finally {
        // A later toggle owns the override until its own write settles, so only
        // the most recent write hands the account back to the tree.
        if (visibilityWriteIds.current[accountGroupId] === writeId) {
          setVisibilityOverrides(
            ({ [accountGroupId]: _settled, ...remaining }) => remaining,
          );
        }
      }
    },
    [disconnectAccountGroup, dispatch, trackAccountHidden, wallets],
  );

  const handleMenuToggle = useCallback((accountGroupId: AccountGroupId) => {
    // If the same menu is clicked, close it, otherwise open the new one
    setOpenMenuAccountId((current) =>
      current === accountGroupId ? null : accountGroupId,
    );
  }, []);

  // Convert selectedAccountGroups array to Set for O(1) lookup
  const selectedAccountGroupsSet = useMemo(
    () => new Set(selectedAccountGroups),
    [selectedAccountGroups],
  );

  const pinnedGroups = useMemo(() => {
    const pinned: {
      groupId: string;
      groupData: (typeof wallets)[AccountWalletId]['groups'][AccountGroupId];
      walletId: string;
    }[] = [];

    Object.entries(wallets).forEach(([walletId, walletData]) => {
      Object.entries(walletData.groups || {}).forEach(
        ([groupId, groupData]) => {
          if (isPinnedInList(groupId, groupData, visibilityOverrides)) {
            pinned.push({ groupId, groupData, walletId });
          }
        },
      );
    });

    return pinned;
  }, [wallets, visibilityOverrides]);

  const defaultHandleAccountClick = useCallback(
    (accountGroupId: AccountGroupId) => {
      trackEvent(
        createEventBuilder(MetaMetricsEventName.NavAccountSwitched)
          .addCategory(MetaMetricsEventCategory.Navigation)
          .addProperties({
            location: 'Main Menu',
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            hd_entropy_index: hdEntropyIndex,
          })
          .build(),
      );
      endTrace({
        name: ACCOUNT_OVERVIEW_TAB_KEY_TO_TRACE_NAME_MAP[
          defaultHomeActiveTabName
        ],
      });
      trace({
        name: ACCOUNT_OVERVIEW_TAB_KEY_TO_TRACE_NAME_MAP[
          defaultHomeActiveTabName
        ],
      });

      // Defer expensive Home/Routes re-renders so the account list shell stays responsive.
      const isFreshTab =
        location.key === 'default' ||
        (location.state as { fromFreshTab?: boolean } | null)?.fromFreshTab ===
          true;

      startTransition(() => {
        dispatch(setSelectedMultichainAccount(accountGroupId));
        if (!shouldNavigateOnSelect) {
          return;
        }
        if (isFreshTab) {
          navigate(DEFAULT_ROUTE, { replace: true });
        } else {
          transitionBack(() => navigate(PREVIOUS_ROUTE));
        }
      });
    },
    [
      trackEvent,
      createEventBuilder,
      hdEntropyIndex,
      defaultHomeActiveTabName,
      dispatch,
      location.key,
      location.state,
      navigate,
      shouldNavigateOnSelect,
      startTransition,
    ],
  );

  const handleAccountClickToUse = useCallback(
    (accountGroupId: AccountGroupId) => {
      // Only gate the default switch path; custom handlers own their own pending UX.
      if (isPending && !handleAccountClick) {
        return;
      }
      const handlerToUse = handleAccountClick ?? defaultHandleAccountClick;
      handlerToUse?.(accountGroupId);
    },
    [handleAccountClick, defaultHandleAccountClick, isPending],
  );

  const isSwitchPending = isPending && !handleAccountClick;

  const renderAccountCell = useCallback(
    (
      groupId: string,
      groupData: GroupData,
      walletId: string,
      showWalletName: boolean,
    ) => {
      // Undefined when this group has no known balance yet, so the cell renders
      // nothing instead of a misleading "$0.00".
      const groupBalance = getAccountGroupDisplayBalance(
        allBalances?.wallets?.[walletId]?.groups?.[groupId],
      );
      const balance =
        groupBalance &&
        formatCurrencyWithMinThreshold(
          groupBalance.amount + (liveAdjustments.get(groupId) ?? 0),
          groupBalance.currency,
        );

      // TODO: Implement logic for removable accounts
      const isRemovable = false;

      const wallet = wallets[walletId as AccountWalletId];
      const isEffectivelyHidden = getEffectiveIsHidden(
        groupId,
        groupData.metadata.hidden,
        visibilityOverrides,
      );
      // Only imported private-key accounts can be deleted, so they get delete
      // mode while every other wallet gets visible/hidden mode. A hidden
      // private-key account (hidden before hiding was removed for them) gets
      // visibility mode instead, so it can be revealed first and only then
      // deleted. The two modes are mutually exclusive.
      const isDeleteMode =
        isEditMode &&
        Boolean(wallet) &&
        isPrivateKeyWallet(wallet) &&
        !isEffectivelyHidden;
      const isVisibilityMode = isEditMode && !isDeleteMode;
      // Hidden styling is an edit-mode affordance; outside edit mode the hidden
      // section renders these cells with their normal appearance.
      const isHidden = isVisibilityMode && isEffectivelyHidden;

      const isConnectedAccount = connectedAccountGroups.find(
        (accountGroup) => accountGroup.id === groupId,
      );

      let connectedStatus:
        | typeof STATUS_CONNECTED
        | typeof STATUS_CONNECTED_TO_ANOTHER_ACCOUNT
        | undefined;
      if (showConnectionStatus) {
        if (isConnectedAccount) {
          if (selectedAccountGroupsSet.has(groupId as AccountGroupId)) {
            connectedStatus = STATUS_CONNECTED;
          } else {
            connectedStatus = STATUS_CONNECTED_TO_ANOTHER_ACCOUNT;
          }
        }
      }

      return (
        <Box className="multichain-account-menu-popover__list--menu-item">
          <AccountCell
            accountId={groupId as AccountGroupId}
            accountName={groupData.metadata.name}
            accountNameString={groupData.metadata.name}
            balance={balance}
            selected={selectedAccountGroupsSet.has(groupId as AccountGroupId)}
            onClick={handleAccountClickToUse}
            pending={isSwitchPending}
            connectionStatus={
              connectedStatus as
                | typeof STATUS_CONNECTED
                | typeof STATUS_CONNECTED_TO_ANOTHER_ACCOUNT
                | undefined
            }
            privacyMode={privacyMode}
            showDefaultAddress={showDefaultAddress}
            isHidden={isHidden}
            isEditMode={isEditMode}
            isDeleteMode={isDeleteMode}
            onVisibilityIconClick={
              isVisibilityMode
                ? (accountGroupId) => {
                    handleVisibilityToggle(accountGroupId, isHidden);
                  }
                : undefined
            }
            onDeleteIconClick={
              isDeleteMode
                ? () => {
                    // Private key groups have exactly 1 account.
                    const [accountId] = groupData.accounts;
                    const address = internalAccountsById[accountId]?.address;
                    setAccountToDelete({
                      groupId: groupId as AccountGroupId,
                      accountName: groupData.metadata.name,
                      address,
                      wallet,
                    });
                  }
                : undefined
            }
            walletName={showWalletName ? wallet?.metadata?.name : undefined}
            startAccessory={
              showAccountCheckbox ? (
                <Box onClick={(event) => event.stopPropagation()}>
                  <Checkbox
                    id={`multichain-account-checkbox-${groupId}`}
                    isSelected={selectedAccountGroupsSet.has(
                      groupId as AccountGroupId,
                    )}
                    isDisabled={isSwitchPending}
                    onChange={() => {
                      handleAccountClickToUse(groupId as AccountGroupId);
                    }}
                  />
                </Box>
              ) : undefined
            }
            endAccessory={
              showAccountMenu ? (
                <MultichainAccountMenu
                  accountGroupId={groupId as AccountGroupId}
                  isRemovable={isRemovable}
                  handleAccountRenameAction={handleAccountRenameAction}
                  isOpen={openMenuAccountId === groupId}
                  onToggle={() => handleMenuToggle(groupId as AccountGroupId)}
                />
              ) : undefined
            }
          />
        </Box>
      );
    },
    [
      allBalances,
      liveAdjustments,
      formatCurrencyWithMinThreshold,
      connectedAccountGroups,
      showConnectionStatus,
      selectedAccountGroupsSet,
      handleAccountClickToUse,
      isSwitchPending,
      privacyMode,
      showAccountCheckbox,
      wallets,
      showAccountMenu,
      handleAccountRenameAction,
      openMenuAccountId,
      handleMenuToggle,
      showDefaultAddress,
      isEditMode,
      internalAccountsById,
      visibilityOverrides,
      handleVisibilityToggle,
      AccountCell,
    ],
  );

  const walletTreeData = useMemo(() => {
    const result: ListItem[] = [];

    // Render pinned section (if there are any pinned accounts)
    if (pinnedGroups.length > 0) {
      const pinnedSectionKey = 'pinned';
      const isPinnedExpanded = !collapsedSectionKeys.has(pinnedSectionKey);
      result.push({
        type: 'header',
        key: 'pinned-header',
        text: t('pinned'),
        testId: 'multichain-account-tree-pinned-header',
        sectionKey: pinnedSectionKey,
        isCollapsible: true,
        isExpanded: isPinnedExpanded,
      });
      if (isPinnedExpanded) {
        pinnedGroups.forEach(({ groupId, groupData, walletId }) => {
          result.push({
            type: 'account',
            key: `account-${groupId}`,
            groupId,
            groupData,
            walletId,
            showWalletName: !showDefaultAddress,
          });
        });
      }
    }

    // Only show wallet header if we should show headers AND there are accounts to display in this wallet
    const shouldShowWalletHeaders =
      displayWalletHeader || pinnedGroups.length > 0;

    Object.entries(wallets).forEach(([walletId, walletData]) => {
      const accounts: ListItem[] = [];
      let hasHiddenAccounts = false;

      Object.entries(walletData.groups || {}).forEach(
        ([groupId, groupData]) => {
          if (isPinnedInList(groupId, groupData, visibilityOverrides)) {
            return;
          }

          // Hidden accounts keep the place they hold among the visible ones, so
          // hiding an account never reorders the list. They are only listed
          // while editing, the only place they can be revealed again.
          if (
            getEffectiveIsHidden(
              groupId,
              groupData.metadata?.hidden,
              visibilityOverrides,
            )
          ) {
            hasHiddenAccounts = true;
            if (!isEditMode) {
              return;
            }
          }

          accounts.push({
            type: 'account',
            key: `account-${groupId}`,
            groupId,
            groupData,
            walletId,
            showWalletName: false,
          });
        },
      );

      if (!isInSearchMode && walletData.type === AccountWalletType.Entropy) {
        accounts.push({
          type: 'add-account',
          key: `add-${walletId}`,
          walletId,
        });
      }

      const hardwareDevice =
        walletData.type === AccountWalletType.Keyring
          ? KEYRING_TYPE_TO_HARDWARE_DEVICE[walletData.metadata.keyring.type]
          : undefined;
      if (!isInSearchMode && hardwareDevice) {
        accounts.push({
          type: 'add-account',
          key: `add-${walletId}`,
          walletId,
          hardwareDevice,
        });
      }

      // Keep the wallet listed even when all of its accounts are hidden (and so
      // omitted outside edit mode), otherwise it disappears with no way back.
      if (accounts.length > 0 || hasHiddenAccounts) {
        if (shouldShowWalletHeaders) {
          const walletSectionKey = `wallet-${walletId}`;
          const isWalletExpanded = !collapsedSectionKeys.has(walletSectionKey);
          result.push({
            type: 'header',
            key: `wallet-${walletId}`,
            text: walletData.metadata?.name || '',
            testId: 'multichain-account-tree-wallet-header',
            sectionKey: walletSectionKey,
            isCollapsible: true,
            isExpanded: isWalletExpanded,
            // Every hardware wallet can be removed as a whole from edit mode.
            removableWallet:
              isEditMode && hardwareDevice
                ? { walletId, hardwareDevice }
                : undefined,
          });
          if (isWalletExpanded) {
            result.push(...accounts);
          }
          return;
        }
        result.push(...accounts);
      }
    });

    return result;
  }, [
    wallets,
    pinnedGroups,
    isInSearchMode,
    displayWalletHeader,
    collapsedSectionKeys,
    showDefaultAddress,
    isEditMode,
    visibilityOverrides,
    t,
  ]);

  useEffect(() => {
    endTrace({ name: TraceName.ShowAccountList });
  }, []);

  return (
    <>
      <VirtualizedList
        data={walletTreeData}
        estimatedItemSize={64}
        keyExtractor={(item) => item.key}
        renderItem={({ item }) => {
          if (item.type === 'header') {
            if (item.isCollapsible && item.sectionKey) {
              const isExpanded = item.isExpanded ?? true;
              const header = (
                <Box
                  asChild
                  backgroundColor={BoxBackgroundColor.BackgroundDefault}
                  className="w-full"
                >
                  <button
                    type="button"
                    onClick={() =>
                      toggleSectionExpanded(item.sectionKey as string)
                    }
                    className="flex w-full px-4 py-2 justify-between items-center"
                    data-testid={item.testId}
                    aria-expanded={isExpanded}
                  >
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      color={TextColor.TextAlternative}
                    >
                      {item.text}
                    </Text>
                    <Icon
                      name={isExpanded ? IconName.ArrowUp : IconName.ArrowDown}
                      size={IconSize.Md}
                      color={IconColor.IconAlternative}
                    />
                  </button>
                </Box>
              );

              const { removableWallet } = item;
              if (!removableWallet) {
                return header;
              }

              // The remove button sits beside the toggle, not inside it, as
              // buttons cannot be nested.
              return (
                <Box
                  backgroundColor={BoxBackgroundColor.BackgroundDefault}
                  className="flex w-full items-center pr-4"
                >
                  <Box className="min-w-0 flex-1">{header}</Box>
                  <Button
                    variant={ButtonVariant.Tertiary}
                    size={ButtonSize.Sm}
                    isDanger
                    startIconName={IconName.RemoveMinus}
                    onClick={() => setWalletToRemove(removableWallet)}
                    // Names the wallet, as every hardware wallet header has
                    // a button that otherwise reads as just "Remove".
                    aria-label={
                      item.text
                        ? t('removeWalletAriaLabel', [item.text])
                        : undefined
                    }
                    data-testid="multichain-account-tree-wallet-remove-button"
                  >
                    {t('remove')}
                  </Button>
                </Box>
              );
            }

            return (
              <Box data-testid={item.testId} className="flex px-4 py-2">
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                >
                  {item.text}
                </Text>
              </Box>
            );
          }

          if (item.type === 'add-account') {
            return (
              <AddMultichainAccount
                walletId={item.walletId as AccountWalletId}
                hardwareDevice={item.hardwareDevice}
              />
            );
          }

          const { groupId, groupData, walletId, showWalletName } = item;
          return renderAccountCell(
            groupId,
            groupData,
            walletId,
            showWalletName,
          );
        }}
      />
      {isAccountRenameModalOpen && (
        <MultichainAccountEditModal
          key={renameAccountGroupId}
          isOpen={isAccountRenameModalOpen}
          onClose={handleAccountRenameActionModalClose}
          accountGroupId={renameAccountGroupId as unknown as AccountGroupId}
        />
      )}
      {accountToDelete && (
        <AccountDeleteConfirmModal
          isOpen
          accountName={accountToDelete.accountName}
          onClose={handleAccountDeleteConfirmModalClose}
          onConfirm={handleAccountDeleteConfirm}
        />
      )}
      {walletToRemove && (
        <AccountDeleteConfirmModal
          isOpen
          title={t('removeWalletConfirmTitle')}
          description={t('removeWalletConfirmDescription')}
          onClose={handleWalletRemoveConfirmModalClose}
          onConfirm={handleWalletRemoveConfirm}
        />
      )}
    </>
  );
};
