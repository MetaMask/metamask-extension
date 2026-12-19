import React from 'react';
import { cloneDeep } from 'lodash';
import {
  screen,
  fireEvent,
  act,
  waitFor,
  within,
} from '@testing-library/react';
import {
  AccountGroupId,
  AccountGroupType,
  AccountWalletType,
  toAccountWalletId,
} from '@metamask/account-api';
import { KeyringTypes } from '@metamask/keyring-controller';
import { EthAccountType } from '@metamask/keyring-api';
import type { Asset } from '@metamask/assets-controllers';
import {
  MetaMetricsAccountHiddenLocation,
  MetaMetricsAccountRemovedLocation,
  MetaMetricsEventAccountType,
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import { AccountTreeWallets } from '../../../selectors/multichain-accounts/account-tree.types';
import * as accountTreeSelectors from '../../../selectors/multichain-accounts/account-tree';
import * as assetsSelectors from '../../../selectors/assets';
import * as marketStats from '../../../hooks/assets/market-stats';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import configureStore from '../../../store/store';
import mockDefaultState from '../../../../test/data/mock-state.json';
import {
  DEFAULT_ROUTE,
  PREVIOUS_ROUTE,
} from '../../../helpers/constants/routes';
import { enLocale as messages } from '../../../../test/lib/i18n-helpers';
import { setBackgroundConnection } from '../../../store/background-connection';
import type { MultichainAccountCellProps } from '../multichain-account-cell/multichain-account-cell';
import {
  MultichainAccountList,
  MultichainAccountListProps,
} from './multichain-account-list';

const backgroundConnectionMock = new Proxy(
  {},
  {
    get: () => jest.fn().mockResolvedValue(undefined),
  },
);

jest.mock('../../../../shared/lib/sentry', () => ({
  ...jest.requireActual('../../../../shared/lib/sentry'),
  captureException: jest.fn(),
}));

const mockCaptureException = jest.requireMock('../../../../shared/lib/sentry')
  .captureException as jest.Mock;

jest.mock('../../../../shared/lib/trace', () => {
  const actual = jest.requireActual('../../../../shared/lib/trace');
  return {
    ...actual,
    trace: jest.fn(),
    endTrace: jest.fn(),
  };
});

jest.mock('../../../selectors/multichain-accounts/account-tree', () => {
  const actual = jest.requireActual(
    '../../../selectors/multichain-accounts/account-tree',
  );
  return {
    ...actual,
    getAccountGroupsByAddress: jest.fn(),
  };
});

jest.mock('@metamask/chain-agnostic-permission', () => {
  const actual = jest.requireActual('@metamask/chain-agnostic-permission');
  return {
    ...actual,
    isInternalAccountInPermittedAccountIds: jest.fn(),
  };
});

const mockUseNavigate = jest.fn();
let mockLocationKey = 'abc123';
let mockLocationState: Record<string, unknown> | null = null;
jest.mock('react-router-dom', () => {
  return {
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockUseNavigate,
    useLocation: () => ({
      key: mockLocationKey,
      pathname: '/account-list',
      search: '',
      hash: '',
      state: mockLocationState,
    }),
  };
});

const mockGetAccountGroupsByAddress = jest.requireMock(
  '../../../selectors/multichain-accounts/account-tree',
).getAccountGroupsByAddress;

const mockIsInternalAccountInPermittedAccountIds = jest.requireMock(
  '@metamask/chain-agnostic-permission',
).isInternalAccountInPermittedAccountIds;

jest.mock('../../../store/actions', () => {
  const actualActions = jest.requireActual('../../../store/actions');
  return {
    ...actualActions,
    setAccountGroupName: jest.fn().mockImplementation(() => {
      return async function () {
        await Promise.resolve();
        return true;
      };
    }),
    setSelectedMultichainAccount: jest.fn().mockImplementation(() => {
      return async function () {
        await Promise.resolve();
      };
    }),
    setAccountGroupPinned: jest.fn().mockImplementation(() => {
      return async function () {
        await Promise.resolve();
      };
    }),
    // Like the real action, the store is refreshed before the dispatch
    // resolves, which is what `Account Hidden` is built from.
    setAccountGroupHidden: jest
      .fn()
      .mockImplementation((accountGroupId: string, hidden: boolean) => {
        return async function (
          dispatch: (action: unknown) => unknown,
          getState: () => {
            metamask: {
              accountTree: {
                wallets: Record<
                  string,
                  {
                    groups: Record<string, { metadata: { hidden?: boolean } }>;
                  }
                >;
              };
            };
          },
        ) {
          await Promise.resolve();
          const metamask = jest
            .requireActual('lodash')
            .cloneDeep(getState().metamask);
          const { wallets } = metamask.accountTree;
          const walletId = Object.keys(wallets).find((id) =>
            Boolean(wallets[id].groups[accountGroupId]),
          );
          if (walletId) {
            wallets[walletId].groups[accountGroupId].metadata.hidden = hidden;
            dispatch({ type: 'UPDATE_METAMASK_STATE', value: metamask });
          }
        };
      }),
    removeAccount: jest.fn().mockImplementation(() => {
      return async function () {
        await Promise.resolve();
      };
    }),
    forgetDevice: jest.fn().mockImplementation(() => {
      return async function () {
        await Promise.resolve();
      };
    }),
  };
});

const mockDisconnectAccountGroup = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../hooks/useDisconnectAccountGroup', () => ({
  useDisconnectAccountGroup: () => mockDisconnectAccountGroup,
}));

jest.mock('../../../hooks/useAnalytics', () => {
  const mockTrackEvent = jest.fn().mockResolvedValue(undefined);

  return {
    useAnalytics: () => ({
      createEventBuilder: jest.requireActual(
        '../../../../shared/lib/analytics/create-event-builder',
      ).createEventBuilder,
      trackEvent: mockTrackEvent,
    }),
    mockTrackEvent,
  };
});

const mockTrackEvent = jest.requireMock('../../../hooks/useAnalytics')
  .mockTrackEvent as jest.Mock;

const mockSetAccountGroupName = jest.requireMock(
  '../../../store/actions',
).setAccountGroupName;

const mockSetSelectedMultichainAccount = jest.requireMock(
  '../../../store/actions',
).setSelectedMultichainAccount;

const mockSetAccountGroupHidden = jest.requireMock(
  '../../../store/actions',
).setAccountGroupHidden;

const mockSetAccountGroupPinned = jest.requireMock(
  '../../../store/actions',
).setAccountGroupPinned;

const mockRemoveAccount = jest.requireMock(
  '../../../store/actions',
).removeAccount;

const mockForgetDevice = jest.requireMock(
  '../../../store/actions',
).forgetDevice;

const walletRemoveButtonTestId = 'multichain-account-tree-wallet-remove-button';

const popoverOpenSelector = '.mm-popover--open';
const menuButtonSelector = '.multichain-account-cell-popover-menu-button';
const modalHeaderTestId = 'account-edit-modal-header';
const walletHeaderTestId = 'multichain-account-tree-wallet-header';
const accountNameInputTestId = 'account-name-input';

const mockWalletOneEntropySource = '01JKAF3DSGM3AB87EM9N0K41AJ';
const mockWalletTwoEntropySource = '01JKAF3PJ247KAM6C03G5Q0NP8';

const walletOneId = toAccountWalletId(
  AccountWalletType.Entropy,
  mockWalletOneEntropySource,
);
const walletOneGroupId = `${walletOneId}/0` as AccountGroupId;
const walletTwoId = toAccountWalletId(
  AccountWalletType.Entropy,
  mockWalletTwoEntropySource,
);
const walletTwoGroupId = `${walletTwoId}/0` as AccountGroupId;

const privateKeyWalletId = toAccountWalletId(
  AccountWalletType.Keyring,
  'imported',
);
const privateKeyGroupId = `${privateKeyWalletId}/0` as AccountGroupId;
const privateKeyAccountId = 'imported-account-1';
const privateKeyAccountAddress = '0x1111111111111111111111111111111111111111';

const mockWallets = {
  [walletOneId]: {
    id: walletOneId,
    type: AccountWalletType.Entropy,
    metadata: {
      name: 'Wallet 1',
      entropy: {
        id: mockWalletOneEntropySource,
      },
    },
    status: 'ready',
    groups: {
      [walletOneGroupId]: {
        id: walletOneGroupId,
        type: AccountGroupType.MultichainAccount,
        metadata: {
          name: 'Account 1 from wallet 1',
          entropy: {
            groupIndex: 0,
          },
          pinned: false,
          hidden: false,
          lastSelected: 0,
        },
        accounts: ['cf8dace4-9439-4bd4-b3a8-88c821c8fcb3'],
      },
    },
  },
  [walletTwoId]: {
    id: walletTwoId,
    type: AccountWalletType.Entropy,
    metadata: {
      name: 'Wallet 2',
      entropy: {
        id: mockWalletTwoEntropySource,
      },
    },
    groups: {
      [walletTwoGroupId]: {
        id: walletTwoGroupId,
        type: AccountGroupType.MultichainAccount,
        metadata: {
          name: 'Account 1 from wallet 2',
          entropy: {
            groupIndex: 0,
          },
          pinned: false,
          hidden: false,
          lastSelected: 0,
        },
        accounts: ['784225f4-d30b-4e77-a900-c8bbce735b88'],
      },
    },
  },
} as AccountTreeWallets;

