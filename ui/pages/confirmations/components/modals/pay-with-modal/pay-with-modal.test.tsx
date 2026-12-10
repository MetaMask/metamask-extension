import React from 'react';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { TransactionType } from '@metamask/transaction-controller';
import { renderWithProvider } from '../../../../../../test/lib/render-helpers-navigate';
import { enLocale as messages } from '../../../../../../test/lib/i18n-helpers';
import mockState from '../../../../../../test/data/mock-state.json';
import configureStore from '../../../../../store/store';
import { useDispatch } from '../../../../../store/hooks';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { useTransactionPayBlockedTokens } from '../../../hooks/pay/useTransactionPayBlockedTokens';
import { usePostQuoteWithdrawTokenFilter } from '../../../hooks/pay/useWithdrawTokenFilter';
import { getAvailableTokens } from '../../../utils/transaction-pay';
import {
  useMusdConversionTokens,
  useMusdPaymentToken,
} from '../../../../../hooks/musd';
import { useConfirmContext } from '../../../context/confirm';
import {
  addToken,
  findNetworkClientIdByChainId,
} from '../../../../../store/actions';
import {
  selectIsMoneyAccountTransactionEnabled,
  selectIsSolanaPayEnabled,
} from '../../../selectors/feature-flags';
import { usePayWithSections } from '../../../hooks/pay/usePayWithSections';
import { useClearPaymentOverride } from '../../../hooks/pay/useClearPaymentOverride';
import { encodeEvmAssetId } from '../../../../../../shared/lib/transaction/pay-token';
import { PayWithModal } from './pay-with-modal';

jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPayBlockedTokens');
jest.mock('../../../hooks/pay/useWithdrawTokenFilter');
jest.mock('../../../hooks/pay/usePayWithSections');
jest.mock('../../../hooks/pay/useClearPaymentOverride');
jest.mock('../../../utils/transaction-pay', () => {
  const actual = jest.requireActual('../../../utils/transaction-pay');
  return {
    getAvailableTokens: jest.fn(),
    isPaymentTokenSelected: actual.isPaymentTokenSelected,
    isSolanaPaySource: actual.isSolanaPaySource,
  };
});
jest.mock('../../../../../hooks/musd');
jest.mock('../../../selectors/feature-flags', () => ({
  ...jest.requireActual('../../../selectors/feature-flags'),
  selectIsMoneyAccountTransactionEnabled: jest.fn(),
  selectIsSolanaPayEnabled: jest.fn(),
}));
jest.mock('../../../context/confirm', () => ({
  useConfirmContext: jest.fn(),
}));
jest.mock('../../../../../store/actions', () => ({
  addToken: jest.fn(),
  findNetworkClientIdByChainId: jest.fn(),
}));

// Zero-balance non-native token used to exercise the perpsWithdraw addToken
// import branch.
const PERPS_WITHDRAW_TOKEN = {
  address: '0xaaa0000000000000000000000000000000000aaa' as const,
  chainId: '0xa4b1' as const,
  isNative: false,
  rawBalance: '0x0',
  symbol: 'BNB',
  decimals: 18,
  image: './bnb.png',
};

const SOLANA_TOKEN = {
  accountId: 'solana-account-id',
  accountType: 'solana:data-account',
  assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501' as const,
  balance: '1.5',
  chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  isNative: true,
  symbol: 'SOL',
};

jest.mock('../../send/asset', () => ({
  Asset: ({
    onAssetSelect,
    tokenFilter,
    hideNfts,
    includeNoBalance,
    tagRenderers,
    searchPlaceholder,
  }: {
    onAssetSelect?: (token: Record<string, unknown>) => void;
    tokenFilter?: (tokens: unknown[]) => unknown[];
    hideNfts?: boolean;
    includeNoBalance?: boolean;
    tagRenderers?: unknown[];
    searchPlaceholder?: string;
  }) => {
    if (tokenFilter) {
      tokenFilter([]);
    }

    return (
      <div data-testid="asset-component">
        <span data-testid="hide-nfts">{String(hideNfts)}</span>
        <span data-testid="include-no-balance">{String(includeNoBalance)}</span>
        <span data-testid="has-tag-renderers">
          {String(Boolean(tagRenderers?.length))}
        </span>
        <span data-testid="search-placeholder">
          {String(searchPlaceholder)}
        </span>
        <button
          data-testid="select-token"
          onClick={() => onAssetSelect?.({ address: '0x123', chainId: '0x1' })}
        >
          Select Token
        </button>
        <button
          data-testid="select-current-token"
          onClick={() =>
            onAssetSelect?.({
              address: '0x0000000000000000000000000000000000000000',
              chainId: '0x1',
            })
          }
        >
          Select Current Token
        </button>
        <button
          data-testid="select-disabled-token"
          onClick={() =>
            onAssetSelect?.({
              address: '0x456',
              chainId: '0x1',
              disabled: true,
            })
          }
        >
          Select Disabled Token
        </button>
        <button
          data-testid="select-perps-withdraw-token"
          onClick={() => onAssetSelect?.(PERPS_WITHDRAW_TOKEN)}
        >
          Select Perps Withdraw Token
        </button>
        <button
          data-testid="select-solana-token"
          onClick={() => onAssetSelect?.(SOLANA_TOKEN)}
        >
          Select Solana Token
        </button>
      </div>
    );
  },
}));

