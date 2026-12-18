import { act } from '@testing-library/react';
import { AccountGroupType, AccountWalletType } from '@metamask/account-api';
import { XlmScope, XrpScope } from '@metamask/keyring-api';
import { errorCodes } from '@metamask/rpc-errors';
import type { CaipAssetType } from '@metamask/utils';

import {
  MOCK_ACCOUNT_STELLAR_PUBNET,
  MOCK_ACCOUNT_XRPL_MAINNET,
} from '../../../../test/data/mock-accounts';
import initializedMockState from '../../../../test/data/mock-state.json';
import { renderHookWithProvider } from '../../../../test/lib/render-helpers-navigate';
import {
  ASSET_ACTIVATION_LOADER_ROUTE,
  PREVIOUS_ROUTE,
} from '../../../helpers/constants/routes';
import * as storeActions from '../../../store/actions';
import { toast } from '../../../components/ui/toast/toast';
import * as stellarSnapRequests from '../utils/stellar-snap-client-requests';
import * as xrplSnapRequests from '../utils/xrpl-snap-client-requests';
import { useAssetActivation } from './useAssetActivation';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

jest.mock('../../../components/ui/toast/toast', () => ({
  toast: {
    error: jest.fn(),
  },
}));

const PUBNET_USDC_ASSET =
  'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' as CaipAssetType;
const SEP41_ASSET_ID =
  'stellar:pubnet/sep41:CBIJBDNZNF4X35BJ4FFZWCDBSCKOP5NB4PLG4SNENRMLAPYG4P5FM6VN' as CaipAssetType;
const STELLAR_WALLET_ID = 'entropy:stellar-test';
const STELLAR_GROUP_ID = 'entropy:stellar-test/0';
const EVM_SELECTED_GROUP_ID = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0';

const STELLAR_TRUSTLINE_ADD_ERROR =
  'Something went wrong while adding this trustline. Try again.';
const STELLAR_TRUSTLINE_REMOVE_ERROR =
  'Something went wrong while removing this trustline. Try again.';

const DEFAULT_HOOK_PARAMS = {
  assetId: PUBNET_USDC_ASSET,
  assetSymbol: 'USDC',
};

const STELLAR_NATIVE_ASSET_ID =
  `${XlmScope.Pubnet}/slip44:148` as CaipAssetType;

