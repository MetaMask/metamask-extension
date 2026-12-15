import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { AccountWalletType, toAccountWalletId } from '@metamask/account-api';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import configureStore from '../../../../store/store';
// eslint-disable-next-line import-x/no-restricted-paths
import messages from '../../../../../app/_locales/en/messages.json';
// eslint-disable-next-line import-x/no-restricted-paths
import { QrSyncErrorMessages } from '../../../../../app/scripts/controllers/qr-sync/constants';
import AddWallets from './add-wallets';

const mockWalletId = toAccountWalletId(AccountWalletType.Entropy, 'entropy1');
const mockGroupId = `${mockWalletId}/0`;
const mockImportedWalletId = toAccountWalletId(
  AccountWalletType.Keyring,
  'imported',
);
const mockImportedGroupId = `${mockImportedWalletId}/0`;

const mockStableAccountTree = (() => {
  const { AccountWalletType: WalletType, toAccountWalletId: toWalletId } =
    jest.requireActual('@metamask/account-api');
  const { KeyringTypes: ActualKeyringTypes } = jest.requireActual(
    '@metamask/keyring-controller',
  );
  const walletId = toWalletId(WalletType.Entropy, 'entropy1');
  const groupId = `${walletId}/0`;
  const importedWalletId = toWalletId(WalletType.Keyring, 'imported');
  const importedGroupId = `${importedWalletId}/0`;
  return {
    wallets: {
      [walletId]: {
        id: walletId,
        type: WalletType.Entropy,
        metadata: { name: 'My Wallet', entropy: { id: 'entropy1' } },
        groups: {
          [groupId]: {
            id: groupId,
            metadata: { name: 'Account 1' },
          },
        },
      },
      [importedWalletId]: {
        id: importedWalletId,
        type: WalletType.Keyring,
        metadata: {
          name: 'Imported',
          keyring: { type: ActualKeyringTypes.simple },
        },
        groups: {
          [importedGroupId]: {
            id: importedGroupId,
            metadata: { name: 'Imported Account 1' },
          },
        },
      },
    },
  };
})();

jest.mock('../../../../selectors/multichain-accounts/account-tree', () => ({
  getAccountTree: jest.fn(() => mockStableAccountTree),
}));

const mockSelectionList: {
  onSelectionChange?: (selected: string[]) => void;
} = {};

jest.mock('./wallet-selection-list', () => ({
  WalletSelectionList: ({
    onSelectionChange,
  }: {
    onSelectionChange: (selected: string[]) => void;
  }) => {
    mockSelectionList.onSelectionChange = onSelectionChange;
    return <div data-testid="wallet-selection-list" />;
  },
}));

const render = (onAddWallets = jest.fn(), isOnboardingCompleted = true) => {
  const store = configureStore({
    metamask: {
      syncOffer: {
        sessionId: 'session-1',
        isOnboardingCompleted,
      },
    },
  });
  return renderWithProvider(<AddWallets onAddWallets={onAddWallets} />, store);
};

describe('AddWallets', () => {
  it('renders the heading and description', () => {
    render();

    expect(screen.getByText(messages.add_wallets.message)).toBeInTheDocument();
    expect(
      screen.getByText(messages.add_wallets_desc.message),
    ).toBeInTheDocument();
  });

  it('renders the wallet selection list', () => {
    render();

    expect(screen.getByTestId('wallet-selection-list')).toBeInTheDocument();
  });

  it('shows the selection summary for the preselected accounts', () => {
    render();

    expect(screen.getByTestId('qr-sync-selection-summary')).toHaveTextContent(
      '1 wallet · 2 accounts selected',
    );
  });

  it('disables the import button when nothing is selected', () => {
    render();
    const { onSelectionChange } = mockSelectionList;

    act(() => {
      onSelectionChange?.([]);
    });

    expect(screen.getByTestId('qr-sync-sync-button')).toBeDisabled();
    expect(screen.getByTestId('qr-sync-selection-summary')).toHaveTextContent(
      '0 accounts selected',
    );
  });

  it('disables the import button and shows a message when onboarding is not completed and only private-key accounts are selected', () => {
    render(jest.fn(), false);
    const { onSelectionChange } = mockSelectionList;

    act(() => {
      onSelectionChange?.([mockImportedGroupId]);
    });

    expect(screen.getByTestId('qr-sync-sync-button')).toBeDisabled();
    expect(screen.getByTestId('qr-sync-selection-summary')).toHaveTextContent(
      '1 account selected',
    );
    expect(screen.getByTestId('qr-sync-hd-wallet-required')).toHaveTextContent(
      messages.qrSyncSelectHdWalletRequired.message,
    );
  });

  it('allows syncing only private-key accounts when onboarding is completed', () => {
    render(jest.fn(), true);
    const { onSelectionChange } = mockSelectionList;

    act(() => {
      onSelectionChange?.([mockImportedGroupId]);
    });

    expect(screen.getByTestId('qr-sync-sync-button')).toBeEnabled();
    expect(
      screen.queryByTestId('qr-sync-hd-wallet-required'),
    ).not.toBeInTheDocument();
  });

  it('calls onAddWallets with the selected sync summary when import is clicked', () => {
    const onAddWallets = jest.fn();
    render(onAddWallets);

    fireEvent.click(screen.getByText(messages.qrSyncImportAccountsCta.message));

    expect(onAddWallets).toHaveBeenCalledWith({
      selectedAccountGroupIds: [mockGroupId, mockImportedGroupId],
      syncedAccountCount: 1,
      syncedWalletCount: 1,
    });
  });

  it('shows the original error when onAddWallets rejects', async () => {
    const onAddWallets = jest
      .fn()
      .mockRejectedValue(
        new Error(QrSyncErrorMessages.NEW_USER_REQUIRES_HD_WALLET),
      );
    render(onAddWallets);

    fireEvent.click(screen.getByText(messages.qrSyncImportAccountsCta.message));

    expect(await screen.findByTestId('qr-sync-sync-error')).toHaveTextContent(
      QrSyncErrorMessages.NEW_USER_REQUIRES_HD_WALLET,
    );
  });

  it('clears the sync error on the next attempt', async () => {
    const onAddWallets = jest
      .fn()
      .mockRejectedValueOnce(
        new Error(QrSyncErrorMessages.NEW_USER_REQUIRES_HD_WALLET),
      )
      .mockResolvedValue(undefined);
    render(onAddWallets);

    fireEvent.click(screen.getByText(messages.qrSyncImportAccountsCta.message));

    expect(await screen.findByTestId('qr-sync-sync-error')).toBeInTheDocument();

    fireEvent.click(screen.getByText(messages.qrSyncImportAccountsCta.message));

    await waitFor(() => {
      expect(
        screen.queryByTestId('qr-sync-sync-error'),
      ).not.toBeInTheDocument();
    });
  });
});