// `PayWithModal` calls `useDispatch()` for the perpsWithdraw `addToken`
// import path, so the component needs a redux store at render time. The
// non-perpsWithdraw test cases never actually dispatch — a default mock-state
// store is enough to satisfy the hook.
const renderModal = (props: { isOpen: boolean; onClose: () => void }) =>
  renderWithProvider(<PayWithModal {...props} />, configureStore(mockState));

describe('PayWithModal', () => {
  const setPayTokenMock = jest.fn();
  const onMusdPaymentTokenChangeMock = jest.fn();
  const onCloseMock = jest.fn();
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const useTransactionPayBlockedTokensMock = jest.mocked(
    useTransactionPayBlockedTokens,
  );
  const getAvailableTokensMock = jest.mocked(getAvailableTokens);
  const useMusdConversionTokensMock = jest.mocked(useMusdConversionTokens);
  const useMusdPaymentTokenMock = jest.mocked(useMusdPaymentToken);
  const useConfirmContextMock = jest.mocked(useConfirmContext);
  const usePostQuoteWithdrawTokenFilterMock = jest.mocked(
    usePostQuoteWithdrawTokenFilter,
  );
  const selectIsMoneyAccountTransactionEnabledMock = jest.mocked(
    selectIsMoneyAccountTransactionEnabled,
  );
  const usePayWithSectionsMock = jest.mocked(usePayWithSections);
  const clearOverrideMock = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();

    jest.mocked(useClearPaymentOverride).mockReturnValue(clearOverrideMock);

    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {},
    } as ReturnType<typeof useConfirmContext>);
    selectIsMoneyAccountTransactionEnabledMock.mockReturnValue(false);
    jest.mocked(selectIsSolanaPayEnabled).mockReturnValue(false);
    usePayWithSectionsMock.mockReturnValue({ sections: [] });

    getAvailableTokensMock.mockImplementation(({ tokens }) => tokens as never);
    useTransactionPayBlockedTokensMock.mockReturnValue({
      chainIds: [],
      tokens: [],
    });
    usePostQuoteWithdrawTokenFilterMock.mockReturnValue({
      filterTokens: (tokens) => tokens,
      isFilterApplied: false,
      isTokenAllowed: () => false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([]);
    useMusdConversionTokensMock.mockReturnValue({
      filterTokens: (tokens) => tokens,
      filterAllowedTokens: (tokens) => tokens,
      isConversionToken: () => false,
      isMusdSupportedOnChain: () => false,
      hasConvertibleTokensByChainId: () => false,
      tokens: [],
      defaultPaymentToken: null,
    });

    useMusdPaymentTokenMock.mockReturnValue({
      onPaymentTokenChange: onMusdPaymentTokenChangeMock,
      isReplacing: false,
    });

    useTransactionPayTokenMock.mockReturnValue({
      payToken: {
        assetId: 'eip155:1/slip44:60',
        balanceFiat: '$100.00',
        balanceHuman: '0.05',
        balanceRaw: '50000000000000000',
        balanceUsd: '100.00',
        decimals: 18,
        symbol: 'ETH',
      },
      setPayToken: setPayTokenMock,
      isNative: true,
    });
  });

  it('renders modal with header', () => {
    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(
      screen.getByText(messages.payWithModalTitle.message),
    ).toBeInTheDocument();
    expect(screen.getByTestId('search-placeholder')).toHaveTextContent(
      'undefined',
    );
  });

  it('renders Receive header for money account withdraw', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        type: TransactionType.moneyAccountWithdraw,
      },
    } as ReturnType<typeof useConfirmContext>);

    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(screen.getByText(messages.withdrawTo.message)).toBeInTheDocument();
  });

  it('renders Asset component with correct props', () => {
    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(screen.getByTestId('asset-component')).toBeInTheDocument();
    expect(screen.getByTestId('hide-nfts')).toHaveTextContent('true');
    expect(screen.getByTestId('include-no-balance')).toHaveTextContent('true');
    expect(screen.getByTestId('has-tag-renderers')).toHaveTextContent('false');
  });

  it('passes no-fee tag renderers for money account deposits', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        type: TransactionType.moneyAccountDeposit,
      },
    } as ReturnType<typeof useConfirmContext>);

    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(screen.getByTestId('has-tag-renderers')).toHaveTextContent('true');
  });

  it('passes no-fee tag renderers for money account withdraws', () => {
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        type: TransactionType.moneyAccountWithdraw,
      },
    } as ReturnType<typeof useConfirmContext>);

    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(screen.getByTestId('has-tag-renderers')).toHaveTextContent('true');
  });

  it('calls onClose when close button is clicked', () => {
    renderModal({ isOpen: true, onClose: onCloseMock });

    const closeButton = screen.getByLabelText(messages.close.message);
    fireEvent.click(closeButton);

    expect(onCloseMock).toHaveBeenCalled();
  });

  it('calls setPayToken and closes modal when token is selected', () => {
    renderModal({ isOpen: true, onClose: onCloseMock });

    const selectButton = screen.getByTestId('select-token');
    fireEvent.click(selectButton);

    expect(setPayTokenMock).toHaveBeenCalledWith({
      assetId: encodeEvmAssetId({
        address: '0x123',
        chainId: '0x1',
      }),
    });
    expect(onCloseMock).toHaveBeenCalled();
  });

  it('filters tokens using getAvailableTokens with payToken and requiredTokens', () => {
    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(getAvailableTokensMock).toHaveBeenCalledWith(
      expect.objectContaining({
        payToken: expect.objectContaining({
          assetId: 'eip155:1/slip44:60',
        }),
        requiredTokens: [],
      }),
    );
  });

  it('offers Solana sources when the Solana Pay flag is on', () => {
    jest.mocked(selectIsSolanaPayEnabled).mockReturnValue(true);
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        type: TransactionType.perpsDeposit,
      },
    } as ReturnType<typeof useConfirmContext>);

    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(getAvailableTokensMock).toHaveBeenCalledWith(
      expect.objectContaining({ isSolanaPayEnabled: true }),
    );
  });

  it('does not offer Solana as a destination when the withdraw allowlist is not applied', () => {
    jest.mocked(selectIsSolanaPayEnabled).mockReturnValue(true);
    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        type: TransactionType.perpsWithdraw,
      },
    } as ReturnType<typeof useConfirmContext>);

    renderModal({ isOpen: true, onClose: onCloseMock });

    expect(getAvailableTokensMock).toHaveBeenCalledWith(
      expect.objectContaining({ isSolanaPayEnabled: false }),
    );
  });

  it('does not render when isOpen is false', () => {
    renderModal({ isOpen: false, onClose: onCloseMock });

    expect(
      screen.queryByText(messages.payWith.message),
    ).not.toBeInTheDocument();
  });

  it('does not call setPayToken when disabled token is selected', () => {
    renderModal({ isOpen: true, onClose: onCloseMock });

    const selectDisabledButton = screen.getByTestId('select-disabled-token');
    fireEvent.click(selectDisabledButton);

    expect(setPayTokenMock).not.toHaveBeenCalled();
    expect(onCloseMock).not.toHaveBeenCalled();
  });

  describe('mUSD conversion token selection', () => {
    beforeEach(() => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          type: TransactionType.musdConversion,
        },
      } as ReturnType<typeof useConfirmContext>);
    });

    it('calls onMusdPaymentTokenChange instead of setPayToken for mUSD conversions', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-token'));

      expect(onMusdPaymentTokenChangeMock).toHaveBeenCalledWith({
        address: '0x123',
        chainId: '0x1',
      });
      expect(setPayTokenMock).not.toHaveBeenCalled();
    });

    it('closes modal after mUSD token selection', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-token'));

      expect(onCloseMock).toHaveBeenCalled();
    });

    it('does not call onMusdPaymentTokenChange when disabled token is selected', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-disabled-token'));

      expect(onMusdPaymentTokenChangeMock).not.toHaveBeenCalled();
      expect(onCloseMock).not.toHaveBeenCalled();
    });
  });

  describe('non-mUSD token selection', () => {
    it('calls setPayToken and not onMusdPaymentTokenChange for non-mUSD transactions', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-token'));

      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: encodeEvmAssetId({
          address: '0x123',
          chainId: '0x1',
        }),
      });
      expect(onMusdPaymentTokenChangeMock).not.toHaveBeenCalled();
    });

    it('selects a Solana source by CAIP asset ID', async () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-solana-token'));

      await waitFor(() => expect(onCloseMock).toHaveBeenCalled());
      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: SOLANA_TOKEN.assetId,
      });
      expect(onMusdPaymentTokenChangeMock).not.toHaveBeenCalled();
    });

    it('clears the payment override when selecting a Solana source', async () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-solana-token'));

      await waitFor(() => expect(onCloseMock).toHaveBeenCalled());
      expect(clearOverrideMock).toHaveBeenCalled();
    });

    it('keeps the Money Account override when selecting a Solana source on a Money Account deposit', async () => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          type: TransactionType.moneyAccountDeposit,
        },
      } as ReturnType<typeof useConfirmContext>);
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-solana-token'));

      await waitFor(() => expect(onCloseMock).toHaveBeenCalled());
      expect(clearOverrideMock).not.toHaveBeenCalled();
      expect(setPayTokenMock).toHaveBeenCalledWith({
        assetId: SOLANA_TOKEN.assetId,
      });
    });

    it('does not reselect the Solana source that is already selected', () => {
      useTransactionPayTokenMock.mockReturnValue({
        payToken: {
          assetId: SOLANA_TOKEN.assetId,
          balanceFiat: '$150.00',
          balanceHuman: '1.5',
          balanceRaw: '1500000000',
          balanceUsd: '150.00',
          decimals: 9,
          symbol: 'SOL',
        },
        setPayToken: setPayTokenMock,
        isNative: true,
      });
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-solana-token'));

      expect(setPayTokenMock).not.toHaveBeenCalled();
      expect(onCloseMock).toHaveBeenCalled();
    });

    it('does not call setPayToken when the selected token matches the current payToken', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-current-token'));

      expect(setPayTokenMock).not.toHaveBeenCalled();
      expect(onCloseMock).toHaveBeenCalled();
    });
  });

  describe('withdrawal receive-token picker copy', () => {
    beforeEach(() => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          type: TransactionType.perpsWithdraw,
        },
      } as ReturnType<typeof useConfirmContext>);
    });

    it('shows the receive title instead of pay with', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      expect(screen.getByText(messages.withdrawTo.message)).toBeInTheDocument();
      expect(
        screen.queryByText(messages.payWithModalTitle.message),
      ).not.toBeInTheDocument();
    });

    it('passes the search tokens placeholder to the asset picker', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      expect(screen.getByTestId('search-placeholder')).toHaveTextContent(
        messages.searchTokens.message,
      );
    });
  });

  describe('perpsWithdraw destination token import', () => {
    const addTokenMock = jest.mocked(addToken);
    const findNetworkClientIdByChainIdMock = jest.mocked(
      findNetworkClientIdByChainId,
    );

    beforeEach(() => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          type: TransactionType.perpsWithdraw,
        },
      } as ReturnType<typeof useConfirmContext>);

      findNetworkClientIdByChainIdMock.mockResolvedValue('arbitrum-client');
      // `addToken` is a thunk; `dispatch(thunk)` returns whatever the thunk
      // returns. The component awaits the dispatch, so a resolved jest.fn
      // wrapped as a thunk-returning jest.fn is enough.
      addTokenMock.mockReturnValue(jest.fn().mockResolvedValue(undefined));
    });

    it('imports a zero-balance non-native token before calling setPayToken', async () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-perps-withdraw-token'));

      await waitFor(() => {
        expect(setPayTokenMock).toHaveBeenCalledWith({
          assetId: encodeEvmAssetId({
            address: PERPS_WITHDRAW_TOKEN.address,
            chainId: PERPS_WITHDRAW_TOKEN.chainId,
          }),
        });
      });

      expect(findNetworkClientIdByChainIdMock).toHaveBeenCalledWith(
        PERPS_WITHDRAW_TOKEN.chainId,
      );
      expect(addTokenMock).toHaveBeenCalledWith(
        {
          address: PERPS_WITHDRAW_TOKEN.address,
          symbol: PERPS_WITHDRAW_TOKEN.symbol,
          decimals: PERPS_WITHDRAW_TOKEN.decimals,
          networkClientId: 'arbitrum-client',
          image: PERPS_WITHDRAW_TOKEN.image,
        },
        true,
      );
      expect(onCloseMock).toHaveBeenCalled();
    });

    it('uses the withdraw token filter without applying the regular available-token filter', () => {
      const withdrawTokenFilterMock = jest
        .fn()
        .mockReturnValue([PERPS_WITHDRAW_TOKEN]);
      usePostQuoteWithdrawTokenFilterMock.mockReturnValue({
        filterTokens: withdrawTokenFilterMock,
        isFilterApplied: true,
        isTokenAllowed: () => true,
      });

      renderModal({ isOpen: true, onClose: onCloseMock });

      expect(withdrawTokenFilterMock).toHaveBeenCalledWith([]);
      expect(getAvailableTokensMock).not.toHaveBeenCalled();
    });

    it('keeps the modal open and skips setPayToken when token import fails', async () => {
      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);

      addTokenMock.mockReturnValue(
        jest.fn().mockRejectedValue(new Error('network down')),
      );

      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(screen.getByTestId('select-perps-withdraw-token'));

      await waitFor(() => {
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          'Failed to import withdraw destination token',
          expect.any(Error),
        );
      });

      expect(setPayTokenMock).not.toHaveBeenCalled();
      expect(onCloseMock).not.toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });
  });

  describe('money account pay sections', () => {
    beforeEach(() => {
      selectIsMoneyAccountTransactionEnabledMock.mockReturnValue(true);
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          type: TransactionType.perpsDeposit,
        },
      } as ReturnType<typeof useConfirmContext>);
      usePayWithSectionsMock.mockReturnValue({
        sections: [
          {
            id: 'money-account',
            title: '',
            testId: 'pay-with-section-money-account',
            rows: [
              {
                id: 'money-account-musd',
                icon: <span />,
                title: 'Money account',
                subtitle: '$7.05 available',
                testId: 'pay-with-money-account-row',
              },
            ],
          },
          {
            id: 'crypto',
            title: 'Crypto',
            testId: 'pay-with-section-crypto',
            rows: [
              {
                id: 'crypto-other-assets',
                icon: <span />,
                title: 'Other assets',
                subtitle: 'Select from your tokens',
                trailingElement: 'chevron',
                onPress: jest.fn(),
                testId: 'pay-with-crypto-section-other-assets-row',
              },
            ],
          },
        ],
      });
    });

    it('renders sectioned pay options when money account transactions are enabled', () => {
      renderModal({ isOpen: true, onClose: onCloseMock });

      expect(screen.getByTestId('pay-with-sections')).toBeInTheDocument();
      expect(
        screen.getByTestId('pay-with-money-account-row'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.payWithMoneyAccount.message),
      ).toBeInTheDocument();
      expect(screen.queryByTestId('asset-component')).not.toBeInTheDocument();
    });

    it('keeps the token asset picker when money account transactions are disabled', () => {
      selectIsMoneyAccountTransactionEnabledMock.mockReturnValue(false);

      renderModal({ isOpen: true, onClose: onCloseMock });

      expect(screen.getByTestId('asset-component')).toBeInTheDocument();
      expect(screen.queryByTestId('pay-with-sections')).not.toBeInTheDocument();
    });

    it('renders sectioned pay options for perpsWithdraw when enabled', () => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          type: TransactionType.perpsWithdraw,
        },
      } as ReturnType<typeof useConfirmContext>);

      renderModal({ isOpen: true, onClose: onCloseMock });

      expect(screen.getByTestId('pay-with-sections')).toBeInTheDocument();
      expect(
        screen.getByTestId('pay-with-money-account-row'),
      ).toBeInTheDocument();
      expect(screen.queryByTestId('asset-component')).not.toBeInTheDocument();
    });

    it('keeps the token asset picker for perpsWithdraw when money account is disabled', () => {
      selectIsMoneyAccountTransactionEnabledMock.mockReturnValue(false);
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          type: TransactionType.perpsWithdraw,
        },
      } as ReturnType<typeof useConfirmContext>);

      renderModal({ isOpen: true, onClose: onCloseMock });

      expect(screen.getByTestId('asset-component')).toBeInTheDocument();
      expect(screen.queryByTestId('pay-with-sections')).not.toBeInTheDocument();
    });

    it('switches to the asset picker when Other assets is pressed', () => {
      usePayWithSectionsMock.mockImplementation(({ onOtherAssetsPress }) => ({
        sections: [
          {
            id: 'crypto',
            title: 'Crypto',
            testId: 'pay-with-section-crypto',
            rows: [
              {
                id: 'crypto-other-assets',
                icon: <span />,
                title: 'Other assets',
                onPress: () => onOtherAssetsPress(),
                testId: 'pay-with-crypto-section-other-assets-row',
              },
            ],
          },
        ],
      }));

      renderModal({ isOpen: true, onClose: onCloseMock });

      fireEvent.click(
        screen.getByTestId('pay-with-crypto-section-other-assets-row'),
      );

      expect(screen.getByTestId('asset-component')).toBeInTheDocument();
      expect(screen.queryByTestId('pay-with-sections')).not.toBeInTheDocument();
    });
  });
});