describe('useAssetActivation', () => {
  const createStellarState = ({
    trustlineLimit,
    balanceAmount,
    includeAssetInState = true,
    selectedAccountGroup = STELLAR_GROUP_ID,
  }: {
    trustlineLimit?: string;
    balanceAmount?: string;
    includeAssetInState?: boolean;
    selectedAccountGroup?: string;
  } = {}) => ({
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
      selectedAccountGroup,
      accountsAssets: includeAssetInState
        ? {
            [MOCK_ACCOUNT_STELLAR_PUBNET.id]: [PUBNET_USDC_ASSET],
          }
        : {},
      assetsMetadata: includeAssetInState
        ? {
            [PUBNET_USDC_ASSET]: {
              fungible: true,
              iconUrl: '',
              symbol: 'USDC',
              name: 'USD Coin',
              units: [{ decimals: 7, symbol: 'USDC', name: 'USD Coin' }],
            },
          }
        : {},
      assetsInfo: includeAssetInState
        ? {
            [PUBNET_USDC_ASSET]: {
              type: 'asset',
              symbol: 'USDC',
              name: 'USD Coin',
              decimals: 7,
              image: '',
            },
          }
        : {},
      assetsBalance:
        includeAssetInState &&
        (balanceAmount !== undefined || trustlineLimit !== undefined)
          ? {
              [MOCK_ACCOUNT_STELLAR_PUBNET.id]: {
                [PUBNET_USDC_ASSET]: {
                  amount: balanceAmount ?? '0',
                  ...(trustlineLimit === undefined
                    ? {}
                    : { metadata: { limit: trustlineLimit } }),
                },
              },
            }
          : {},
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigate.mockClear();
    // Still on the loader after the snap returns (no confirmation handoff).
    window.location.hash = `#${ASSET_ACTIVATION_LOADER_ROUTE}`;
    jest
      .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
      .mockResolvedValue({ status: true });
    jest
      .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptDelete')
      .mockResolvedValue(undefined);
    jest
      .spyOn(storeActions, 'forceUpdateMetamaskState')
      .mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    window.location.hash = '';
    jest.restoreAllMocks();
  });

  describe('canDeactivate', () => {
    it('returns false for a native asset when the asset does not require a trustline', async () => {
      const { result } = renderHookWithProvider(
        () =>
          useAssetActivation({
            assetId: STELLAR_NATIVE_ASSET_ID,
            assetSymbol: 'XLM',
          }),
        createStellarState(),
      );

      expect(result.current.canDeactivate).toBeFalsy();

      await act(async () => {
        await result.current.activateAsset();
        await result.current.deactivateAsset();
      });

      expect(
        stellarSnapRequests.requestStellarChangeTrustOptAdd,
      ).not.toHaveBeenCalled();
      expect(
        stellarSnapRequests.requestStellarChangeTrustOptDelete,
      ).not.toHaveBeenCalled();
    });

    it('returns false for a non-trustline token when the asset does not require a trustline', async () => {
      const { result } = renderHookWithProvider(
        () =>
          useAssetActivation({
            assetId: SEP41_ASSET_ID,
            assetSymbol: 'SEP41',
          }),
        createStellarState(),
      );

      expect(result.current.canDeactivate).toBe(false);

      await act(async () => {
        await result.current.activateAsset();
        await result.current.deactivateAsset();
      });

      expect(
        stellarSnapRequests.requestStellarChangeTrustOptAdd,
      ).not.toHaveBeenCalled();
      expect(
        stellarSnapRequests.requestStellarChangeTrustOptDelete,
      ).not.toHaveBeenCalled();
    });

    it('returns false when the trustline limit is zero', () => {
      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '0' }),
      );

      expect(result.current.canDeactivate).toBe(false);
    });

    it('returns false when trustline metadata is unavailable', () => {
      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ includeAssetInState: false }),
      );

      expect(result.current.canDeactivate).toBe(false);
    });

    it('returns true when the trustline limit is greater than zero', () => {
      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '10' }),
      );

      expect(result.current.canDeactivate).toBe(true);
    });
  });

  describe('activateAsset', () => {
    it('requests trustline add and refreshes state on success', async () => {
      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState(),
      );

      await act(async () => {
        await result.current.activateAsset();
      });

      expect(mockNavigate).toHaveBeenNthCalledWith(
        1,
        ASSET_ACTIVATION_LOADER_ROUTE,
      );
      expect(
        stellarSnapRequests.requestStellarChangeTrustOptAdd,
      ).toHaveBeenCalledWith({
        accountId: MOCK_ACCOUNT_STELLAR_PUBNET.id,
        assetId: PUBNET_USDC_ASSET,
        scope: XlmScope.Pubnet,
      });
      expect(storeActions.forceUpdateMetamaskState).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
      expect(result.current.isActivating).toBe(false);
      expect(result.current.errorMessage).toBeNull();
    });

    it('does not refresh state when the snap returns status false', async () => {
      jest
        .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
        .mockResolvedValue({ status: false });

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState(),
      );

      await act(async () => {
        await result.current.activateAsset();
      });

      expect(
        stellarSnapRequests.requestStellarChangeTrustOptAdd,
      ).toHaveBeenCalled();
      expect(storeActions.forceUpdateMetamaskState).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
    });

    it('does nothing when account is unavailable', async () => {
      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ selectedAccountGroup: EVM_SELECTED_GROUP_ID }),
      );

      await act(async () => {
        await result.current.activateAsset();
      });

      expect(
        stellarSnapRequests.requestStellarChangeTrustOptAdd,
      ).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('toasts an error when activation fails', async () => {
      jest
        .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
        .mockRejectedValue(new Error('activation failed'));

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState(),
      );

      await act(async () => {
        await result.current.activateAsset();
      });

      expect(toast.error).toHaveBeenCalledWith(STELLAR_TRUSTLINE_ADD_ERROR);
      expect(result.current.errorMessage).toBe(STELLAR_TRUSTLINE_ADD_ERROR);
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
    });

    it('does not toast when the user rejects activation', async () => {
      jest
        .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
        .mockRejectedValue({
          code: errorCodes.provider.userRejectedRequest,
        });

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState(),
      );

      await act(async () => {
        await result.current.activateAsset();
      });

      expect(toast.error).not.toHaveBeenCalled();
      expect(result.current.errorMessage).toBeNull();
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
    });

    it('does not navigate back when the confirmation already replaced the loader', async () => {
      window.location.hash = '#/confirmation/pending-trustline';

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState(),
      );

      await act(async () => {
        await result.current.activateAsset();
      });

      expect(mockNavigate).toHaveBeenCalledWith(ASSET_ACTIVATION_LOADER_ROUTE);
      expect(mockNavigate).not.toHaveBeenCalledWith(PREVIOUS_ROUTE);
    });
  });

  describe('deactivateAsset', () => {
    it('requests trustline delete and refreshes state on success', async () => {
      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '10' }),
      );

      await act(async () => {
        await result.current.deactivateAsset();
      });

      expect(mockNavigate).toHaveBeenNthCalledWith(
        1,
        ASSET_ACTIVATION_LOADER_ROUTE,
      );
      expect(
        stellarSnapRequests.requestStellarChangeTrustOptDelete,
      ).toHaveBeenCalledWith({
        accountId: MOCK_ACCOUNT_STELLAR_PUBNET.id,
        assetId: PUBNET_USDC_ASSET,
        scope: XlmScope.Pubnet,
      });
      expect(storeActions.forceUpdateMetamaskState).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
      expect(result.current.isDeactivating).toBe(false);
      expect(result.current.errorMessage).toBeNull();
    });

    it('does nothing when deactivation is not allowed', async () => {
      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '0' }),
      );

      await act(async () => {
        await result.current.deactivateAsset();
      });

      expect(
        stellarSnapRequests.requestStellarChangeTrustOptDelete,
      ).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('toasts a non-zero balance error when deactivation fails with balance', async () => {
      jest
        .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptDelete')
        .mockRejectedValue(new Error('deactivation failed'));

      const nonZeroBalanceError =
        'You still have 100 USDC in this wallet. You must send or swap it all before deactivating this asset on Stellar.';

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '10', balanceAmount: '100' }),
      );

      await act(async () => {
        await result.current.deactivateAsset();
      });

      expect(toast.error).toHaveBeenCalledWith(nonZeroBalanceError);
      expect(result.current.errorMessage).toBe(nonZeroBalanceError);
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
    });

    it('toasts a generic remove error when deactivation fails with zero balance', async () => {
      jest
        .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptDelete')
        .mockRejectedValue(new Error('deactivation failed'));

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '10' }),
      );

      await act(async () => {
        await result.current.deactivateAsset();
      });

      expect(toast.error).toHaveBeenCalledWith(STELLAR_TRUSTLINE_REMOVE_ERROR);
      expect(result.current.errorMessage).toBe(STELLAR_TRUSTLINE_REMOVE_ERROR);
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
    });

    it('does not toast when the user rejects deactivation', async () => {
      jest
        .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptDelete')
        .mockRejectedValue({
          code: errorCodes.provider.userRejectedRequest,
        });

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '10' }),
      );

      await act(async () => {
        await result.current.deactivateAsset();
      });

      expect(toast.error).not.toHaveBeenCalled();
      expect(result.current.errorMessage).toBeNull();
      expect(mockNavigate).toHaveBeenLastCalledWith(PREVIOUS_ROUTE);
    });

    it('does not navigate back when the confirmation already replaced the loader', async () => {
      window.location.hash = '#/confirmation/pending-trustline';

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState({ trustlineLimit: '10' }),
      );

      await act(async () => {
        await result.current.deactivateAsset();
      });

      expect(mockNavigate).toHaveBeenCalledWith(ASSET_ACTIVATION_LOADER_ROUTE);
      expect(mockNavigate).not.toHaveBeenCalledWith(PREVIOUS_ROUTE);
    });
  });

  describe('dismissErrorMessage', () => {
    it('clears a previously set error message', async () => {
      jest
        .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
        .mockRejectedValue(new Error('activation failed'));

      const { result } = renderHookWithProvider(
        () => useAssetActivation(DEFAULT_HOOK_PARAMS),
        createStellarState(),
      );

      await act(async () => {
        await result.current.activateAsset();
      });

      expect(result.current.errorMessage).toBe(STELLAR_TRUSTLINE_ADD_ERROR);

      act(() => {
        result.current.dismissErrorMessage();
      });

      expect(result.current.errorMessage).toBeNull();
    });
  });
});

