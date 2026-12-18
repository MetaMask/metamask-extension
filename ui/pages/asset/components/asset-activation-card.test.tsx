import { AccountGroupType, AccountWalletType } from '@metamask/account-api';
import { XlmScope, XrpScope } from '@metamask/keyring-api';
import type { CaipAssetType } from '@metamask/utils';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import React from 'react';

import { AssetType } from '../../../../shared/constants/transaction';
import {
  MOCK_ACCOUNT_STELLAR_PUBNET,
  MOCK_ACCOUNT_XRPL_MAINNET,
} from '../../../../test/data/mock-accounts';
import initializedMockState from '../../../../test/data/mock-state.json';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import * as storeActions from '../../../store/actions';
import * as stellarSnapRequests from '../utils/stellar-snap-client-requests';
import * as xrplSnapRequests from '../utils/xrpl-snap-client-requests';
import type { Asset } from '../types/asset';
import { AssetActivateCard } from './asset-activation-card';

const PUBNET_USDC_ASSET =
  'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' as CaipAssetType;

const STELLAR_TOKEN = {
  type: AssetType.token,
  address: PUBNET_USDC_ASSET,
  chainId: XlmScope.Pubnet,
  symbol: 'USDC',
  decimals: 7,
  image: '',
} as unknown as Asset & { type: typeof AssetType.token };

const STELLAR_WALLET_ID = 'entropy:stellar-test';
const STELLAR_GROUP_ID = 'entropy:stellar-test/0';

const stellarMockState = {
  ...initializedMockState,
  metamask: {
    ...initializedMockState.metamask,
    internalAccounts: {
      ...initializedMockState.metamask.internalAccounts,
      accounts: {
        ...initializedMockState.metamask.internalAccounts.accounts,
        [MOCK_ACCOUNT_STELLAR_PUBNET.id]: MOCK_ACCOUNT_STELLAR_PUBNET,
      },
    },
    accountTree: {
      ...initializedMockState.metamask.accountTree,
      wallets: {
        ...initializedMockState.metamask.accountTree.wallets,
        [STELLAR_WALLET_ID]: {
          id: STELLAR_WALLET_ID,
          type: AccountWalletType.Entropy,
          status: 'ready',
          groups: {
            [STELLAR_GROUP_ID]: {
              id: STELLAR_GROUP_ID,
              type: AccountGroupType.MultichainAccount,
              accounts: [MOCK_ACCOUNT_STELLAR_PUBNET.id],
              metadata: {
                name: 'Stellar',
                entropy: { groupIndex: 0 },
                pinned: false,
                hidden: false,
                lastSelected: 0,
              },
            },
          },
          metadata: {
            name: 'Stellar Wallet',
            entropy: { id: 'stellar-test' },
          },
        },
      },
    },
    selectedAccountGroup: STELLAR_GROUP_ID,
  },
};