const mockWalletsWithPrivateKey = {
  ...mockWallets,
  [privateKeyWalletId]: {
    id: privateKeyWalletId,
    type: AccountWalletType.Keyring,
    status: 'ready',
    metadata: {
      name: 'Imported',
      keyring: {
        type: KeyringTypes.simple,
      },
    },
    groups: {
      [privateKeyGroupId]: {
        id: privateKeyGroupId,
        type: AccountGroupType.SingleAccount,
        metadata: {
          name: 'Imported Account 1',
          pinned: false,
          hidden: false,
          lastSelected: 0,
        },
        accounts: [privateKeyAccountId] as [string],
      },
    },
  },
} as AccountTreeWallets;

const hardwareWalletId = toAccountWalletId(AccountWalletType.Keyring, 'ledger');
const hardwareGroupId = `${hardwareWalletId}/0` as AccountGroupId;

// A keyring wallet that is not an imported private key, so its accounts cannot
// be deleted from the list.
const mockWalletsWithHardwareKeyring = {
  ...mockWallets,
  [hardwareWalletId]: {
    id: hardwareWalletId,
    type: AccountWalletType.Keyring,
    status: 'ready',
    metadata: {
      name: 'Ledger',
      keyring: {
        type: KeyringTypes.ledger,
      },
    },
    groups: {
      [hardwareGroupId]: {
        id: hardwareGroupId,
        type: AccountGroupType.SingleAccount,
        metadata: {
          name: 'Ledger Account 1',
          pinned: false,
          hidden: false,
          lastSelected: 0,
        },
        accounts: ['ledger-account-1'] as [string],
      },
    },
  },
} as AccountTreeWallets;

const stateWithPrivateKeyAccount = {
  ...mockDefaultState,
  metamask: {
    ...mockDefaultState.metamask,
    internalAccounts: {
      ...mockDefaultState.metamask.internalAccounts,
      accounts: {
        ...mockDefaultState.metamask.internalAccounts.accounts,
        [privateKeyAccountId]: {
          address: privateKeyAccountAddress,
          id: privateKeyAccountId,
          metadata: {
            importTime: 0,
            name: 'Imported Account 1',
            keyring: {
              type: KeyringTypes.simple,
            },
          },
          options: {},
          methods: [],
          scopes: ['eip155:0'],
          type: 'eip155:eoa',
        },
      },
    },
  },
};

