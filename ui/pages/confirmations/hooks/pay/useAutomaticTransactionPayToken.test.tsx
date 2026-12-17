/* eslint-disable @typescript-eslint/naming-convention */
import { act, renderHook, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import React from 'react';
import { TransactionType } from '@metamask/transaction-controller';
import {
  PaymentOverride,
  type TransactionPayRequiredToken,
} from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/utils';
import { ConfirmContext } from '../../context/confirm';
import { Asset } from '../../types/send';
import { useIsHardwareWalletAccount } from '../../../../hooks/useIsHardwareWalletAccount';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { useTransactionPayingAccount } from '../transactions/useTransactionPayingAccount';
import { selectMinimumRequiredTokenBalance } from '../../selectors/feature-flags';
import { ARBITRUM_USDC } from '../../constants/perps';
import { MUSD_TOKEN_ADDRESS } from '../../constants/musd';
import { CHAIN_IDS } from '../../../../../shared/constants/network';
import { encodeEvmAssetId } from '../../../../../shared/lib/transaction/pay-token';
import {
  ACCOUNT_RESELECT_EMPTY_TIMEOUT_MS,
  useAutomaticTransactionPayToken,
} from './useAutomaticTransactionPayToken';
import { useImportPayToken } from './useImportPayToken';
import { useTransactionPayToken } from './useTransactionPayToken';
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import type { SetPayTokenRequest } from './types';
import { usePostQuoteWithdrawTokenFilter } from './useWithdrawTokenFilter';
import { useAutomaticMoneyAccountPayToken } from './useAutomaticMoneyAccountPayToken';
import { useIsMoneyAccountFlagDefault } from './useIsMoneyAccountFlagDefault';
import { useIsPayHardwareBlocked } from './useIsPayHardwareBlocked';

jest.mock('./useAutomaticMoneyAccountPayToken');
jest.mock('./useImportPayToken');
jest.mock('./useTransactionPayToken');
jest.mock('./useTransactionPayData');
jest.mock('./useTransactionPayAvailableTokens');
jest.mock('./useWithdrawTokenFilter');
jest.mock('./useIsMoneyAccountFlagDefault');
jest.mock('./useIsPayHardwareBlocked');
jest.mock('../transactions/useTransactionAccountOverride');
jest.mock('../transactions/useTransactionPayingAccount');
jest.mock('../../../../hooks/useIsHardwareWalletAccount');
jest.mock('../../../../selectors', () => ({}));
jest.mock('../../selectors/feature-flags', () => ({
  ...jest.requireActual('../../selectors/feature-flags'),
  selectMinimumRequiredTokenBalance: jest.fn(),
}));

const TOKEN_ADDRESS_1_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const TOKEN_ADDRESS_2_MOCK = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
const TOKEN_ADDRESS_3_MOCK = '0xabc1234567890abcdef1234567890abcdef12345678';
const PREFERRED_TOKEN_ADDRESS_MOCK =
  '0x9999999999999999999999999999999999999999';
const CHAIN_ID_1_MOCK = '0x1';
const CHAIN_ID_2_MOCK = '0x2';
const PREFERRED_CHAIN_ID_MOCK = '0x3';
const TRANSACTION_ID_MOCK = 'transaction-id-mock';
const PAYING_ACCOUNT_MOCK = '0x4567890abcdef1234567890abcdef1234567890a' as Hex;

const mockStore = configureStore([]);

const STATE_MOCK = {
  metamask: {
    TransactionPayController: {
      transactionData: {},
    },
    remoteFeatureFlags: {},
  },
};

function renderHookWithProvider({
  disable = false,
  disableMoneyAccount = false,
  preferredToken,
  transactionType = TransactionType.perpsDeposit,
  transactionId = TRANSACTION_ID_MOCK,
  from = '0x123',
  remoteFeatureFlags,
  paymentOverride,
  confirmContextValue: confirmContextValueOverride,
}: {
  disable?: boolean;
  disableMoneyAccount?: boolean;
  preferredToken?: SetPayTokenRequest;
  transactionType?: TransactionType;
  transactionId?: string;
  from?: string;
  remoteFeatureFlags?: Record<string, unknown>;
  paymentOverride?: PaymentOverride;
  confirmContextValue?: {
    currentConfirmation: {
      id: string;
      type?: TransactionType;
      txParams: { from: string };
    };
    isScrollToBottomCompleted: boolean;
    setIsScrollToBottomCompleted: jest.Mock;
  };
} = {}) {
  const store = mockStore({
    metamask: {
      ...STATE_MOCK.metamask,
      remoteFeatureFlags: remoteFeatureFlags ?? {},
      transactionData: {
        [transactionId]: paymentOverride ? { paymentOverride } : {},
      },
    },
  });

  const confirmContextValue = confirmContextValueOverride ?? {
    currentConfirmation: {
      id: transactionId,
      type: transactionType,
      txParams: { from },
    },
    isScrollToBottomCompleted: true,
    setIsScrollToBottomCompleted: jest.fn(),
  };

  const wrapper: React.ComponentType<{
    children?: React.ReactNode;
    currentDisable?: boolean;
    currentPreferredToken?: SetPayTokenRequest;
  }> = ({ children }) => (
    <Provider store={store}>
      <ConfirmContext.Provider value={confirmContextValue as never}>
        {children}
      </ConfirmContext.Provider>
    </Provider>
  );

  return renderHook(
    ({
      currentDisable = disable,
      currentPreferredToken = preferredToken,
    }: {
      currentDisable?: boolean;
      currentPreferredToken?: SetPayTokenRequest;
    } = {}) =>
      useAutomaticTransactionPayToken({
        disable: currentDisable,
        disableMoneyAccount,
        preferredToken: currentPreferredToken,
      }),
    { wrapper },
  );
}

describe('useAutomaticTransactionPayToken', () => {
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayAvailableTokensMock = jest.mocked(
    useTransactionPayAvailableTokens,
  );
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const usePostQuoteWithdrawTokenFilterMock = jest.mocked(
    usePostQuoteWithdrawTokenFilter,
  );
  const useTransactionAccountOverrideMock = jest.mocked(
    useTransactionAccountOverride,
  );
  const useTransactionPayingAccountMock = jest.mocked(
    useTransactionPayingAccount,
  );
  const useIsHardwareWalletAccountMock = jest.mocked(
    useIsHardwareWalletAccount,
  );
  const selectMinimumRequiredTokenBalanceMock = jest.mocked(
    selectMinimumRequiredTokenBalance,
  );
  const useImportPayTokenMock = jest.mocked(useImportPayToken);
  const useAutomaticMoneyAccountPayTokenMock = jest.mocked(
    useAutomaticMoneyAccountPayToken,
  );
  const useIsMoneyAccountFlagDefaultMock = jest.mocked(
    useIsMoneyAccountFlagDefault,
  );
  const useIsPayHardwareBlockedMock = jest.mocked(useIsPayHardwareBlocked);

  const setPayTokenMock = jest.fn(async () => undefined);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useRealTimers();

    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: setPayTokenMock,
    });
    setPayTokenMock.mockResolvedValue(undefined);

    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK as Hex,
        chainId: CHAIN_ID_1_MOCK as Hex,
      } as TransactionPayRequiredToken,
    ]);

    useTransactionPayAvailableTokensMock.mockReturnValue([]);
    useTransactionAccountOverrideMock.mockReturnValue(undefined);
    useTransactionPayingAccountMock.mockReturnValue(undefined);
    useIsHardwareWalletAccountMock.mockReturnValue(false);
    selectMinimumRequiredTokenBalanceMock.mockReturnValue(0);
    usePostQuoteWithdrawTokenFilterMock.mockReturnValue({
      filterTokens: (tokens) => tokens,
      isFilterApplied: false,
      isTokenAllowed: () => false,
    });
    useIsMoneyAccountFlagDefaultMock.mockReturnValue(false);
    useIsPayHardwareBlockedMock.mockReturnValue(true);
    useAutomaticMoneyAccountPayTokenMock.mockReturnValue({
      isPending: false,
      shouldSelect: false,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function mockPreferredWithdrawTokenMissingFromTokenList() {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
    ] as Asset[]);
    usePostQuoteWithdrawTokenFilterMock.mockReturnValue({
      filterTokens: () =>
        [
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
          },
        ] as Asset[],
      isFilterApplied: true,
      isTokenAllowed: (chainId, address) =>
        chainId.toLowerCase() === PREFERRED_CHAIN_ID_MOCK &&
        address.toLowerCase() === PREFERRED_TOKEN_ADDRESS_MOCK,
    });
  }

  it('selects first token', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
      {
        address: TOKEN_ADDRESS_3_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
    });
  });

  it('does not select token when no tokens with balance', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([] as Asset[]);

    renderHookWithProvider();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does nothing if no required tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([]);
    useTransactionPayRequiredTokensMock.mockReturnValue([]);

    renderHookWithProvider();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does nothing if disabled', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider({ disable: true });

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does not auto-select a crypto token when Money Account is the flag default', () => {
    useIsMoneyAccountFlagDefaultMock.mockReturnValue(true);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider({ transactionType: TransactionType.perpsDeposit });

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects Monad mUSD when paying with Money Account', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider({
      paymentOverride: PaymentOverride.MoneyAccount,
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: MUSD_TOKEN_ADDRESS,
        chainId: CHAIN_IDS.MONAD,
      }),
    });
  });

  it('re-selects Monad mUSD when the user switches to Money Account', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
    ] as Asset[]);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: `eip155:2/erc20:${TOKEN_ADDRESS_2_MOCK}`,
      } as never,
      setPayToken: setPayTokenMock,
    });

    renderHookWithProvider({
      paymentOverride: PaymentOverride.MoneyAccount,
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: MUSD_TOKEN_ADDRESS,
        chainId: CHAIN_IDS.MONAD,
      }),
    });
  });

  it('logs an error when re-selecting the Money Account pay token fails', async () => {
    const consoleSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const error = new Error('Update failed');
    setPayTokenMock.mockRejectedValue(error);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
    ] as Asset[]);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: `eip155:2/erc20:${TOKEN_ADDRESS_2_MOCK}`,
      } as never,
      setPayToken: setPayTokenMock,
    });

    renderHookWithProvider({
      paymentOverride: PaymentOverride.MoneyAccount,
    });

    await waitFor(() =>
      expect(consoleSpy).toHaveBeenCalledWith(
        'Failed to set automatic pay token',
        error,
      ),
    );

    consoleSpy.mockRestore();
  });

  it('selects preferred payment token when provided with available tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
      {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      }),
    });
  });

  it('does not select token when preferred payment token provided but no tokens available', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([] as Asset[]);

    renderHookWithProvider({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects first available token when preferred token not in available tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      }),
    });
  });

  it('selects a preferred token that is listed after another funded token when selection is held until it arrives', () => {
    const preferredToken = {
      address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
      chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
    };
    const otherFundedToken = {
      address: TOKEN_ADDRESS_1_MOCK,
      chainId: CHAIN_ID_1_MOCK,
    };
    useTransactionPayAvailableTokensMock.mockReturnValue([
      otherFundedToken,
    ] as Asset[]);

    const { rerender } = renderHookWithProvider({
      disable: true,
      preferredToken,
    });

    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionPayAvailableTokensMock.mockReturnValue([
      otherFundedToken,
      preferredToken,
    ] as Asset[]);
    rerender({ currentDisable: false });

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId(preferredToken),
    });
  });

  describe('with disableMoneyAccount', () => {
    const preferredToken = {
      address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
      chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
    };

    beforeEach(() => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        { address: TOKEN_ADDRESS_1_MOCK, chainId: CHAIN_ID_1_MOCK },
        preferredToken,
      ] as Asset[]);
      useAutomaticMoneyAccountPayTokenMock.mockImplementation(
        ({ disable }) => ({ isPending: false, shouldSelect: !disable }),
      );
    });

    it('yields to a balance-based Money Account choice without the option', () => {
      renderHookWithProvider({ preferredToken });

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('selects the funded preferred token instead of a balance-based Money Account choice', () => {
      renderHookWithProvider({ disableMoneyAccount: true, preferredToken });

      expect(useAutomaticMoneyAccountPayTokenMock).toHaveBeenCalledWith(
        expect.objectContaining({ disable: true }),
      );
      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId(preferredToken),
      });
    });

    it('selects the funded preferred token when Money Account is the flag default', () => {
      useIsMoneyAccountFlagDefaultMock.mockReturnValue(true);

      renderHookWithProvider({ disableMoneyAccount: true, preferredToken });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId(preferredToken),
      });
    });

    it('ignores a Money Account payment override', () => {
      renderHookWithProvider({
        disableMoneyAccount: true,
        paymentOverride: PaymentOverride.MoneyAccount,
        preferredToken,
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId(preferredToken),
      });
    });
  });

  it('selects preferred token without availability check for perpsWithdraw', async () => {
    // The user is RECEIVING this token via Relay; they typically have $0
    // wallet balance of it, so the regular `availableTokens` membership check
    // would otherwise fall through to the first balance token.
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider({
      transactionType: TransactionType.perpsWithdraw,
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      }),
    });
  });

  it('selects the first allowlisted withdraw token when the preferred token is not allowlisted', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
    ] as Asset[]);
    usePostQuoteWithdrawTokenFilterMock.mockReturnValue({
      filterTokens: () =>
        [
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
          },
        ] as Asset[],
      isFilterApplied: true,
      isTokenAllowed: () => false,
    });

    renderHookWithProvider({
      transactionType: TransactionType.perpsWithdraw,
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
    });
  });

  it('selects an allowlisted preferred withdraw token before enrichment adds it to the token list', async () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      },
    ] as Asset[]);
    usePostQuoteWithdrawTokenFilterMock.mockReturnValue({
      filterTokens: () =>
        [
          {
            address: TOKEN_ADDRESS_2_MOCK,
            chainId: CHAIN_ID_2_MOCK,
          },
        ] as Asset[],
      isFilterApplied: true,
      isTokenAllowed: (chainId, address) =>
        chainId.toLowerCase() === PREFERRED_CHAIN_ID_MOCK &&
        address.toLowerCase() === PREFERRED_TOKEN_ADDRESS_MOCK,
    });

    renderHookWithProvider({
      transactionType: TransactionType.perpsWithdraw,
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      }),
    });
  });

  it('requests import of the preferred withdraw token when it is not listed', () => {
    mockPreferredWithdrawTokenMissingFromTokenList();

    renderHookWithProvider({
      transactionType: TransactionType.perpsWithdraw,
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    expect(useImportPayTokenMock).toHaveBeenLastCalledWith({
      address: PREFERRED_TOKEN_ADDRESS_MOCK,
      chainId: PREFERRED_CHAIN_ID_MOCK,
      enabled: true,
    });
  });

  it('does not request import for non-withdraw flows', () => {
    renderHookWithProvider({
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    expect(useImportPayTokenMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('does not request import when the preferred withdraw token is already listed', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: PREFERRED_TOKEN_ADDRESS_MOCK,
        chainId: PREFERRED_CHAIN_ID_MOCK,
      },
    ] as Asset[]);

    renderHookWithProvider({
      transactionType: TransactionType.perpsWithdraw,
      preferredToken: {
        address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
        chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
      },
    });

    expect(useImportPayTokenMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('selects the preferred withdraw token when it is missing from available tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([]);

    renderHookWithProvider({
      transactionType: TransactionType.perpsWithdraw,
      preferredToken: {
        address: ARBITRUM_USDC.address,
        chainId: ARBITRUM_USDC.chainId,
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: ARBITRUM_USDC.address,
        chainId: ARBITRUM_USDC.chainId,
      }),
    });
  });

  it('does nothing when payToken is already set', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: `eip155:2/erc20:${TOKEN_ADDRESS_2_MOCK}`,
      } as never,
      setPayToken: setPayTokenMock,
    });
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_1_MOCK, chainId: CHAIN_ID_1_MOCK },
    ] as Asset[]);

    renderHookWithProvider();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('does not re-dispatch on re-render for the same transactionId', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_2_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);

    const { rerender } = renderHookWithProvider();

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);

    rerender();

    expect(setPayTokenMock).toHaveBeenCalledTimes(1);
  });

  it('re-selects the pay token when the account override changes', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: `eip155:2/erc20:${TOKEN_ADDRESS_2_MOCK}`,
      } as never,
      setPayToken: setPayTokenMock,
    });
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_1_MOCK, chainId: CHAIN_ID_1_MOCK },
    ] as Asset[]);
    useTransactionAccountOverrideMock.mockReturnValue(undefined);

    const { rerender } = renderHookWithProvider();

    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionAccountOverrideMock.mockReturnValue(
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex,
    );
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_3_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);

    rerender();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_3_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
    });
  });

  it('does not select the required-token fallback when account override changes with no funding tokens', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_2_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);
    useTransactionAccountOverrideMock.mockReturnValue(undefined);

    const { rerender } = renderHookWithProvider();
    expect(setPayTokenMock).toHaveBeenCalled();
    setPayTokenMock.mockClear();

    // Simulate TransactionPayController clearing paymentToken on override.
    useTransactionAccountOverrideMock.mockReturnValue(
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex,
    );
    useTransactionPayAvailableTokensMock.mockReturnValue([] as Asset[]);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: setPayTokenMock,
    });

    rerender();

    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects a funding token once tokens load after an account override change', () => {
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_2_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);
    useTransactionAccountOverrideMock.mockReturnValue(undefined);

    const { rerender } = renderHookWithProvider();
    expect(setPayTokenMock).toHaveBeenCalled();
    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue(
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex,
    );
    useTransactionPayAvailableTokensMock.mockReturnValue([] as Asset[]);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: setPayTokenMock,
    });
    rerender();
    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_3_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);
    rerender();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_3_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
    });
  });

  it('falls back to the first available token when no preferred flag token meets the minimum', () => {
    selectMinimumRequiredTokenBalanceMock.mockReturnValue(100);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
        fiat: { balance: 5 },
      },
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
        fiat: { balance: 50 },
      },
    ] as Asset[]);

    renderHookWithProvider({
      remoteFeatureFlags: {
        confirmations_pay_tokens: {
          preferredTokens: {
            overrides: {
              perpsDeposit: [
                {
                  address: TOKEN_ADDRESS_1_MOCK,
                  chainId: CHAIN_ID_1_MOCK,
                },
              ],
            },
          },
        },
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      }),
    });
  });

  describe('money account deposit zero-balance tokens', () => {
    it('selects a funded token for a hardware wallet deposit', () => {
      useIsHardwareWalletAccountMock.mockReturnValue(true);
      useIsPayHardwareBlockedMock.mockReturnValue(false);
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 0 },
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 50 },
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        }),
      });
    });

    it('prefers a funded token on a chain with native gas for a hardware wallet deposit', () => {
      useTransactionPayingAccountMock.mockReturnValue(PAYING_ACCOUNT_MOCK);
      useIsHardwareWalletAccountMock.mockReturnValue(true);
      useIsPayHardwareBlockedMock.mockReturnValue(false);
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 20 },
          rawBalance: '0x1312d00',
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 5 },
          isNative: true,
          rawBalance: '0x1',
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        }),
      });
      expect(useIsHardwareWalletAccountMock).toHaveBeenCalledWith(
        PAYING_ACCOUNT_MOCK,
      );
    });

    it('uses the required token when hardware funding is blocked', () => {
      useIsHardwareWalletAccountMock.mockReturnValue(true);
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 50 },
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        }),
      });
    });

    it('auto-selects for an enabled hardware pay flow regardless of transaction type', () => {
      useIsHardwareWalletAccountMock.mockReturnValue(true);
      useIsPayHardwareBlockedMock.mockReturnValue(false);
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.musdConversion,
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        }),
      });
    });

    it('skips a zero-balance preferred flag token and selects the highest funded token', () => {
      // `minimumRequiredTokenBalance` defaults to 0, so without the
      // deposit-specific filter a $0 preferred token would outrank a funded one.
      selectMinimumRequiredTokenBalanceMock.mockReturnValue(0);
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 50 },
        },
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 0 },
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.moneyAccountDeposit,
        remoteFeatureFlags: {
          confirmations_pay_tokens: {
            preferredTokens: {
              overrides: {
                moneyAccountDeposit: [
                  {
                    address: TOKEN_ADDRESS_1_MOCK,
                    chainId: CHAIN_ID_1_MOCK,
                  },
                ],
              },
            },
          },
        },
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        }),
      });
    });

    it('skips a zero-balance caller preferred token and selects the highest funded token', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 50 },
        },
        {
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          chainId: PREFERRED_CHAIN_ID_MOCK,
          fiat: { balance: 0 },
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.moneyAccountDeposit,
        preferredToken: {
          address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
          chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
        },
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
        }),
      });
    });

    it('still selects a funded preferred token', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 50 },
        },
        {
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          chainId: PREFERRED_CHAIN_ID_MOCK,
          fiat: { balance: 10 },
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.moneyAccountDeposit,
        preferredToken: {
          address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
          chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
        },
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          chainId: PREFERRED_CHAIN_ID_MOCK,
        }),
      });
    });

    it('does not select any token when every available token has a zero balance', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 0 },
        },
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 0 },
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.moneyAccountDeposit,
      });

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('still selects a zero-balance preferred token for perps deposits', () => {
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_2_MOCK,
          chainId: CHAIN_ID_2_MOCK,
          fiat: { balance: 50 },
        },
        {
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          chainId: PREFERRED_CHAIN_ID_MOCK,
          fiat: { balance: 0 },
        },
      ] as Asset[]);

      renderHookWithProvider({
        transactionType: TransactionType.perpsDeposit,
        preferredToken: {
          address: PREFERRED_TOKEN_ADDRESS_MOCK as Hex,
          chainId: PREFERRED_CHAIN_ID_MOCK as Hex,
        },
      });

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: PREFERRED_TOKEN_ADDRESS_MOCK,
          chainId: PREFERRED_CHAIN_ID_MOCK,
        }),
      });
    });
  });

  it('selects a no-fee token that meets the minimum over the first available token', () => {
    selectMinimumRequiredTokenBalanceMock.mockReturnValue(5);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
        fiat: { balance: 20 },
      },
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
        fiat: { balance: 10 },
      },
    ] as Asset[]);

    renderHookWithProvider({
      remoteFeatureFlags: {
        confirmations_relay_fixed_spread: {
          chains: { src: CHAIN_ID_2_MOCK, dst: CHAIN_ID_1_MOCK },
          tokens: {
            fee: TOKEN_ADDRESS_2_MOCK,
            other: TOKEN_ADDRESS_1_MOCK,
          },
          routes: [['src', 'fee', 'dst', 'other']],
        },
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
    });
  });

  it('does not prefer a no-fee token for a hardware payer', () => {
    useIsHardwareWalletAccountMock.mockReturnValue(true);
    useIsPayHardwareBlockedMock.mockReturnValue(false);
    selectMinimumRequiredTokenBalanceMock.mockReturnValue(5);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
        fiat: { balance: 20 },
      },
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
        fiat: { balance: 10 },
      },
    ] as Asset[]);

    renderHookWithProvider({
      transactionType: TransactionType.moneyAccountDeposit,
      remoteFeatureFlags: {
        confirmations_relay_fixed_spread: {
          chains: { src: CHAIN_ID_2_MOCK, dst: CHAIN_ID_1_MOCK },
          tokens: {
            fee: TOKEN_ADDRESS_2_MOCK,
            other: TOKEN_ADDRESS_1_MOCK,
          },
          routes: [['src', 'fee', 'dst', 'other']],
        },
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      }),
    });
  });

  it('leaves pay token unset after empty-account reselect timeout', () => {
    jest.useFakeTimers();
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_2_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);
    useTransactionAccountOverrideMock.mockReturnValue(undefined);

    const { rerender } = renderHookWithProvider();
    expect(setPayTokenMock).toHaveBeenCalled();
    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue(
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex,
    );
    useTransactionPayAvailableTokensMock.mockReturnValue([] as Asset[]);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: setPayTokenMock,
    });
    rerender();
    expect(setPayTokenMock).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(ACCOUNT_RESELECT_EMPTY_TIMEOUT_MS);
    });

    // Deposit flows intentionally do not fall back to the required destination
    // token when the selected account has no funding balance.
    expect(setPayTokenMock).not.toHaveBeenCalled();
  });

  it('selects a funding token that arrives after empty-account reselect timeout', () => {
    jest.useFakeTimers();
    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_2_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);
    useTransactionAccountOverrideMock.mockReturnValue(undefined);

    const { rerender } = renderHookWithProvider();
    expect(setPayTokenMock).toHaveBeenCalled();
    setPayTokenMock.mockClear();

    useTransactionAccountOverrideMock.mockReturnValue(
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Hex,
    );
    useTransactionPayAvailableTokensMock.mockReturnValue([] as Asset[]);
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: setPayTokenMock,
    });
    rerender();
    expect(setPayTokenMock).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(ACCOUNT_RESELECT_EMPTY_TIMEOUT_MS);
    });
    rerender();
    expect(setPayTokenMock).not.toHaveBeenCalled();

    useTransactionPayAvailableTokensMock.mockReturnValue([
      { address: TOKEN_ADDRESS_3_MOCK, chainId: CHAIN_ID_2_MOCK },
    ] as Asset[]);
    rerender();

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_3_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
    });
  });

  it('selects preferred flag token with highest fiat balance among eligible tokens', () => {
    selectMinimumRequiredTokenBalanceMock.mockReturnValue(5);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
        fiat: { balance: 10 },
      },
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
        fiat: { balance: 20 },
      },
    ] as Asset[]);

    renderHookWithProvider({
      remoteFeatureFlags: {
        confirmations_pay_tokens: {
          preferredTokens: {
            overrides: {
              perpsDeposit: [
                {
                  address: TOKEN_ADDRESS_2_MOCK,
                  chainId: CHAIN_ID_2_MOCK,
                },
                {
                  address: TOKEN_ADDRESS_1_MOCK,
                  chainId: CHAIN_ID_1_MOCK,
                },
              ],
            },
          },
        },
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      }),
    });
  });

  it('skips preferred flag tokens below the minimum required balance', () => {
    selectMinimumRequiredTokenBalanceMock.mockReturnValue(15);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
        fiat: { balance: 10 },
      },
      {
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
        fiat: { balance: 20 },
      },
    ] as Asset[]);

    renderHookWithProvider({
      remoteFeatureFlags: {
        confirmations_pay_tokens: {
          preferredTokens: {
            overrides: {
              perpsDeposit: [
                {
                  address: TOKEN_ADDRESS_1_MOCK,
                  chainId: CHAIN_ID_1_MOCK,
                },
                {
                  address: TOKEN_ADDRESS_2_MOCK,
                  chainId: CHAIN_ID_2_MOCK,
                },
              ],
            },
          },
        },
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_2_MOCK,
        chainId: CHAIN_ID_2_MOCK,
      }),
    });
  });

  it('resolves preferred flag tokens from nested type on batch transactions', () => {
    selectMinimumRequiredTokenBalanceMock.mockReturnValue(5);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
        fiat: { balance: 20 },
      },
    ] as Asset[]);

    renderHookWithProvider({
      confirmContextValue: {
        currentConfirmation: {
          id: TRANSACTION_ID_MOCK,
          type: TransactionType.batch,
          // Real money-account deposits are `[approve, deposit]` — the
          // meaningful type is not the first nested entry.
          nestedTransactions: [
            { type: TransactionType.tokenMethodApprove },
            { type: TransactionType.moneyAccountDeposit },
          ],
          txParams: { from: '0x123' },
        } as never,
        isScrollToBottomCompleted: true,
        setIsScrollToBottomCompleted: jest.fn(),
      },
      remoteFeatureFlags: {
        confirmations_pay_tokens: {
          preferredTokens: {
            overrides: {
              moneyAccountDeposit: [
                {
                  address: TOKEN_ADDRESS_1_MOCK,
                  chainId: CHAIN_ID_1_MOCK,
                },
              ],
            },
          },
        },
      },
    });

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: TOKEN_ADDRESS_1_MOCK,
        chainId: CHAIN_ID_1_MOCK,
      }),
    });
  });

  describe('money account balance default', () => {
    it('does not select a token while the Money Account balance is loading', () => {
      useAutomaticMoneyAccountPayTokenMock.mockReturnValue({
        isPending: true,
        shouldSelect: false,
      });
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
        },
      ] as Asset[]);

      renderHookWithProvider();

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('does not select a token when Money Account is the better funding source', () => {
      useAutomaticMoneyAccountPayTokenMock.mockReturnValue({
        isPending: false,
        shouldSelect: true,
      });
      useTransactionPayAvailableTokensMock.mockReturnValue([
        {
          address: TOKEN_ADDRESS_1_MOCK,
          chainId: CHAIN_ID_1_MOCK,
          fiat: { balance: 2 },
        },
      ] as Asset[]);

      renderHookWithProvider();

      expect(setPayTokenMock).not.toHaveBeenCalled();
    });
  });
});
