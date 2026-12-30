import React, { useCallback, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { AccountGroupId, AccountWalletType } from '@metamask/account-api';
import {
  Box,
  Text,
  TextVariant,
  TextColor,
  FontWeight,
  Button,
  BoxFlexDirection,
} from '@metamask/design-system-react';
import log from 'loglevel';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { getAccountTree } from '../../../../selectors/multichain-accounts/account-tree';
import { selectQrSyncIsOnboardingCompleted } from '../../../../selectors/qr-sync/qr-sync';
import { ScrollContainer } from '../../../../contexts/scroll-container';
import type { AddDeviceSyncRequest } from '../types';
import {
  filterSyncableWallets,
  getSelectionSummary,
  getSyncSummaryCounts,
  hasSelectedHdWallet,
  isHdWallet,
} from '../utils';
import { WalletSelectionList } from './wallet-selection-list';

type AddWalletsProps = {
  onAddWallets: (syncRequest: AddDeviceSyncRequest) => Promise<void>;
};

const AddWallets = ({ onAddWallets }: AddWalletsProps) => {
  const t = useI18nContext();
  const { wallets } = useSelector(getAccountTree);
  const isOnboardingCompleted = useSelector(selectQrSyncIsOnboardingCompleted);

  const syncableWallets = useMemo(
    () => filterSyncableWallets(wallets),
    [wallets],
  );

  // Show entropy wallets first and imported wallets last, while
  // preserving the relative order within each group.
  const sortedWallets = useMemo(() => {
    return Object.fromEntries(
      Object.entries(syncableWallets).sort(([, a], [, b]) => {
        const rank = (type: string) =>
          type === AccountWalletType.Entropy ? 0 : 1;
        return rank(a.type) - rank(b.type);
      }),
    );
  }, [syncableWallets]);

  const [selectedAccountGroups, setSelectedAccountGroups] = useState<
    AccountGroupId[]
  >(() =>
    Object.values(sortedWallets).flatMap(
      (wallet) => Object.keys(wallet.groups) as AccountGroupId[],
    ),
  );

  const selectedWalletCount = useMemo(() => {
    const selectedGroupIds = new Set(selectedAccountGroups);
    return Object.values(sortedWallets).filter(
      (wallet) =>
        isHdWallet(wallet) &&
        Object.keys(wallet.groups).some((groupId) =>
          selectedGroupIds.has(groupId as AccountGroupId),
        ),
    ).length;
  }, [selectedAccountGroups, sortedWallets]);

  const selectionSummary = getSelectionSummary(
    selectedWalletCount,
    selectedAccountGroups.length,
  );

  const isHdWalletSelected = useMemo(
    () => hasSelectedHdWallet(sortedWallets, selectedAccountGroups),
    [selectedAccountGroups, sortedWallets],
  );
  const requiresHdWallet = !isOnboardingCompleted;
  const isMissingRequiredHdWallet =
    requiresHdWallet && selectedAccountGroups.length > 0 && !isHdWalletSelected;
  const isSyncDisabled =
    selectedAccountGroups.length === 0 ||
    (requiresHdWallet && !isHdWalletSelected);

  const [syncError, setSyncError] = useState<string | null>(null);

  const handleSyncWallets = useCallback(async () => {
    const { syncedAccountCount, syncedWalletCount } = getSyncSummaryCounts(
      sortedWallets,
      selectedAccountGroups,
    );

    setSyncError(null);
    try {
      await onAddWallets({
        selectedAccountGroupIds: selectedAccountGroups,
        syncedAccountCount,
        syncedWalletCount,
      });
    } catch (error) {
      log.error('[AddWallets] failed to sync accounts', error);
      setSyncError(error instanceof Error ? error.message : String(error));
    }
  }, [onAddWallets, selectedAccountGroups, sortedWallets]);

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      className="-mx-4 min-h-0 flex-1"
    >
      <Box
        flexDirection={BoxFlexDirection.Column}
        gap={1}
        paddingHorizontal={4}
      >
        <Text
          variant={TextVariant.HeadingLg}
          fontWeight={FontWeight.Bold}
          color={TextColor.TextDefault}
        >
          {t('add_wallets')}
        </Text>
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {t('add_wallets_desc')}
        </Text>
      </Box>
      <ScrollContainer className="mt-4 flex flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <WalletSelectionList
          wallets={sortedWallets}
          selectedAccountGroups={selectedAccountGroups}
          onSelectionChange={setSelectedAccountGroups}
        />
      </ScrollContainer>
      <Box
        className="mt-auto w-full flex-shrink-0"
        paddingHorizontal={4}
        paddingTop={3}
        paddingBottom={4}
        flexDirection={BoxFlexDirection.Column}
        gap={3}
        data-testid="qr-sync-selection-footer"
      >
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          className="text-center"
          data-testid="qr-sync-selection-summary"
        >
          {t(selectionSummary.key, selectionSummary.values)}
        </Text>
        <Box aria-live="polite" role="status">
          {isMissingRequiredHdWallet ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.ErrorDefault}
              className="text-center"
              data-testid="qr-sync-hd-wallet-required"
            >
              {t('qrSyncSelectHdWalletRequired')}
            </Text>
          ) : null}
          {syncError ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.ErrorDefault}
              className="text-center"
              data-testid="qr-sync-sync-error"
            >
              {syncError}
            </Text>
          ) : null}
        </Box>
        <Button
          className="w-full"
          onClick={handleSyncWallets}
          isDisabled={isSyncDisabled}
          data-testid="qr-sync-sync-button"
        >
          {t('qrSyncImportAccountsCta')}
        </Button>
      </Box>
    </Box>
  );
};
export default AddWallets;