describe('MultichainAccountList', () => {
  const defaultProps: MultichainAccountListProps = {
    wallets: mockWallets,
    selectedAccountGroups: [walletOneGroupId],
  };

  const renderComponent = (props = {}, state = mockDefaultState) => {
    const store = configureStore(state);

    return renderWithProvider(
      <MultichainAccountList {...defaultProps} {...props} />,
      store,
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockLocationKey = 'abc123';
    mockLocationState = null;
    setBackgroundConnection(backgroundConnectionMock as never);
    mockGetAccountGroupsByAddress.mockReturnValue([]);
    mockIsInternalAccountInPermittedAccountIds.mockReturnValue(false);
  });

  it('renders wallet headers and account cells correctly', () => {
    renderComponent();

    expect(screen.getByText('Wallet 1')).toBeInTheDocument();
    expect(screen.getByText('Wallet 2')).toBeInTheDocument();

    const walletHeaders = screen.getAllByTestId(walletHeaderTestId);
    expect(walletHeaders).toHaveLength(2);

    expect(
      screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
    ).toBeInTheDocument();

    expect(screen.getByText('Account 1 from wallet 1')).toBeInTheDocument();
    expect(screen.getByText('Account 1 from wallet 2')).toBeInTheDocument();
  });

  it('renders a provided account cell instead of the default cell', () => {
    const CustomAccountCell = ({
      accountId,
      accountName,
    }: MultichainAccountCellProps) => (
      <div data-testid={`custom-account-cell-${accountId}`}>{accountName}</div>
    );

    renderComponent({ accountCellComponent: CustomAccountCell });

    expect(
      screen.getByTestId(`custom-account-cell-${walletOneGroupId}`),
    ).toHaveTextContent('Account 1 from wallet 1');
    expect(
      screen.queryByTestId(`multichain-account-cell-${walletOneGroupId}`),
    ).not.toBeInTheDocument();
  });

  it('renders no balance for account groups with no fetched balance', () => {
    renderComponent();

    // Balances are only fetched eagerly for the selected account group, and an
    // unfetched group aggregates to 0 just like an empty one. Rendering "$0.00"
    // would read as "your funds are gone", so nothing is rendered instead.
    expect(screen.queryAllByTestId('balance-display')).toHaveLength(0);
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
  });

  it('updates the account balance with the streamed price', () => {
    const assetId = 'eip155:1/slip44:60';
    const asset: Asset = {
      accountType: EthAccountType.Eoa,
      accountId: 'account-1',
      assetId: '0x0000000000000000000000000000000000000000',
      balance: '1',
      rawBalance: '0x0de0b6b3a7640000',
      fiat: { balance: 38.02, currency: 'usd', conversionRate: 38.02 },
      isNative: true,
      chainId: '0x1',
      image: '',
      name: 'Ethereum',
      symbol: 'ETH',
      address: '0x0000000000000000000000000000000000000000',
      decimals: 18,
    };
    const balanceSpy = jest
      .spyOn(assetsSelectors, 'selectBalanceForAllWallets')
      .mockReturnValue({
        wallets: {
          [walletOneId]: {
            walletId: walletOneId,
            totalBalanceInUserCurrency: 38.02,
            userCurrency: 'usd',
            groups: {
              [walletOneGroupId]: {
                walletId: walletOneId,
                groupId: walletOneGroupId,
                totalBalanceInUserCurrency: 38.02,
                userCurrency: 'usd',
              },
            },
          },
        },
        totalBalanceInUserCurrency: 38.02,
        userCurrency: 'usd',
      });
    const allAssetsByGroup: ReturnType<
      typeof assetsSelectors.getAssetsByAllAccountGroups
    > = {
      [walletOneGroupId]: { '0x1': [asset] },
    };
    const allAssetsSpy = jest
      .spyOn(assetsSelectors, 'getAssetsByAllAccountGroups')
      .mockReturnValue(allAssetsByGroup);

    const selectedGroupAssets: ReturnType<
      typeof assetsSelectors.getAssetsBySelectedAccountGroup
    > = {
      '0x1': [asset],
    };
    const selectedAssetsSpy = jest
      .spyOn(assetsSelectors, 'getAssetsBySelectedAccountGroup')
      .mockReturnValue(selectedGroupAssets);

    const selectedGroupSpy = jest
      .spyOn(accountTreeSelectors, 'getSelectedAccountGroup')
      .mockReturnValue(walletOneGroupId);

    const assetsByGroupForLiveTotals: ReturnType<
      typeof assetsSelectors.getAssetsByAccountGroupForLiveTotals
    > = {
      [walletOneGroupId]: { '0x1': [asset] },
    };
    const assetsByGroupForLiveTotalsSpy = jest
      .spyOn(assetsSelectors, 'getAssetsByAccountGroupForLiveTotals')
      .mockReturnValue(assetsByGroupForLiveTotals);
    const livePricesSpy = jest
      .spyOn(marketStats, 'useMarketStats')
      .mockImplementation((select?: unknown) => {
        const quotes = new Map([[assetId, { price: 38 }]]);
        if (select && typeof select === 'function') {
          return select(quotes);
        }
        return quotes;
      });

    try {
      renderComponent();

      // Polled total is $38.02. The streamed price is $38, so the cell matches
      // the header total instead of staying on the last poll.
      expect(screen.getByTestId('balance-display')).toHaveTextContent('$38.00');
    } finally {
      balanceSpy.mockRestore();
      allAssetsSpy.mockRestore();
      selectedAssetsSpy.mockRestore();
      selectedGroupSpy.mockRestore();
      assetsByGroupForLiveTotalsSpy.mockRestore();
      livePricesSpy.mockRestore();
    }
  });

  it('does not render wallet headers based on prop', () => {
    renderComponent({ displayWalletHeader: false });

    expect(screen.queryByText('Wallet 1')).not.toBeInTheDocument();
    expect(screen.queryByText('Wallet 2')).not.toBeInTheDocument();
    expect(
      screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
    ).toBeInTheDocument();

    expect(screen.getByText('Account 1 from wallet 1')).toBeInTheDocument();
    expect(screen.getByText('Account 1 from wallet 2')).toBeInTheDocument();
  });

  it('marks only the selected account with a check icon and dispatches action on click', async () => {
    renderComponent();

    // With default props, checkboxes should not be shown (showAccountCheckbox defaults to false)
    // Check that no checkboxes are present
    const checkboxes = screen.queryAllByRole('checkbox');
    expect(checkboxes).toHaveLength(0);

    // Selected account should have is-selected class
    const selectedCell = screen.getByTestId(
      `multichain-account-cell-${walletOneGroupId}`,
    );
    expect(selectedCell).toHaveClass('is-selected');

    // Find and click the second account cell (wallet two)
    const accountCell = screen.getByTestId(
      `multichain-account-cell-${walletTwoGroupId}`,
    );
    // useTransition schedules pending-state updates that must flush inside act
    await act(async () => {
      fireEvent.click(accountCell);
    });

    // Verify that the action was dispatched with the correct account group ID
    expect(mockSetSelectedMultichainAccount).toHaveBeenCalledWith(
      walletTwoGroupId,
    );
    expect(mockUseNavigate).toHaveBeenCalledWith(PREVIOUS_ROUTE);
  });

  it('navigates home when the account list has no in-app history', async () => {
    mockLocationKey = 'default';
    renderComponent();

    const accountCell = screen.getByTestId(
      `multichain-account-cell-${walletTwoGroupId}`,
    );
    await act(async () => {
      fireEvent.click(accountCell);
    });

    expect(mockSetSelectedMultichainAccount).toHaveBeenCalledWith(
      walletTwoGroupId,
    );
    expect(mockUseNavigate).toHaveBeenCalledWith(DEFAULT_ROUTE, {
      replace: true,
    });
  });

  it('switches account without navigating when shouldNavigateOnSelect is false', async () => {
    renderComponent({ shouldNavigateOnSelect: false });

    const accountCell = screen.getByTestId(
      `multichain-account-cell-${walletTwoGroupId}`,
    );
    await act(async () => {
      fireEvent.click(accountCell);
    });

    expect(mockSetSelectedMultichainAccount).toHaveBeenCalledWith(
      walletTwoGroupId,
    );
    expect(mockUseNavigate).not.toHaveBeenCalled();
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.NavAccountSwitched,
      }),
    );
  });

  it('does not wrap custom handleAccountClick in the default switch transition gate', async () => {
    const customHandleAccountClick = jest.fn();
    renderComponent({
      handleAccountClick: customHandleAccountClick,
    });

    const accountCell = screen.getByTestId(
      `multichain-account-cell-${walletTwoGroupId}`,
    );
    await act(async () => {
      fireEvent.click(accountCell);
    });

    expect(customHandleAccountClick).toHaveBeenCalledWith(walletTwoGroupId);
    expect(mockSetSelectedMultichainAccount).not.toHaveBeenCalled();
    expect(mockUseNavigate).not.toHaveBeenCalled();
  });

  it('updates selected account when selectedAccountGroup changes', () => {
    const { rerender } = renderComponent();

    // With default props, no checkboxes should be shown (showAccountCheckbox defaults to false)
    let checkboxes = screen.queryAllByRole('checkbox');
    expect(checkboxes).toHaveLength(0);

    // Selected account should have is-selected class
    let selectedCell = screen.getByTestId(
      `multichain-account-cell-${walletOneGroupId}`,
    );
    expect(selectedCell).toHaveClass('is-selected');

    // Change the selected account to wallet two
    rerender(
      <MultichainAccountList
        wallets={mockWallets}
        selectedAccountGroups={[walletTwoGroupId]}
      />,
    );

    // Still no checkboxes should be present
    checkboxes = screen.queryAllByRole('checkbox');
    expect(checkboxes).toHaveLength(0);

    // Now wallet two should have the is-selected class
    selectedCell = screen.getByTestId(
      `multichain-account-cell-${walletTwoGroupId}`,
    );
    expect(selectedCell).toHaveClass('is-selected');
  });

  it('shows no checkboxes when selectedAccountGroups is empty', () => {
    renderComponent({ selectedAccountGroups: [] });

    // No checkboxes should be present
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('handles multiple account groups within a single wallet', () => {
    const secondGroupId = `${walletOneId}/1`;
    const multiGroupWallets = {
      [walletOneId]: {
        ...mockWallets[walletOneId],
        groups: {
          [walletOneGroupId]: {
            ...mockWallets[walletOneId].groups[walletOneGroupId],
          },
          [secondGroupId]: {
            id: secondGroupId,
            metadata: {
              name: 'Account 2 from wallet 1',
            },
            accounts: ['784225f4-d30b-4e77-a900-c8bbce735b88'],
          },
        },
      },
    };

    renderComponent(
      { wallets: multiGroupWallets },
      {
        ...mockDefaultState,
        metamask: {
          ...mockDefaultState.metamask,
          accountTree: {
            ...mockDefaultState.metamask.accountTree,
            // @ts-expect-error - multiGroupWallets does not follow the exact structure due to test simplification
            wallets: multiGroupWallets,
          },
        },
      },
    );

    // With displayWalletHeader=true (default), wallet header should be shown
    expect(screen.queryAllByTestId(walletHeaderTestId)).toHaveLength(1);
    expect(
      screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(`multichain-account-cell-${secondGroupId}`),
    ).toBeInTheDocument();

    expect(screen.getByText('Account 1 from wallet 1')).toBeInTheDocument();
    expect(screen.getByText('Account 2 from wallet 1')).toBeInTheDocument();
  });

  it('opens account rename modal when clicking rename in menu and handles form submission', async () => {
    renderComponent();

    // Find the menu button for the first account and click it
    const menuButton = document.querySelector(menuButtonSelector);
    expect(menuButton).toBeInTheDocument();

    await act(async () => {
      if (menuButton) {
        fireEvent.click(menuButton);
      }
    });

    // Find the popover
    const popover = document.querySelector(popoverOpenSelector);
    expect(popover).toBeInTheDocument();

    // Find all menu items within the popover
    const menuItems = popover
      ? within(popover as HTMLElement).getAllByText(/\w+/u)
      : [];

    // Find the "Rename" option by text
    const renameOption = menuItems.find(
      (item) => item.textContent === 'Rename',
    );
    expect(renameOption).toBeInTheDocument();

    await act(async () => {
      if (renameOption) {
        fireEvent.click(renameOption);
      }
    });

    // Verify the modal is open by finding the modal header
    const modalHeader = screen.getByTestId(modalHeaderTestId);
    expect(modalHeader).toBeInTheDocument();

    // Find the header text inside the modal
    const headerText = within(modalHeader).getByText(
      messages.renameAccount.message,
    );
    expect(headerText).toBeInTheDocument();

    // Find the actual input element directly
    const inputContainer = screen.getByTestId(accountNameInputTestId);
    // Get the input element inside the container using a more direct selector
    const inputElement = inputContainer.querySelector('input');
    expect(inputElement).toBeInTheDocument();

    // Enter a new name
    const newAccountName = 'Renamed Account';
    await act(async () => {
      if (inputElement) {
        fireEvent.change(inputElement, { target: { value: newAccountName } });
      }
    });

    // Find and click the confirmation button
    const confirmButton = screen.getByText(messages.save.message);
    expect(confirmButton).toBeInTheDocument();

    // The button should no longer be disabled after entering text
    expect(confirmButton).not.toBeDisabled();

    await act(async () => {
      fireEvent.click(confirmButton);
    });

    // Verify the action was dispatched with the correct parameters
    expect(mockSetAccountGroupName).toHaveBeenCalledWith(
      walletOneGroupId,
      newAccountName,
    );

    // Verify the modal is closed after submission
    expect(
      screen.queryByTestId(accountNameInputTestId),
    ).not.toBeInTheDocument();
  });

  it('opens account rename modal and closes it without saving', async () => {
    renderComponent();

    // Find the menu button for the first account and click it
    const menuButton = document.querySelector(menuButtonSelector);
    expect(menuButton).toBeInTheDocument();

    await act(async () => {
      if (menuButton) {
        fireEvent.click(menuButton);
      }
    });

    // Find the popover
    const popover = document.querySelector(popoverOpenSelector);
    expect(popover).toBeInTheDocument();

    // Find all menu items within the popover
    const menuItems = popover
      ? within(popover as HTMLElement).getAllByText(/\w+/u)
      : [];

    // Find the "Rename" option by text
    const renameOption = menuItems.find(
      (item) => item.textContent === 'Rename',
    );
    expect(renameOption).toBeInTheDocument();

    await act(async () => {
      if (renameOption) {
        fireEvent.click(renameOption);
      }
    });

    // Verify that the modal is open
    const modalHeader = screen.getByTestId(modalHeaderTestId);
    expect(modalHeader).toBeInTheDocument();

    // Find the close button by aria-label
    const closeButton = screen.getByLabelText(messages.close.message);
    expect(closeButton).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(closeButton);
    });

    // Verify the modal is closed and action was not called
    expect(
      screen.queryByTestId(accountNameInputTestId),
    ).not.toBeInTheDocument();
    expect(mockSetAccountGroupName).not.toHaveBeenCalled();
  });

  describe('Add account button', () => {
    it('renders an add account button for hardware wallets', () => {
      renderComponent({ wallets: mockWalletsWithHardwareKeyring });

      expect(
        screen.getAllByTestId('add-multichain-account-button'),
      ).toHaveLength(2);
      expect(
        screen.getByTestId('add-hardware-wallet-account-button'),
      ).toBeInTheDocument();
    });

    it('does not render an add account button for private key wallets', () => {
      renderComponent({ wallets: mockWalletsWithPrivateKey });

      expect(
        screen.queryByTestId('add-hardware-wallet-account-button'),
      ).not.toBeInTheDocument();
    });

    it('does not render add account buttons in search mode', () => {
      renderComponent({
        wallets: mockWalletsWithHardwareKeyring,
        isInSearchMode: true,
      });

      expect(
        screen.queryByTestId('add-multichain-account-button'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('add-hardware-wallet-account-button'),
      ).not.toBeInTheDocument();
    });
  });

  describe('Menu state management', () => {
    it('opens menu for specific account when menu button is clicked', async () => {
      renderComponent();

      // Initially no menus should be open
      expect(
        document.querySelector(popoverOpenSelector),
      ).not.toBeInTheDocument();

      // Click first account's menu button
      const firstMenuButton = document.querySelector(menuButtonSelector);
      expect(firstMenuButton).toBeInTheDocument();

      await act(async () => {
        if (firstMenuButton) {
          fireEvent.click(firstMenuButton);
        }
      });

      // Menu should now be open
      expect(document.querySelector(popoverOpenSelector)).toBeInTheDocument();
    });

    it('closes menu when same menu button is clicked twice', async () => {
      renderComponent();

      const menuButton = document.querySelector(menuButtonSelector);
      expect(menuButton).toBeInTheDocument();

      // Click to open
      await act(async () => {
        if (menuButton) {
          fireEvent.click(menuButton);
        }
      });
      expect(document.querySelector(popoverOpenSelector)).toBeInTheDocument();

      // Click again to close
      await act(async () => {
        if (menuButton) {
          fireEvent.click(menuButton);
        }
      });
      expect(
        document.querySelector(popoverOpenSelector),
      ).not.toBeInTheDocument();
    });

    it('switches between menus when different menu buttons are clicked', async () => {
      renderComponent();

      const menuButtons = document.querySelectorAll(menuButtonSelector);
      expect(menuButtons.length).toBeGreaterThanOrEqual(2);

      // Click first menu button
      await act(async () => {
        fireEvent.click(menuButtons[0]);
      });

      const openPopover = document.querySelector(popoverOpenSelector);
      expect(openPopover).toBeInTheDocument();

      // Click second menu button
      await act(async () => {
        fireEvent.click(menuButtons[1]);
      });

      // Should still have exactly one open popover (switched to second menu)
      const openPopovers = document.querySelectorAll(popoverOpenSelector);
      expect(openPopovers).toHaveLength(1);
    });
  });

  describe('Checkbox functionality', () => {
    it('displays checkboxes when showAccountCheckbox is true', () => {
      renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: true,
      });

      // Check that checkboxes are rendered for both accounts
      const checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes).toHaveLength(2);
    });

    it('does not display checkboxes when showAccountCheckbox is false', () => {
      renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: false,
      });

      // Check that no checkboxes are rendered
      const checkboxes = screen.queryAllByRole('checkbox');
      expect(checkboxes).toHaveLength(0);
    });

    it('shows correct checkbox states based on selected accounts', () => {
      renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: true,
      });

      const checkboxes = screen.getAllByRole('checkbox');

      // First checkbox (wallet one) should be checked
      expect(checkboxes[0]).toBeChecked();

      // Second checkbox (wallet two) should not be checked
      expect(checkboxes[1]).not.toBeChecked();
    });

    it('shows correct checkbox states when multiple accounts are selected', () => {
      renderComponent({
        selectedAccountGroups: [walletOneGroupId, walletTwoGroupId],
        showAccountCheckbox: true,
      });

      const checkboxes = screen.getAllByRole('checkbox');

      // Both checkboxes should be checked
      expect(checkboxes[0]).toBeChecked();
      expect(checkboxes[1]).toBeChecked();
    });

    it('handles checkbox click to select unselected account', () => {
      renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: true,
      });

      const checkboxes = screen.getAllByRole('checkbox');

      // Click the unchecked checkbox (wallet two)
      fireEvent.click(checkboxes[1]);

      // Verify that the action was dispatched with the correct account group ID
      expect(mockSetSelectedMultichainAccount).toHaveBeenCalledWith(
        walletTwoGroupId,
      );
      expect(mockUseNavigate).toHaveBeenCalledWith(PREVIOUS_ROUTE);
    });

    it('invokes toggle handler only once when checkbox is clicked', () => {
      const handleAccountClick = jest.fn();

      renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: true,
        handleAccountClick,
      });

      fireEvent.click(screen.getAllByRole('checkbox')[1]);

      expect(handleAccountClick).toHaveBeenCalledTimes(1);
      expect(handleAccountClick).toHaveBeenCalledWith(walletTwoGroupId);
    });

    it('handles checkbox click to deselect selected account', () => {
      renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: true,
      });

      const checkboxes = screen.getAllByRole('checkbox');

      // Click the checked checkbox (wallet one)
      fireEvent.click(checkboxes[0]);

      // Verify that the action was dispatched with the correct account group ID
      expect(mockSetSelectedMultichainAccount).toHaveBeenCalledWith(
        walletOneGroupId,
      );
      expect(mockUseNavigate).toHaveBeenCalledWith(PREVIOUS_ROUTE);
    });

    it('updates checkbox states when selectedAccountGroups prop changes', () => {
      const { rerender } = renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: true,
      });

      let checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes[0]).toBeChecked();
      expect(checkboxes[1]).not.toBeChecked();

      // Change selection to wallet two
      rerender(
        <MultichainAccountList
          wallets={mockWallets}
          selectedAccountGroups={[walletTwoGroupId]}
          showAccountCheckbox={true}
        />,
      );

      checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes[0]).not.toBeChecked();
      expect(checkboxes[1]).toBeChecked();
    });

    it('removes checkboxes when showAccountCheckbox becomes false', () => {
      const { rerender } = renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: true,
      });

      // Initially checkboxes should be present
      expect(screen.getAllByRole('checkbox')).toHaveLength(2);

      // Change showAccountCheckbox to false
      rerender(
        <MultichainAccountList
          wallets={mockWallets}
          selectedAccountGroups={[walletOneGroupId]}
          showAccountCheckbox={false}
        />,
      );

      // Checkboxes should be removed
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it('shows checkboxes when showAccountCheckbox becomes true', () => {
      const { rerender } = renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: false,
      });

      // Initially no checkboxes should be present
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

      // Change showAccountCheckbox to true
      rerender(
        <MultichainAccountList
          wallets={mockWallets}
          selectedAccountGroups={[walletOneGroupId]}
          showAccountCheckbox={true}
        />,
      );

      // Checkboxes should now be present
      expect(screen.getAllByRole('checkbox')).toHaveLength(2);
      expect(screen.getAllByRole('checkbox')[0]).toBeChecked();
      expect(screen.getAllByRole('checkbox')[1]).not.toBeChecked();
    });

    it('shows is-selected class or checkboxes based on showAccountCheckbox prop', () => {
      const { rerender } = renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: false,
      });

      // With checkboxes disabled, is-selected class should be present
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
      const selectedCell = screen.getByTestId(
        `multichain-account-cell-${walletOneGroupId}`,
      );
      expect(selectedCell).toHaveClass('is-selected');

      // Enable checkboxes
      rerender(
        <MultichainAccountList
          wallets={mockWallets}
          selectedAccountGroups={[walletOneGroupId]}
          showAccountCheckbox={true}
        />,
      );

      // Now checkboxes should be visible
      expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    });

    it('hides account menu (3 dots) when showAccountCheckbox is true', () => {
      const { rerender } = renderComponent({
        selectedAccountGroups: [walletOneGroupId],
        showAccountCheckbox: false,
      });

      // With checkboxes disabled, menu buttons should be visible
      let menuButtons = document.querySelectorAll(menuButtonSelector);
      expect(menuButtons.length).toBe(2);

      // Enable checkboxes
      rerender(
        <MultichainAccountList
          wallets={mockWallets}
          selectedAccountGroups={[walletOneGroupId]}
          showAccountCheckbox={true}
        />,
      );

      // With checkboxes enabled, menu buttons should be hidden
      menuButtons = document.querySelectorAll(menuButtonSelector);
      expect(menuButtons.length).toBe(0);
    });
  });

  describe('Connection Status', () => {
    it('does not show connection status when showConnectionStatus is false', () => {
      renderComponent({
        showConnectionStatus: false,
      });

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();

      // Connection badge dot and tooltip should not render when disabled
      expect(
        screen.queryAllByTestId('multichain-badge-status__tooltip'),
      ).toHaveLength(0);
      expect(
        document.querySelectorAll('.multichain-badge-status__badge').length,
      ).toBe(0);
    });

    it('shows connected status for selected connected account', () => {
      mockGetAccountGroupsByAddress.mockReturnValue([
        {
          id: walletOneGroupId,
          accounts: [{ address: '0x123' }],
        },
      ]);
      mockIsInternalAccountInPermittedAccountIds.mockReturnValue(true);

      renderComponent({
        showConnectionStatus: true,
        selectedAccountGroups: [walletOneGroupId],
      });

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();

      expect(mockGetAccountGroupsByAddress).toHaveBeenCalled();

      // BadgeStatus should be rendered for both accounts
      const badgeStatuses = screen.getAllByTestId('multichain-badge-status');
      expect(badgeStatuses).toHaveLength(2);

      // The selected account (walletOneGroupId) should show as connected/active
      // The connected account cell should have specific styling indicating active status
      expect(mockIsInternalAccountInPermittedAccountIds).toHaveBeenCalled();
    });

    it('shows connected to another account status for non-selected connected account', () => {
      mockGetAccountGroupsByAddress.mockReturnValue([
        {
          id: walletTwoGroupId,
          accounts: [{ address: '0x456' }],
        },
      ]);
      mockIsInternalAccountInPermittedAccountIds.mockReturnValue(true);

      renderComponent({
        showConnectionStatus: true,
        selectedAccountGroups: [walletOneGroupId], // Only wallet one is selected
      });

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();

      expect(mockGetAccountGroupsByAddress).toHaveBeenCalled();

      // BadgeStatus should be rendered for both accounts
      const badgeStatuses = screen.getAllByTestId('multichain-badge-status');
      expect(badgeStatuses).toHaveLength(2);

      // Wallet two is connected but not selected, wallet one is selected but not connected
      // This test verifies that connection status is displayed correctly for both scenarios
      expect(mockIsInternalAccountInPermittedAccountIds).toHaveBeenCalled();
    });
  });
  describe('Pinned accounts section', () => {
    it('renders pinned section when there are pinned accounts', () => {
      const walletsWithPinnedAccounts = {
        [walletOneId]: {
          ...mockWallets[walletOneId],
          groups: {
            [walletOneGroupId]: {
              ...mockWallets[walletOneId].groups[walletOneGroupId],
              metadata: {
                ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
                pinned: true,
              },
            },
          },
        },
        [walletTwoId]: {
          ...mockWallets[walletTwoId],
          groups: {
            [walletTwoGroupId]: {
              ...mockWallets[walletTwoId].groups[walletTwoGroupId],
              metadata: {
                ...mockWallets[walletTwoId].groups[walletTwoGroupId].metadata,
                pinned: true,
              },
            },
          },
        },
      };

      renderComponent({ wallets: walletsWithPinnedAccounts });

      // Pinned section header should be present
      expect(screen.getByText(messages.pinned.message)).toBeInTheDocument();

      // Pinned accounts should be rendered
      expect(screen.getByText('Account 1 from wallet 1')).toBeInTheDocument();
      expect(screen.getByText('Account 1 from wallet 2')).toBeInTheDocument();
    });

    it('shows pinned section even with one pinned account', () => {
      const walletsWithOnePinnedAccount = {
        [walletOneId]: {
          ...mockWallets[walletOneId],
          groups: {
            [walletOneGroupId]: {
              ...mockWallets[walletOneId].groups[walletOneGroupId],
              metadata: {
                ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
                pinned: true,
              },
            },
          },
        },
        [walletTwoId]: mockWallets[walletTwoId],
      };

      renderComponent({ wallets: walletsWithOnePinnedAccount });

      // Pinned section header should be present even with just 1 pinned account
      expect(screen.getByText(messages.pinned.message)).toBeInTheDocument();
      expect(screen.getByText('Account 1 from wallet 1')).toBeInTheDocument();
    });

    it('excludes pinned accounts from their wallet sections', () => {
      const walletsWithPinnedAccount = {
        [walletOneId]: {
          ...mockWallets[walletOneId],
          groups: {
            [walletOneGroupId]: {
              ...mockWallets[walletOneId].groups[walletOneGroupId],
              metadata: {
                ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
                pinned: true,
              },
            },
          },
        },
        [walletTwoId]: {
          ...mockWallets[walletTwoId],
          groups: {
            [walletTwoGroupId]: {
              ...mockWallets[walletTwoId].groups[walletTwoGroupId],
              metadata: {
                ...mockWallets[walletTwoId].groups[walletTwoGroupId].metadata,
                pinned: true,
              },
            },
          },
        },
      };

      renderComponent(
        { wallets: walletsWithPinnedAccount },
        {
          ...mockDefaultState,
          metamask: {
            ...mockDefaultState.metamask,
            accountTree: {
              ...mockDefaultState.metamask.accountTree,
              // @ts-expect-error - walletsWithPinnedAccount does not follow the exact structure due to test simplification
              wallets: walletsWithPinnedAccount,
            },
          },
        },
      );

      // Pinned section should exist
      expect(screen.getByText(messages.pinned.message)).toBeInTheDocument();

      // Wallet headers should still be present
      const walletHeaders = screen.getAllByTestId(walletHeaderTestId);
      expect(walletHeaders).toHaveLength(2);
      expect(
        within(walletHeaders[0]).getByText('Wallet 1'),
      ).toBeInTheDocument();
      expect(
        within(walletHeaders[1]).getByText('Wallet 2'),
      ).toBeInTheDocument();

      // Accounts should appear in pinned section, not in wallet sections
      // Only match the actual account cells, not indicators or accessories
      // Regex matches entropy:ID/number but not -selected-indicator or other suffixes
      const accountCells = screen.getAllByTestId(
        /^multichain-account-cell-entropy:[^/]+\/\d+$/u,
      );
      // Should be 2 accounts total (both in pinned section)
      expect(accountCells.length).toBe(2);
    });

    it('shows wallet headers when there is one wallet with pinned accounts', () => {
      const walletsWithOnePinnedAccount = {
        [walletOneId]: {
          ...mockWallets[walletOneId],
          groups: {
            [walletOneGroupId]: {
              ...mockWallets[walletOneId].groups[walletOneGroupId],
              metadata: {
                ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
                pinned: true,
              },
            },
          },
        },
      };

      renderComponent(
        { wallets: walletsWithOnePinnedAccount },
        {
          ...mockDefaultState,
          metamask: {
            ...mockDefaultState.metamask,
            accountTree: {
              ...mockDefaultState.metamask.accountTree,
              // @ts-expect-error - walletsWithOnePinnedAccount does not follow the exact structure due to test simplification
              wallets: walletsWithOnePinnedAccount,
            },
          },
        },
      );

      // With one wallet but pinned accounts, wallet header should be shown
      const walletHeader = screen.getByTestId(walletHeaderTestId);
      expect(walletHeader).toBeInTheDocument();
      // Wallet name should be in the header
      expect(within(walletHeader).getByText('Wallet 1')).toBeInTheDocument();
      expect(screen.getByText(messages.pinned.message)).toBeInTheDocument();
    });
  });

  describe('Hidden accounts', () => {
    const walletsWithHiddenAccount = {
      [walletOneId]: mockWallets[walletOneId],
      [walletTwoId]: {
        ...mockWallets[walletTwoId],
        groups: {
          [walletTwoGroupId]: {
            ...mockWallets[walletTwoId].groups[walletTwoGroupId],
            metadata: {
              ...mockWallets[walletTwoId].groups[walletTwoGroupId].metadata,
              hidden: true,
            },
          },
        },
      },
    } as AccountTreeWallets;

    it('does not render hidden accounts outside edit mode', () => {
      renderComponent({ wallets: walletsWithHiddenAccount });

      expect(screen.getByText('Account 1 from wallet 1')).toBeInTheDocument();
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).not.toBeInTheDocument();
    });

    it('does not render a separate hidden accounts section', () => {
      renderComponent({ wallets: walletsWithHiddenAccount });

      expect(
        screen.queryByTestId('multichain-account-tree-hidden-header'),
      ).not.toBeInTheDocument();
    });

    it('does not render an account that is both pinned and hidden', () => {
      const walletsWithPinnedHiddenAccount = {
        ...mockWallets,
        [walletOneId]: {
          ...mockWallets[walletOneId],
          groups: {
            [walletOneGroupId]: {
              ...mockWallets[walletOneId].groups[walletOneGroupId],
              metadata: {
                ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
                pinned: true,
                hidden: true,
              },
            },
          },
        },
      } as AccountTreeWallets;

      renderComponent({ wallets: walletsWithPinnedHiddenAccount });

      expect(
        screen.queryByText(messages.pinned.message),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).not.toBeInTheDocument();
    });

    it('keeps a wallet listed when every one of its accounts is hidden', () => {
      renderComponent({ wallets: walletsWithHiddenAccount });

      expect(screen.getByText('Wallet 1')).toBeInTheDocument();
      expect(screen.getByText('Wallet 2')).toBeInTheDocument();
    });
  });

  describe('Collapsible section headers', () => {
    it('collapses wallet section when wallet header is clicked', async () => {
      renderComponent();

      // Both wallet accounts should be visible initially
      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();

      // Click the first wallet header to collapse it
      const walletHeaders = screen.getAllByTestId(walletHeaderTestId);
      await act(async () => {
        fireEvent.click(walletHeaders[0]);
      });

      // Wallet 1's account should no longer be visible
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).not.toBeInTheDocument();

      // Wallet 2's account should still be visible
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();
    });

    it('collapses pinned section when pinned header is clicked', async () => {
      const walletsWithPinnedAccount = {
        [walletOneId]: {
          ...mockWallets[walletOneId],
          groups: {
            [walletOneGroupId]: {
              ...mockWallets[walletOneId].groups[walletOneGroupId],
              metadata: {
                ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
                pinned: true,
              },
            },
          },
        },
        [walletTwoId]: mockWallets[walletTwoId],
      };

      renderComponent({ wallets: walletsWithPinnedAccount });

      // Pinned account should be visible initially
      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toBeInTheDocument();

      // Click the pinned header to collapse it
      const pinnedHeader = screen.getByTestId(
        'multichain-account-tree-pinned-header',
      );
      await act(async () => {
        fireEvent.click(pinnedHeader);
      });

      // Pinned account should no longer be visible
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).not.toBeInTheDocument();

      // Wallet 2's account should still be visible
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();
    });

    it('multiple sections can be collapsed independently', async () => {
      renderComponent();

      // Both wallet accounts should be visible initially
      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();

      const walletHeaders = screen.getAllByTestId(walletHeaderTestId);

      // Collapse Wallet 1
      await act(async () => {
        fireEvent.click(walletHeaders[0]);
      });

      // Wallet 1 collapsed, Wallet 2 still visible
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).toBeInTheDocument();

      // Collapse Wallet 2
      await act(async () => {
        fireEvent.click(walletHeaders[1]);
      });

      // Both wallets now collapsed
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).not.toBeInTheDocument();

      // Expand Wallet 1 again
      await act(async () => {
        fireEvent.click(walletHeaders[0]);
      });

      // Wallet 1 now visible, Wallet 2 still collapsed
      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).not.toBeInTheDocument();
    });
  });

  describe('Edit mode', () => {
    const walletsWithHiddenAccount = {
      [walletOneId]: mockWallets[walletOneId],
      [walletTwoId]: {
        ...mockWallets[walletTwoId],
        groups: {
          [walletTwoGroupId]: {
            ...mockWallets[walletTwoId].groups[walletTwoGroupId],
            metadata: {
              ...mockWallets[walletTwoId].groups[walletTwoGroupId].metadata,
              hidden: true,
            },
          },
        },
      },
    } as AccountTreeWallets;

    const walletsWithPinnedAccount = {
      ...mockWallets,
      [walletOneId]: {
        ...mockWallets[walletOneId],
        groups: {
          [walletOneGroupId]: {
            ...mockWallets[walletOneId].groups[walletOneGroupId],
            metadata: {
              ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
              pinned: true,
            },
          },
        },
      },
    } as AccountTreeWallets;

    it('renders cells in edit mode and suppresses account menus', () => {
      renderComponent({ isEditMode: true });

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toHaveClass('multichain-account-cell--edit-mode');
      // One icon per account, and both mock wallets hold a single account.
      expect(
        screen.getAllByTestId('multichain-account-cell-edit-mode-visible-icon'),
      ).toHaveLength(2);
      expect(
        document.querySelector(menuButtonSelector),
      ).not.toBeInTheDocument();
    });

    it('shows delete mode for private-key accounts and visibility mode for other wallets', () => {
      renderComponent({
        wallets: mockWalletsWithPrivateKey,
        isEditMode: true,
      });

      const privateKeyCell = screen.getByTestId(
        `multichain-account-cell-${privateKeyGroupId}`,
      );
      const entropyCell = screen.getByTestId(
        `multichain-account-cell-${walletOneGroupId}`,
      );

      expect(privateKeyCell).toHaveAttribute('data-delete-mode', 'true');
      expect(
        within(privateKeyCell).getAllByTestId(
          'multichain-account-cell-edit-mode-delete-icon',
        ),
      ).toHaveLength(1);
      expect(
        within(privateKeyCell).queryAllByTestId(
          'multichain-account-cell-edit-mode-visible-icon',
        ),
      ).toHaveLength(0);

      expect(entropyCell).not.toHaveAttribute('data-delete-mode');
      expect(
        within(entropyCell).getAllByTestId(
          'multichain-account-cell-edit-mode-visible-icon',
        ),
      ).toHaveLength(1);
      expect(
        within(entropyCell).queryAllByTestId(
          'multichain-account-cell-edit-mode-delete-icon',
        ),
      ).toHaveLength(0);
    });

    it('shows visibility mode for keyring wallets that are not imported private keys', () => {
      renderComponent({
        wallets: mockWalletsWithHardwareKeyring,
        isEditMode: true,
      });

      const hardwareCell = screen.getByTestId(
        `multichain-account-cell-${hardwareGroupId}`,
      );

      expect(hardwareCell).not.toHaveAttribute('data-delete-mode');
      expect(
        within(hardwareCell).getAllByTestId(
          'multichain-account-cell-edit-mode-visible-icon',
        ),
      ).toHaveLength(1);
      expect(
        within(hardwareCell).queryAllByTestId(
          'multichain-account-cell-edit-mode-delete-icon',
        ),
      ).toHaveLength(0);
    });

    describe('hidden private-key accounts', () => {
      const walletsWithHiddenPrivateKey = {
        ...mockWalletsWithPrivateKey,
        [privateKeyWalletId]: {
          ...mockWalletsWithPrivateKey[privateKeyWalletId],
          groups: {
            [privateKeyGroupId]: {
              ...mockWalletsWithPrivateKey[privateKeyWalletId].groups[
                privateKeyGroupId
              ],
              metadata: {
                ...mockWalletsWithPrivateKey[privateKeyWalletId].groups[
                  privateKeyGroupId
                ].metadata,
                hidden: true,
              },
            },
          },
        },
      } as AccountTreeWallets;

      it('shows the unhide toggle instead of the delete icon', () => {
        renderComponent(
          { wallets: walletsWithHiddenPrivateKey, isEditMode: true },
          stateWithPrivateKeyAccount,
        );

        const privateKeyCell = screen.getByTestId(
          `multichain-account-cell-${privateKeyGroupId}`,
        );

        expect(privateKeyCell).not.toHaveAttribute('data-delete-mode');
        expect(privateKeyCell).toHaveClass('multichain-account-cell--hidden');
        expect(
          within(privateKeyCell).getByTestId(
            'multichain-account-cell-edit-mode-hidden-icon',
          ),
        ).toBeInTheDocument();
        expect(
          within(privateKeyCell).queryByTestId(
            'multichain-account-cell-edit-mode-delete-icon',
          ),
        ).not.toBeInTheDocument();
      });

      it('switches to delete mode once the account is revealed', async () => {
        renderComponent(
          { wallets: walletsWithHiddenPrivateKey, isEditMode: true },
          stateWithPrivateKeyAccount,
        );

        fireEvent.click(
          within(
            screen.getByTestId(`multichain-account-cell-${privateKeyGroupId}`),
          ).getByTestId('multichain-account-cell-edit-mode-hidden-icon'),
        );

        expect(mockSetAccountGroupHidden).toHaveBeenCalledWith(
          privateKeyGroupId,
          false,
        );

        const revealedCell = screen.getByTestId(
          `multichain-account-cell-${privateKeyGroupId}`,
        );
        expect(revealedCell).toHaveAttribute('data-delete-mode', 'true');
        expect(
          within(revealedCell).getByTestId(
            'multichain-account-cell-edit-mode-delete-icon',
          ),
        ).toBeInTheDocument();
        expect(mockRemoveAccount).not.toHaveBeenCalled();

        await act(async () => undefined);
      });
    });

    it('lists hidden accounts inline under their wallet', () => {
      renderComponent({
        wallets: walletsWithHiddenAccount,
        isEditMode: true,
      });

      expect(
        screen.queryByTestId('multichain-account-tree-hidden-header'),
      ).not.toBeInTheDocument();

      const hiddenCell = screen.getByTestId(
        `multichain-account-cell-${walletTwoGroupId}`,
      );
      expect(hiddenCell).toHaveClass('multichain-account-cell--hidden');
      expect(
        within(hiddenCell).getByTestId(
          'multichain-account-cell-edit-mode-hidden-icon',
        ),
      ).toBeInTheDocument();
    });

    it('keeps a hidden account in the position it holds in its wallet', () => {
      const [secondGroupId, thirdGroupId] = [
        `${walletOneId}/1`,
        `${walletOneId}/2`,
      ] as AccountGroupId[];
      const walletOne = mockWallets[walletOneId];
      const firstGroup = walletOne.groups[walletOneGroupId];
      const buildGroup = (
        id: AccountGroupId,
        name: string,
        hidden: boolean,
      ) => ({
        ...firstGroup,
        id,
        metadata: { ...firstGroup.metadata, name, hidden },
      });

      renderComponent({
        wallets: {
          [walletOneId]: {
            ...walletOne,
            groups: {
              [walletOneGroupId]: firstGroup,
              [secondGroupId]: buildGroup(secondGroupId, 'Account 2', true),
              [thirdGroupId]: buildGroup(thirdGroupId, 'Account 3', false),
            },
          },
        } as AccountTreeWallets,
        isEditMode: true,
      });

      const renderedCells = Array.from(
        document.querySelectorAll<HTMLElement>('.multichain-account-cell'),
      ).map((cell) => cell.dataset.testid);

      expect(renderedCells).toStrictEqual([
        `multichain-account-cell-${walletOneGroupId}`,
        `multichain-account-cell-${secondGroupId}`,
        `multichain-account-cell-${thirdGroupId}`,
      ]);
    });

    it('optimistically marks an account hidden before the store updates', async () => {
      renderComponent({ isEditMode: true });

      const accountCell = screen.getByTestId(
        `multichain-account-cell-${walletOneGroupId}`,
      );
      expect(accountCell).not.toHaveClass('multichain-account-cell--hidden');

      fireEvent.click(
        within(accountCell).getByTestId(
          'multichain-account-cell-edit-mode-visible-icon',
        ),
      );

      const updatedCell = screen.getByTestId(
        `multichain-account-cell-${walletOneGroupId}`,
      );
      expect(updatedCell).toHaveClass('multichain-account-cell--hidden');
      expect(
        within(updatedCell).getByTestId(
          'multichain-account-cell-edit-mode-hidden-icon',
        ),
      ).toBeInTheDocument();

      await waitFor(() =>
        expect(mockSetAccountGroupHidden).toHaveBeenCalledWith(
          walletOneGroupId,
          true,
        ),
      );
    });

    it('reveals a hidden account when its icon is clicked', async () => {
      renderComponent({
        wallets: walletsWithHiddenAccount,
        isEditMode: true,
      });

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-hidden-icon'),
      );

      expect(mockSetAccountGroupHidden).toHaveBeenCalledWith(
        walletTwoGroupId,
        false,
      );
      expect(
        screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
      ).not.toHaveClass('multichain-account-cell--hidden');
      expect(mockSetAccountGroupPinned).not.toHaveBeenCalled();
      expect(mockDisconnectAccountGroup).not.toHaveBeenCalled();

      await act(async () => undefined);
    });

    it('tracks Account Hidden from the manage accounts screen when hiding', async () => {
      renderComponent({ isEditMode: true });

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-visible-icon'),
      );

      await waitFor(() =>
        expect(mockTrackEvent).toHaveBeenCalledWith({
          name: MetaMetricsEventName.AccountHidden,
          properties: {
            category: MetaMetricsEventCategory.Accounts,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            account_type: MetaMetricsEventAccountType.Default,
            hidden: true,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            hidden_count_after: 1,
            location: MetaMetricsAccountHiddenLocation.ManageAccounts,
          },
          sensitiveProperties: {},
        }),
      );
    });

    it('tracks Account Hidden from the manage accounts screen when unhiding', async () => {
      const state = cloneDeep(mockDefaultState);
      (state.metamask.accountTree.wallets as unknown as AccountTreeWallets)[
        walletTwoId
      ].groups[walletTwoGroupId].metadata.hidden = true;
      renderComponent(
        {
          wallets: walletsWithHiddenAccount,
          isEditMode: true,
        },
        state,
      );

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletTwoGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-hidden-icon'),
      );

      await waitFor(() =>
        expect(mockTrackEvent).toHaveBeenCalledWith({
          name: MetaMetricsEventName.AccountHidden,
          properties: {
            category: MetaMetricsEventCategory.Accounts,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            account_type: MetaMetricsEventAccountType.Default,
            hidden: false,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            hidden_count_after: 0,
            location: MetaMetricsAccountHiddenLocation.ManageAccounts,
          },
          sensitiveProperties: {},
        }),
      );
    });

    it('does not track Account Hidden when the write does not take effect', async () => {
      // The real action logs and swallows background errors, so a failed
      // write resolves without changing the store.
      mockSetAccountGroupHidden.mockImplementationOnce(() => async () => {
        await Promise.resolve();
      });
      renderComponent({ isEditMode: true });

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-visible-icon'),
      );

      await waitFor(() =>
        expect(mockSetAccountGroupHidden).toHaveBeenCalledWith(
          walletOneGroupId,
          true,
        ),
      );
      await act(async () => undefined);
      expect(mockTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({ name: MetaMetricsEventName.AccountHidden }),
      );
    });

    it('counts hidden accounts from the whole tree, not the wallets it was handed', async () => {
      // The account list page passes a search-filtered subset of wallets, so a
      // count derived from the prop would under-report. Rendering a single
      // wallet must still report the count for the full tree in the store.
      renderComponent({
        wallets: { [walletOneId]: mockWallets[walletOneId] },
        isEditMode: true,
      });

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-visible-icon'),
      );

      await waitFor(() =>
        expect(mockTrackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEventName.AccountHidden,
            properties: expect.objectContaining({
              // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
              // eslint-disable-next-line @typescript-eslint/naming-convention
              hidden_count_after: 1,
            }),
          }),
        ),
      );
    });

    it('disconnects an account from its dapps when it is hidden', async () => {
      renderComponent({ isEditMode: true });

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-visible-icon'),
      );

      await waitFor(() =>
        expect(mockDisconnectAccountGroup).toHaveBeenCalledWith(
          walletOneGroupId,
        ),
      );
      // Hiding waits for the disconnect so a failure leaves the account
      // visible and connected instead of hidden and connected.
      await waitFor(() =>
        expect(mockSetAccountGroupHidden).toHaveBeenCalledWith(
          walletOneGroupId,
          true,
        ),
      );
    });

    it('unpins a pinned account when it is hidden', async () => {
      renderComponent({ wallets: walletsWithPinnedAccount, isEditMode: true });

      expect(screen.getByText(messages.pinned.message)).toBeInTheDocument();

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-visible-icon'),
      );

      expect(mockSetAccountGroupPinned).toHaveBeenCalledWith(
        walletOneGroupId,
        false,
      );
      // Hiding waits for the unpin so the two never race in the background.
      await waitFor(() =>
        expect(mockSetAccountGroupHidden).toHaveBeenCalledWith(
          walletOneGroupId,
          true,
        ),
      );

      await act(async () => undefined);
    });

    it('moves a hidden account out of the pinned section before the store updates', async () => {
      renderComponent({ wallets: walletsWithPinnedAccount, isEditMode: true });

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-visible-icon'),
      );

      // The only pinned account left the section, so the section is gone.
      expect(
        screen.queryByText(messages.pinned.message),
      ).not.toBeInTheDocument();

      const hiddenCell = screen.getByTestId(
        `multichain-account-cell-${walletOneGroupId}`,
      );
      expect(hiddenCell).toHaveClass('multichain-account-cell--hidden');
      expect(
        within(hiddenCell).getByTestId(
          'multichain-account-cell-edit-mode-hidden-icon',
        ),
      ).toBeInTheDocument();

      await act(async () => undefined);
    });

    it('stops overriding an account once the hide has been written', async () => {
      const { rerender } = renderComponent({ isEditMode: true });

      fireEvent.click(
        within(
          screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
        ).getByTestId('multichain-account-cell-edit-mode-visible-icon'),
      );

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toHaveClass('multichain-account-cell--hidden');

      // Let the hide finish writing, which hands authority back to the tree.
      await act(async () => undefined);

      // The store catches up with the hide.
      const walletsWithSettledHide = {
        ...mockWallets,
        [walletOneId]: {
          ...mockWallets[walletOneId],
          groups: {
            [walletOneGroupId]: {
              ...mockWallets[walletOneId].groups[walletOneGroupId],
              metadata: {
                ...mockWallets[walletOneId].groups[walletOneGroupId].metadata,
                hidden: true,
              },
            },
          },
        },
      } as AccountTreeWallets;

      rerender(
        <MultichainAccountList
          {...defaultProps}
          wallets={walletsWithSettledHide}
          isEditMode={true}
        />,
      );

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toHaveClass('multichain-account-cell--hidden');

      // A later reveal from elsewhere, such as the account menu or account
      // syncing, must win instead of being masked by the settled toggle.
      rerender(
        <MultichainAccountList
          {...defaultProps}
          wallets={mockWallets}
          isEditMode={true}
        />,
      );

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).not.toHaveClass('multichain-account-cell--hidden');
    });

    it('keeps the latest toggle when an earlier write settles after it', async () => {
      const settleWrites: (() => void)[] = [];
      const pendingWrite = () => async () =>
        new Promise<void>((resolve) => {
          settleWrites.push(resolve);
        });

      mockSetAccountGroupHidden
        .mockImplementationOnce(pendingWrite)
        .mockImplementationOnce(pendingWrite)
        .mockImplementationOnce(pendingWrite);

      renderComponent({ isEditMode: true });

      const clickVisibilityIcon = (testId: string) =>
        fireEvent.click(
          within(
            screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
          ).getByTestId(testId),
        );

      clickVisibilityIcon('multichain-account-cell-edit-mode-visible-icon');
      clickVisibilityIcon('multichain-account-cell-edit-mode-hidden-icon');
      clickVisibilityIcon('multichain-account-cell-edit-mode-visible-icon');

      // Hiding waits on the disconnect, so the writes start in a different
      // order than the clicks, with the last click's write starting last.
      await waitFor(() => expect(settleWrites).toHaveLength(3));

      // The first two writes settle late, and neither of them owns the
      // override anymore, so the account stays hidden as the last click asked.
      await act(async () => {
        settleWrites[0]();
        settleWrites[1]();
      });

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).toHaveClass('multichain-account-cell--hidden');

      // The last write settles and the tree, which never changed here, wins.
      await act(async () => {
        settleWrites[2]();
      });

      expect(
        screen.getByTestId(`multichain-account-cell-${walletOneGroupId}`),
      ).not.toHaveClass('multichain-account-cell--hidden');
    });

    it('removes the private-key account when delete is confirmed', () => {
      renderComponent(
        {
          wallets: mockWalletsWithPrivateKey,
          isEditMode: true,
        },
        stateWithPrivateKeyAccount,
      );

      fireEvent.click(
        screen.getByTestId('multichain-account-cell-edit-mode-delete-icon'),
      );

      expect(
        screen.getByTestId('account-delete-confirm-modal'),
      ).toBeInTheDocument();
      expect(screen.getByText('Remove Imported Account 1')).toBeInTheDocument();
      expect(
        screen.getByText(messages.removeAccountConfirmDescription.message),
      ).toBeInTheDocument();

      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-remove-button'),
      );

      expect(mockRemoveAccount).toHaveBeenCalledTimes(1);
      expect(mockRemoveAccount).toHaveBeenCalledWith(privateKeyAccountAddress);
      expect(
        screen.queryByTestId('account-delete-confirm-modal'),
      ).not.toBeInTheDocument();
    });

    it('tracks the removal once it succeeds', async () => {
      renderComponent(
        {
          wallets: mockWalletsWithPrivateKey,
          isEditMode: true,
        },
        stateWithPrivateKeyAccount,
      );

      fireEvent.click(
        screen.getByTestId('multichain-account-cell-edit-mode-delete-icon'),
      );
      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-remove-button'),
      );

      // Asserted exactly, not with `objectContaining`, so a stray or renamed
      // property cannot slip past the schema contract.
      await waitFor(() =>
        expect(mockTrackEvent).toHaveBeenCalledWith({
          name: MetaMetricsEventName.AccountRemoved,
          properties: {
            category: MetaMetricsEventCategory.Accounts,
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            account_type: MetaMetricsEventAccountType.Imported,
            location: MetaMetricsAccountRemovedLocation.ManageAccounts,
          },
          sensitiveProperties: {},
        }),
      );
    });

    it('reports a failed removal without tracking it', async () => {
      // `removeAccount` rejects when the background fails to remove.
      const removalError = new Error('Removal failed');
      mockRemoveAccount.mockImplementationOnce(() => async () => {
        throw removalError;
      });
      renderComponent(
        {
          wallets: mockWalletsWithPrivateKey,
          isEditMode: true,
        },
        stateWithPrivateKeyAccount,
      );

      fireEvent.click(
        screen.getByTestId('multichain-account-cell-edit-mode-delete-icon'),
      );
      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-remove-button'),
      );

      expect(mockRemoveAccount).toHaveBeenCalledWith(privateKeyAccountAddress);
      expect(
        screen.queryByTestId('account-delete-confirm-modal'),
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(mockCaptureException).toHaveBeenCalledWith(removalError),
      );
      expect(mockTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({ name: MetaMetricsEventName.AccountRemoved }),
      );
    });

    it('does not remove anything when the account address cannot be resolved', () => {
      // Default state has no internal account for the imported group, so there
      // is no address to remove.
      renderComponent({
        wallets: mockWalletsWithPrivateKey,
        isEditMode: true,
      });

      fireEvent.click(
        screen.getByTestId('multichain-account-cell-edit-mode-delete-icon'),
      );
      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-remove-button'),
      );

      expect(mockRemoveAccount).not.toHaveBeenCalled();
      expect(mockTrackEvent).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId('account-delete-confirm-modal'),
      ).not.toBeInTheDocument();
    });

    it('does not remove the account when the confirmation is cancelled', () => {
      renderComponent(
        {
          wallets: mockWalletsWithPrivateKey,
          isEditMode: true,
        },
        stateWithPrivateKeyAccount,
      );

      fireEvent.click(
        screen.getByTestId('multichain-account-cell-edit-mode-delete-icon'),
      );
      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-cancel-button'),
      );

      expect(mockRemoveAccount).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId('account-delete-confirm-modal'),
      ).not.toBeInTheDocument();
    });
  });

  describe('Hardware wallet removal', () => {
    const openRemoveModal = () => {
      renderComponent({
        wallets: mockWalletsWithHardwareKeyring,
        isEditMode: true,
      });
      fireEvent.click(screen.getByTestId(walletRemoveButtonTestId));
    };

    it('shows a remove button only on the hardware wallet header in edit mode', () => {
      renderComponent({
        wallets: mockWalletsWithHardwareKeyring,
        isEditMode: true,
      });

      // Two entropy wallets and one hardware wallet are listed.
      expect(screen.getAllByTestId(walletHeaderTestId)).toHaveLength(3);
      expect(screen.getAllByTestId(walletRemoveButtonTestId)).toHaveLength(1);
    });

    it('labels the remove button with the wallet name', () => {
      renderComponent({
        wallets: mockWalletsWithHardwareKeyring,
        isEditMode: true,
      });

      expect(
        screen.getByRole('button', { name: 'Remove Ledger' }),
      ).toBeInTheDocument();
    });

    it('does not show a remove button outside edit mode', () => {
      renderComponent({ wallets: mockWalletsWithHardwareKeyring });

      expect(
        screen.queryByTestId(walletRemoveButtonTestId),
      ).not.toBeInTheDocument();
    });

    it('does not show a remove button for private-key wallets', () => {
      renderComponent({
        wallets: mockWalletsWithPrivateKey,
        isEditMode: true,
      });

      expect(
        screen.queryByTestId(walletRemoveButtonTestId),
      ).not.toBeInTheDocument();
    });

    const hardwareDevices: [KeyringTypes, string][] = [
      [KeyringTypes.ledger, 'ledger'],
      [KeyringTypes.trezor, 'trezor'],
      [KeyringTypes.oneKey, 'oneKey'],
      [KeyringTypes.lattice, 'lattice'],
      [KeyringTypes.qr, 'QR Hardware'],
    ];

    for (const [keyringType, deviceName] of hardwareDevices) {
      it(`forgets the ${deviceName} device when removal is confirmed`, () => {
        renderComponent({
          wallets: {
            ...mockWallets,
            [hardwareWalletId]: {
              ...mockWalletsWithHardwareKeyring[hardwareWalletId],
              metadata: {
                name: 'Hardware',
                keyring: { type: keyringType },
              },
            },
          } as AccountTreeWallets,
          isEditMode: true,
        });

        fireEvent.click(screen.getByTestId(walletRemoveButtonTestId));
        fireEvent.click(
          screen.getByTestId('account-delete-confirm-modal-remove-button'),
        );

        expect(mockForgetDevice).toHaveBeenCalledTimes(1);
        expect(mockForgetDevice).toHaveBeenCalledWith(deviceName);
      });
    }

    it('keeps the wallet header collapsible beside the remove button', () => {
      renderComponent({
        wallets: mockWalletsWithHardwareKeyring,
        isEditMode: true,
      });

      // The hardware wallet is listed after the two entropy wallets.
      const [, , hardwareHeader] = screen.getAllByTestId(walletHeaderTestId);
      fireEvent.click(hardwareHeader);

      expect(
        screen.queryByTestId(`multichain-account-cell-${hardwareGroupId}`),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId(walletRemoveButtonTestId)).toBeInTheDocument();
      expect(
        screen.queryByTestId('account-delete-confirm-modal'),
      ).not.toBeInTheDocument();
    });

    it('asks for confirmation before removing the wallet', () => {
      openRemoveModal();

      expect(
        screen.getByText(messages.removeWalletConfirmTitle.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.removeWalletConfirmDescription.message),
      ).toBeInTheDocument();
      expect(mockForgetDevice).not.toHaveBeenCalled();
    });

    it('forgets the device and tracks it when removal is confirmed', async () => {
      openRemoveModal();

      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-remove-button'),
      );

      expect(mockForgetDevice).toHaveBeenCalledTimes(1);
      expect(mockForgetDevice).toHaveBeenCalledWith('ledger');
      expect(mockRemoveAccount).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId('account-delete-confirm-modal'),
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(mockTrackEvent).toHaveBeenCalledWith({
          name: MetaMetricsEventName.HardwareWalletForgotten,
          properties: {
            // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
            // eslint-disable-next-line @typescript-eslint/naming-convention
            device_type: 'Ledger',
          },
          sensitiveProperties: {},
        }),
      );
    });

    it('does not remove the wallet when the confirmation is cancelled', () => {
      openRemoveModal();

      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-cancel-button'),
      );

      expect(mockForgetDevice).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId('account-delete-confirm-modal'),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId(`multichain-account-cell-${hardwareGroupId}`),
      ).toBeInTheDocument();
    });

    it('reports a failed removal without tracking it', async () => {
      const removalError = new Error('Forget device failed');
      mockForgetDevice.mockImplementationOnce(() => async () => {
        throw removalError;
      });
      openRemoveModal();

      fireEvent.click(
        screen.getByTestId('account-delete-confirm-modal-remove-button'),
      );

      await waitFor(() =>
        expect(mockCaptureException).toHaveBeenCalledWith(removalError),
      );
      expect(mockTrackEvent).not.toHaveBeenCalled();
    });
  });

  describe('Trace events', () => {
    it('ends AccountList and ShowAccountList traces on mount', () => {
      renderComponent();
      const traceLib = jest.requireMock('../../../../shared/lib/trace');
      expect(traceLib.endTrace).toHaveBeenCalledWith(
        expect.objectContaining({ name: traceLib.TraceName.AccountList }),
      );
      expect(traceLib.endTrace).toHaveBeenCalledWith(
        expect.objectContaining({ name: traceLib.TraceName.ShowAccountList }),
      );
    });
  });
});