describe('AssetActivateCard', () => {
  const mockStore = configureMockStore([thunk])(stellarMockState);

  beforeEach(() => {
    jest
      .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
      .mockResolvedValue({ status: true });
    jest
      .spyOn(storeActions, 'forceUpdateMetamaskState')
      .mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the activate card with asset and chain details', () => {
    renderWithProvider(
      <AssetActivateCard asset={STELLAR_TOKEN} chainName="Stellar" />,
      mockStore,
    );

    expect(screen.getByTestId('asset-activate-card')).toBeInTheDocument();
    expect(screen.getByTestId('asset-activate-button')).toBeInTheDocument();
    expect(screen.getByText(/USDC/u)).toBeInTheDocument();
    expect(screen.getByText(/Stellar/u)).toBeInTheDocument();
  });

  it('submits changeTrustOpt add when the user taps Activate', async () => {
    renderWithProvider(
      <AssetActivateCard asset={STELLAR_TOKEN} chainName="Stellar" />,
      mockStore,
    );

    await waitFor(() => {
      expect(screen.getByTestId('asset-activate-button')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('asset-activate-button'));

    await waitFor(() => {
      expect(
        stellarSnapRequests.requestStellarChangeTrustOptAdd,
      ).toHaveBeenCalledWith({
        accountId: MOCK_ACCOUNT_STELLAR_PUBNET.id,
        assetId: PUBNET_USDC_ASSET,
        scope: XlmScope.Pubnet,
      });
    });

    expect(storeActions.forceUpdateMetamaskState).toHaveBeenCalled();
    expect(
      screen.queryByTestId('asset-activation-error-container'),
    ).not.toBeInTheDocument();
  });

  it('does not refresh state or show error toast when snap returns status false after funding prompt', async () => {
    jest
      .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
      .mockResolvedValue({ status: false });

    renderWithProvider(
      <AssetActivateCard asset={STELLAR_TOKEN} chainName="Stellar" />,
      mockStore,
    );

    fireEvent.click(screen.getByTestId('asset-activate-button'));

    await waitFor(() => {
      expect(
        stellarSnapRequests.requestStellarChangeTrustOptAdd,
      ).toHaveBeenCalled();
    });

    expect(storeActions.forceUpdateMetamaskState).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId('asset-activation-error-container'),
    ).not.toBeInTheDocument();
  });

  it('shows a dismissible error toast when changeTrustOpt fails for a reason other than user cancel', async () => {
    jest
      .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
      .mockRejectedValue(new Error('network failure'));

    renderWithProvider(
      <AssetActivateCard asset={STELLAR_TOKEN} chainName="Stellar" />,
      mockStore,
    );

    fireEvent.click(screen.getByTestId('asset-activate-button'));

    await waitFor(() => {
      expect(
        screen.getByTestId('asset-activation-error-container'),
      ).toBeInTheDocument();
    });

    expect(storeActions.forceUpdateMetamaskState).not.toHaveBeenCalled();
  });
});

describe('AssetActivateCard for XRP Ledger IOUs', () => {
  const XRPL_IOU_ASSET_ID =
    'xrpl:0/token:USD.rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY' as CaipAssetType;
  const XRPL_WALLET_ID = 'entropy:xrpl-test';
  const XRPL_GROUP_ID = 'entropy:xrpl-test/0';

  const XRPL_IOU_TOKEN = {
    type: AssetType.token,
    address: XRPL_IOU_ASSET_ID,
    chainId: XrpScope.Mainnet,
    symbol: 'USD',
    decimals: 15,
    image: '',
  } as unknown as Asset & { type: typeof AssetType.token };

  const xrplMockStore = configureMockStore([thunk])({
    ...initializedMockState,
    metamask: {
      ...initializedMockState.metamask,
      internalAccounts: {
        ...initializedMockState.metamask.internalAccounts,
        accounts: {
          ...initializedMockState.metamask.internalAccounts.accounts,
          [MOCK_ACCOUNT_XRPL_MAINNET.id]: MOCK_ACCOUNT_XRPL_MAINNET,
        },
      },
      accountTree: {
        ...initializedMockState.metamask.accountTree,
        wallets: {
          ...initializedMockState.metamask.accountTree.wallets,
          [XRPL_WALLET_ID]: {
            id: XRPL_WALLET_ID,
            type: AccountWalletType.Entropy,
            status: 'ready',
            groups: {
              [XRPL_GROUP_ID]: {
                id: XRPL_GROUP_ID,
                type: AccountGroupType.MultichainAccount,
                accounts: [MOCK_ACCOUNT_XRPL_MAINNET.id],
                metadata: {
                  name: 'XRP Ledger',
                  entropy: { groupIndex: 0 },
                  pinned: false,
                  hidden: false,
                  lastSelected: 0,
                },
              },
            },
            metadata: {
              name: 'XRP Ledger Wallet',
              entropy: { id: 'xrpl-test' },
            },
          },
        },
      },
      selectedAccountGroup: XRPL_GROUP_ID,
      assetsBalance: {
        [MOCK_ACCOUNT_XRPL_MAINNET.id]: {
          [XRPL_IOU_ASSET_ID]: {
            amount: '0',
            metadata: { limit: '0' },
          },
        },
      },
    },
  });

  beforeEach(() => {
    jest
      .spyOn(xrplSnapRequests, 'requestXrplChangeTrustOptAdd')
      .mockResolvedValue({ status: true });
    jest
      .spyOn(storeActions, 'forceUpdateMetamaskState')
      .mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the activate card for an XRP Ledger IOU with trustline limit zero', () => {
    renderWithProvider(
      <AssetActivateCard asset={XRPL_IOU_TOKEN} chainName="XRP Ledger" />,
      xrplMockStore,
    );

    expect(screen.getByTestId('asset-activate-card')).toBeInTheDocument();
    expect(screen.getByTestId('asset-activate-button')).toBeInTheDocument();
    expect(screen.getByText(/USD/u)).toBeInTheDocument();
  });

  it('submits XRPL changeTrustOpt add when the user taps Activate', async () => {
    renderWithProvider(
      <AssetActivateCard asset={XRPL_IOU_TOKEN} chainName="XRP Ledger" />,
      xrplMockStore,
    );

    fireEvent.click(screen.getByTestId('asset-activate-button'));

    await waitFor(() => {
      expect(
        xrplSnapRequests.requestXrplChangeTrustOptAdd,
      ).toHaveBeenCalledWith({
        accountId: MOCK_ACCOUNT_XRPL_MAINNET.id,
        assetId: XRPL_IOU_ASSET_ID,
        scope: XrpScope.Mainnet,
      });
    });
    expect(storeActions.forceUpdateMetamaskState).toHaveBeenCalled();
  });
});