describe('useAssetActivation for XRP Ledger IOUs', () => {
  const XRPL_IOU_ASSET_ID =
    'xrpl:0/token:USD.rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY' as CaipAssetType;
  const XRPL_WALLET_ID = 'entropy:xrpl-test';
  const XRPL_GROUP_ID = 'entropy:xrpl-test/0';

  const createXrplState = (trustlineLimit: string) => ({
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
      accountsAssets: {
        [MOCK_ACCOUNT_XRPL_MAINNET.id]: [XRPL_IOU_ASSET_ID],
      },
      assetsInfo: {
        [XRPL_IOU_ASSET_ID]: {
          type: 'token',
          symbol: 'USD',
          name: 'USD',
          decimals: 15,
          image: '',
        },
      },
      assetsBalance: {
        [MOCK_ACCOUNT_XRPL_MAINNET.id]: {
          [XRPL_IOU_ASSET_ID]: {
            amount: '0',
            metadata: { limit: trustlineLimit },
          },
        },
      },
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigate.mockClear();
    window.location.hash = `#${ASSET_ACTIVATION_LOADER_ROUTE}`;
    jest
      .spyOn(xrplSnapRequests, 'requestXrplChangeTrustOptAdd')
      .mockResolvedValue({ status: true });
    jest
      .spyOn(xrplSnapRequests, 'requestXrplChangeTrustOptDelete')
      .mockResolvedValue(undefined);
    jest
      .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptAdd')
      .mockResolvedValue({ status: true });
    jest
      .spyOn(stellarSnapRequests, 'requestStellarChangeTrustOptDelete')
      .mockResolvedValue(undefined);
    jest
      .spyOn(storeActions, 'forceUpdateMetamaskState')
      .mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    window.location.hash = '';
    jest.restoreAllMocks();
  });

  it('requests XRPL trustline add for an inactive IOU and never calls the Stellar snap', async () => {
    const { result } = renderHookWithProvider(
      () =>
        useAssetActivation({
          assetId: XRPL_IOU_ASSET_ID,
          assetSymbol: 'USD',
        }),
      createXrplState('0'),
    );

    expect(result.current.requiresActivate).toBe(true);

    await act(async () => {
      await result.current.activateAsset();
    });

    expect(xrplSnapRequests.requestXrplChangeTrustOptAdd).toHaveBeenCalledWith({
      accountId: MOCK_ACCOUNT_XRPL_MAINNET.id,
      assetId: XRPL_IOU_ASSET_ID,
      scope: XrpScope.Mainnet,
    });
    expect(
      stellarSnapRequests.requestStellarChangeTrustOptAdd,
    ).not.toHaveBeenCalled();
    expect(storeActions.forceUpdateMetamaskState).toHaveBeenCalled();
  });

  it('requests XRPL trustline delete for an active IOU', async () => {
    const { result } = renderHookWithProvider(
      () =>
        useAssetActivation({
          assetId: XRPL_IOU_ASSET_ID,
          assetSymbol: 'USD',
        }),
      createXrplState('1000'),
    );

    expect(result.current.canDeactivate).toBe(true);

    await act(async () => {
      await result.current.deactivateAsset();
    });

    expect(
      xrplSnapRequests.requestXrplChangeTrustOptDelete,
    ).toHaveBeenCalledWith({
      accountId: MOCK_ACCOUNT_XRPL_MAINNET.id,
      assetId: XRPL_IOU_ASSET_ID,
      scope: XrpScope.Mainnet,
    });
    expect(
      stellarSnapRequests.requestStellarChangeTrustOptDelete,
    ).not.toHaveBeenCalled();
  });

  it('does not request deactivation while the trustline limit is zero', async () => {
    const { result } = renderHookWithProvider(
      () =>
        useAssetActivation({
          assetId: XRPL_IOU_ASSET_ID,
          assetSymbol: 'USD',
        }),
      createXrplState('0'),
    );

    expect(result.current.canDeactivate).toBe(false);

    await act(async () => {
      await result.current.deactivateAsset();
    });

    expect(
      xrplSnapRequests.requestXrplChangeTrustOptDelete,
    ).not.toHaveBeenCalled();
  });
});
