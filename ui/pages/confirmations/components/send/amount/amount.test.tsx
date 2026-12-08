import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react';

import mockState from '../../../../../../test/data/mock-state.json';
import {
  BITCOIN_ASSET,
  EVM_ASSET,
  EVM_NATIVE_ASSET,
  MOCK_NFT1155,
  MOCK_NFT721,
  SOLANA_ASSET,
} from '../../../../../../test/data/send/assets';
import { Numeric } from '../../../../../../shared/lib/Numeric';
import { renderWithProvider } from '../../../../../../test/lib/render-helpers-navigate';
import { enLocale as messages } from '../../../../../../test/lib/i18n-helpers';
import configureStore from '../../../../../store/store';
import * as AmountSelectionMetrics from '../../../hooks/send/metrics/useAmountSelectionMetrics';
import * as BalanceFunctions from '../../../hooks/send/useBalance';
import * as CurrencyConversions from '../../../hooks/send/useCurrencyConversions';
import * as MaxAmount from '../../../hooks/send/useMaxAmount';
import * as SendContext from '../../../context/send';
import { Amount } from './amount';

const TRON_ASSET = {
  ...SOLANA_ASSET,
  address: 'tron:728126428/slip44:195',
  chainId: 'tron:728126428',
  isNative: true,
};

const render = (args?: Record<string, unknown>, mockAmountError?: string) => {
  const store = configureStore(args ?? mockState);

  return renderWithProvider(<Amount amountError={mockAmountError} />, store);
};

describe('Amount', () => {
  it('should render correctly', () => {
    const { getByText } = render();

    expect(getByText(messages.amount.message)).toBeInTheDocument();
  });

  it('call update value method when value is changed', () => {
    const mockUpdateValue = jest.fn();
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      updateValue: mockUpdateValue,
    } as unknown as SendContext.SendContextType);

    const { getByRole } = render();

    fireEvent.change(getByRole('textbox'), { target: { value: 1 } });
    expect(mockUpdateValue).toHaveBeenCalledWith('1');
  });

  it('does not call update value method if number of decimals are equal to that in asset', () => {
    const mockUpdateValue = jest.fn();
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '10.023',
      rawBalanceNumeric: new Numeric('10.023', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      updateValue: mockUpdateValue,
      asset: EVM_ASSET,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { getByRole } = render();

    fireEvent.change(getByRole('textbox'), { target: { value: 10.0075 } });
    expect(mockUpdateValue).not.toHaveBeenCalled();
  });

  it('does not call update value method if in fiatmode fraction size is equal to 2', async () => {
    const mockUpdateValue = jest.fn();
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '10.023',
      rawBalanceNumeric: new Numeric('10.023', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      updateValue: mockUpdateValue,
      asset: EVM_ASSET,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { getByRole, getByTestId, getByText } = render();

    fireEvent.click(getByTestId('toggle-fiat-mode'));
    await waitFor(() => {
      expect(getByText('USD')).toBeInTheDocument();
    });
    fireEvent.change(getByRole('textbox'), { target: { value: 10.007 } });
    expect(mockUpdateValue).not.toHaveBeenCalled();
  });

  it('amount value is changed when fiatmode is toggled', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_ASSET,
      updateValue: jest.fn(),
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '10.023',
      rawBalanceNumeric: new Numeric('10.023', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });
    const { getByRole, getByTestId, getByText } = render();

    fireEvent.change(getByRole('textbox'), { target: { value: 100 } });
    expect(getByText('$ 20.00')).toBeInTheDocument();
    fireEvent.click(getByTestId('toggle-fiat-mode'));
    await waitFor(() => {
      expect(getByText('$ 20.00 available')).toBeInTheDocument();
    });
    expect(getByRole('textbox')).toHaveValue('20');
    expect(getByText('USD')).toBeInTheDocument();
    fireEvent.change(getByRole('textbox'), { target: { value: 100 } });
    await waitFor(() => {
      expect(getByText('0 NEU')).toBeInTheDocument();
    });
  });

  it('capture metrics when when fiatmode is toggled', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_ASSET,
      updateValue: jest.fn(),
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '10.023',
      rawBalanceNumeric: new Numeric('10.023', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });
    const mockSetAmountInputTypeFiat = jest.fn();
    const mockSetAmountInputTypeToken = jest.fn();
    jest
      .spyOn(AmountSelectionMetrics, 'useAmountSelectionMetrics')
      .mockReturnValue({
        setAmountInputTypeFiat: mockSetAmountInputTypeFiat,
        setAmountInputTypeToken: mockSetAmountInputTypeToken,
      } as unknown as ReturnType<
        typeof AmountSelectionMetrics.useAmountSelectionMetrics
      >);

    const { getByTestId } = render();

    fireEvent.click(getByTestId('toggle-fiat-mode'));
    await waitFor(() => {
      expect(mockSetAmountInputTypeFiat).toHaveBeenCalled();
    });
    fireEvent.click(getByTestId('toggle-fiat-mode'));
    await waitFor(() => {
      expect(mockSetAmountInputTypeToken).toHaveBeenCalled();
    });
  });

  it('if fiatmode is enbled call update value with converted values method when value is changed', async () => {
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '10.023',
      rawBalanceNumeric: new Numeric('10.023', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    const mockUpdateValue = jest.fn();
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_ASSET,
      updateValue: mockUpdateValue,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { getByRole, getByTestId, getByText } = render();

    fireEvent.click(getByTestId('toggle-fiat-mode'));
    await waitFor(() => {
      expect(getByText('USD')).toBeInTheDocument();
    });
    fireEvent.change(getByRole('textbox'), { target: { value: 1 } });
    await waitFor(() => {
      expect(mockUpdateValue).toHaveBeenCalledWith('20');
    });
  });

  it('display balance returned by useBalance hook', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: EVM_ASSET,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '10.023',
      rawBalanceNumeric: new Numeric('10.023', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    const { getByTestId, getByText } = render();

    expect(getByTestId('send-amount-balance')).toHaveTextContent(
      '10.023 NEU available',
    );
    expect(getByTestId('send-amount-fiat-value')).toBeInTheDocument();
  });

  it('update value with maxValue when max button is clicked', async () => {
    const mockUpdateValue = jest.fn();
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      updateValue: mockUpdateValue,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(MaxAmount, 'useMaxAmount').mockReturnValue({
      getMaxAmount: async () => '5',
      isMaxAmountSupported: true,
    });

    const { getByRole, getByText } = render();

    fireEvent.click(getByText(messages.max.message));
    await waitFor(() => expect(getByRole('textbox')).toHaveValue('5'));
    expect(mockUpdateValue).toHaveBeenCalledWith('5', true);
  });

  it('capture metrics when max button is clicked', async () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      updateValue: jest.fn(),
    } as unknown as SendContext.SendContextType);
    jest.spyOn(MaxAmount, 'useMaxAmount').mockReturnValue({
      getMaxAmount: async () => '5',
      isMaxAmountSupported: true,
    });
    const mockSetAmountInputMethodPressedMax = jest.fn();
    jest
      .spyOn(AmountSelectionMetrics, 'useAmountSelectionMetrics')
      .mockReturnValue({
        setAmountInputMethodPressedMax: mockSetAmountInputMethodPressedMax,
      } as unknown as ReturnType<
        typeof AmountSelectionMetrics.useAmountSelectionMetrics
      >);

    const { getByText } = render();
    fireEvent.click(getByText(messages.max.message));
    await waitFor(() =>
      expect(mockSetAmountInputMethodPressedMax).toHaveBeenCalled(),
    );
  });

  it('return null for ERC721 asset', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: MOCK_NFT721,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '1',
      rawBalanceNumeric: new Numeric('1', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { container } = render();
    expect(container).toBeEmptyDOMElement();
  });

  it('fait mode button is not rendered for asset of type ERC1155', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: MOCK_NFT1155,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '1',
      rawBalanceNumeric: new Numeric('1', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: false,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { queryByText } = render();
    expect(queryByText('Fiat Mode')).not.toBeInTheDocument();
  });

  it('fait mode button is not rendered if conversion rate is not available for asset', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: MOCK_NFT1155,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '1',
      rawBalanceNumeric: new Numeric('1', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: false,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { queryByText } = render();
    expect(queryByText('Fiat Mode')).not.toBeInTheDocument();
  });

  it('max button is not rendered for Solana assets', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: { ...SOLANA_ASSET, isNative: true },
      chainId: SOLANA_ASSET.chainId,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '1',
      rawBalanceNumeric: new Numeric('1', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { queryByText } = render();
    expect(queryByText(messages.max.message)).not.toBeInTheDocument();
  });

  it('max button is not rendered for Bitcoin assets', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: BITCOIN_ASSET,
      chainId: BITCOIN_ASSET.chainId,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '1',
      rawBalanceNumeric: new Numeric('1', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { queryByText } = render();
    expect(queryByText(messages.max.message)).not.toBeInTheDocument();
  });

  it('max button is rendered for Tron assets', () => {
    jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
      asset: TRON_ASSET,
      chainId: TRON_ASSET.chainId,
    } as unknown as SendContext.SendContextType);
    jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
      balance: '1',
      rawBalanceNumeric: new Numeric('1', 10),
    } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { queryByText } = render();
    expect(queryByText(messages.max.message)).toBeInTheDocument();
  });

  describe('numeric input validation', () => {
    it('accept valid numeric inputs', () => {
      const mockUpdateValue = jest.fn();
      jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
        updateValue: mockUpdateValue,
        asset: {
          ...EVM_ASSET,
          decimals: 18,
        },
      } as unknown as SendContext.SendContextType);
      jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
        balance: '10.023',
        rawBalanceNumeric: new Numeric('10.023', 10),
      } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
      jest
        .spyOn(CurrencyConversions, 'useCurrencyConversions')
        .mockReturnValue({
          conversionSupportedForAsset: true,
          fiatCurrencySymbol: '$',
          fiatCurrencyName: 'usd',
          getFiatValue: jest.fn(() => '20'),
          getFiatDisplayValue: jest.fn(() => '$ 20.00'),
          getNativeValue: jest.fn((val) => val),
        });

      const { getByRole } = render();
      const input = getByRole('textbox');

      const validInputs = ['123', '1.5', '0', '0.1'];

      validInputs.forEach((value) => {
        mockUpdateValue.mockClear();
        fireEvent.change(input, { target: { value } });
        expect(mockUpdateValue).toHaveBeenCalledWith(value);
      });
    });

    it('reject non-numeric inputs', () => {
      const mockUpdateValue = jest.fn();
      jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
        updateValue: mockUpdateValue,
        asset: EVM_ASSET,
      } as unknown as SendContext.SendContextType);
      jest.spyOn(BalanceFunctions, 'useBalance').mockReturnValue({
        balance: '10.023',
        rawBalanceNumeric: new Numeric('10.023', 10),
      } as unknown as ReturnType<typeof BalanceFunctions.useBalance>);
      jest
        .spyOn(CurrencyConversions, 'useCurrencyConversions')
        .mockReturnValue({
          conversionSupportedForAsset: true,
          fiatCurrencySymbol: '$',
          fiatCurrencyName: 'usd',
          getFiatValue: jest.fn(() => '20'),
          getFiatDisplayValue: jest.fn(() => '$ 20.00'),
          getNativeValue: jest.fn((val) => val),
        });

      const { getByRole } = render();
      const input = getByRole('textbox');

      const invalidInputs = [
        'abc',
        '1a2',
        '1.2.3',
        'a1',
        '1-2',
        '1+2',
        '1e5',
        '1@2',
        '1#2',
        '1$2',
        '1%2',
        '1&2',
        '1*2',
      ];

      invalidInputs.forEach((value) => {
        mockUpdateValue.mockClear();
        fireEvent.change(input, { target: { value } });
        expect(mockUpdateValue).not.toHaveBeenCalled();
      });
    });
  });

  it('hides the fiat toggle when an amount error is shown', () => {
    jest.spyOn(CurrencyConversions, 'useCurrencyConversions').mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: '$',
      fiatCurrencyName: 'usd',
      getFiatValue: () => '20',
      getFiatDisplayValue: () => '$ 20.00',
      getNativeValue: () => '20',
    });

    const { getByText, queryByTestId } = render(
      undefined,
      messages.insufficientFundsSend.message,
    );

    expect(
      getByText(messages.insufficientFundsSend.message),
    ).toBeInTheDocument();
    expect(queryByTestId('toggle-fiat-mode')).not.toBeInTheDocument();
  });

  describe('balance label', () => {
    const STELLAR_ACCOUNT_ID = 'stellar-account-id';
    const STELLAR_NATIVE_ASSET_ID = 'stellar:pubnet/slip44:148';
    const STELLAR_NATIVE_ASSET = {
      assetId: STELLAR_NATIVE_ASSET_ID,
      chainId: 'stellar:pubnet',
      decimals: 7,
      isNative: true,
      // 13.8482214 XLM in stroops
      rawBalance: '0x8411226',
      symbol: 'XLM',
    };

    const getStellarState = (withSpendableMetadata = true) => ({
      ...mockState,
      metamask: {
        ...mockState.metamask,
        assetsBalance: {
          [STELLAR_ACCOUNT_ID]: {
            [STELLAR_NATIVE_ASSET_ID]: {
              amount: '13.8482214',
              ...(withSpendableMetadata
                ? {
                    metadata: {
                      minimumReserveBalance: '30000000',
                      spendableBalance: '108482214',
                    },
                  }
                : {}),
            },
          },
        },
        assetsInfo: {
          [STELLAR_NATIVE_ASSET_ID]: {
            decimals: 7,
            name: 'Stellar Lumens',
            symbol: 'XLM',
            type: 'native',
          },
        },
      },
    });

    const mockSendContext = (asset: Record<string, unknown>) =>
      jest.spyOn(SendContext, 'useSendContext').mockReturnValue({
        asset,
        fromAccount: { id: STELLAR_ACCOUNT_ID },
        updateValue: jest.fn(),
      } as unknown as SendContext.SendContextType);

    it('shows the spendable balance for native XLM', () => {
      mockSendContext(STELLAR_NATIVE_ASSET);

      const { getByTestId } = render(getStellarState());

      expect(getByTestId('send-amount-balance')).toHaveTextContent(
        `10.84822 XLM ${messages.spendable.message}`,
      );
    });

    it('shows the available balance for native XLM when spendable metadata is missing', () => {
      mockSendContext(STELLAR_NATIVE_ASSET);

      const { getByTestId } = render(getStellarState(false));

      expect(getByTestId('send-amount-balance')).toHaveTextContent(
        `13.84822 XLM ${messages.available.message}`,
      );
    });

    it('shows the available balance for other assets', () => {
      mockSendContext(EVM_NATIVE_ASSET);

      const { getByTestId } = render(getStellarState());

      expect(getByTestId('send-amount-balance')).toHaveTextContent(
        messages.available.message,
      );
      expect(getByTestId('send-amount-balance')).not.toHaveTextContent(
        messages.spendable.message,
      );
    });
  });
});
