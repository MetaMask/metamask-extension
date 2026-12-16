import React from 'react';
import thunk from 'redux-thunk';
import configureMockStore from 'redux-mock-store';
import { fireEvent, waitFor } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { Hex } from '@metamask/byte-utils';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import { useTokenFiatAmount } from '../../../../hooks/useTokenFiatAmount';
import { getCurrentCurrency } from '../../../../ducks/metamask/metamask';
import {
  getTokenList,
  getCurrencyRates,
  getUseCurrencyRateCheck,
  getUseSafeChainsListValidation,
  getEnabledNetworksByNamespace,
  getAllTokens,
  selectAnyEnabledNetworksAreAvailable,
  selectERC20TokensByChain,
} from '../../../../selectors';
import { getPreferences } from '../../../../../shared/lib/selectors/preferences';
import {
  getMultichainCurrentChainId,
  getMultichainIsEvm,
} from '../../../../selectors/multichain';
import { getProviderConfig } from '../../../../../shared/lib/selectors/networks';
import { selectAssetsHaveLoadedForSelectedAccountGroup } from '../../../../selectors/assets';

import { getIntlLocale } from '../../../../ducks/locale/locale';
import { TokenWithFiatAmount } from '../types';
import { TOKEN_LIST_CELL_MUSD_OPTIONS } from '../../musd/musd-events';
import { TokenCellProps } from './token-cell';
import TokenCell from '.';

jest.mock('react-redux', () => {
  const actual = jest.requireActual('react-redux');

  return {
    ...actual,
    useSelector: jest.fn(),
  };
});

jest.mock('../../../../hooks/useTokenFiatAmount', () => {
  return {
    useTokenFiatAmount: jest.fn(),
  };
});

const mockShouldShowTokenListItemCta = jest.fn().mockReturnValue(false);
jest.mock('../../../../hooks/musd', () => ({
  useMusdCtaVisibility: () => ({
    shouldShowTokenListItemCta: mockShouldShowTokenListItemCta,
  }),
  useMusdBalance: () => ({
    hasMusdBalance: true,
  }),
}));

const mockUseNavigate = jest.fn();
jest.mock('react-router-dom', () => {
  return {
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockUseNavigate,
  };
});

jest.mock('../../musd', () => ({
  MusdConvertLink: () => <div data-testid="musd-convert-link-mock" />,
}));

jest.mock('../../money/money-token-list-cta', () => ({
  MoneyTokenListCta: () => <div data-testid="money-token-list-cta-mock" />,
}));

describe('Token Cell', () => {
  const mockState = {
    metamask: {
      marketData: {
        '0x1': {
          '0xAnotherToken': { price: 0.015 },
        },
      },
      currentCurrency: 'usd',
      currencyRates: {
        ETH: {
          conversionRate: 7.0,
        },
      },
      networkConfigurationsByChainId: {
        '0x1': {
          chainId: '0x1',
          name: 'Ethereum',
          nativeCurrency: 'ETH',
          defaultRpcEndpointIndex: 0,
          ticker: 'ETH',
          rpcEndpoints: [
            {
              type: 'custom',
              url: 'https://mainnet.infura.io/v3/YOUR_INFURA_API_KEY',
              networkClientId: 'eth-mainnet',
            },
          ],
          blockExplorerUrls: [],
        },
      },
      selectedNetworkClientId: 'eth-mainnet',
      preferences: {},
    },
  };

  // two tokens with the same symbol but different addresses
  const MOCK_GET_TOKEN_LIST = {
    '0xAddress': {
      name: 'TEST-2',
      erc20: true,
      symbol: 'TEST',
      decimals: 18,
      address: '0xAddress',
      iconUrl: './images/test_1_image.svg',
      aggregators: [],
    },
    '0xAnotherToken': {
      name: 'TEST',
      erc20: true,
      symbol: 'TEST',
      decimals: 18,
      address: '0xANoTherToKen',
      iconUrl: './images/test_image.svg',
      aggregators: [],
    },
  };

  const mockStore = configureMockStore([thunk])(mockState);
  const propToken: Partial<TokenWithFiatAmount> & { currentCurrency: string } =
    {
      address: '0xAnotherToken' as Hex,
      symbol: 'TEST',
      string: '5.000',
      currentCurrency: 'usd',
      balance: '5',
      image: '',
      chainId: '0x1' as Hex,
      tokenFiatAmount: 5,
      aggregators: [],
      decimals: 18,
      isNative: false,
    };

  const props = {
    token: {
      ...propToken,
    },
    onClick: jest.fn(),
  };
  const propAnotherToken: Partial<TokenWithFiatAmount> & {
    currentCurrency: string;
  } = {
    address: '0xAnotherToken' as Hex,
    symbol: 'TEST',
    string: '5000000',
    currentCurrency: 'usd',
    image: '',
    chainId: '0x1' as Hex,
    tokenFiatAmount: 5000000,
    balance: '5000000',
    aggregators: [],
    decimals: 18,
    isNative: false,
  };
  const propsLargeAmount = {
    token: {
      ...propAnotherToken,
    },
    onClick: jest.fn(),
  };
  const mockProviderConfig = jest.fn().mockReturnValue({
    chainId: '0x1',
    ticker: 'ETH',
    rpcPrefs: { blockExplorerUrl: 'https://etherscan.io' },
  });
  let mockAnyEnabledNetworksAreAvailable = true;
  let mockAssetsHaveLoaded = true;
  const useSelectorMock = useSelector;
  (useSelectorMock as jest.Mock).mockImplementation((selector) => {
    if (selector === getPreferences) {
      return { privacyMode: false };
    }
    if (selector === getTokenList) {
      return MOCK_GET_TOKEN_LIST;
    }
    if (selector === getMultichainCurrentChainId) {
      return '0x89';
    }
    if (selector === getMultichainIsEvm) {
      return true;
    }
    if (selector === getIntlLocale) {
      return 'en-US';
    }
    if (selector === getCurrentCurrency) {
      return 'usd';
    }
    if (selector === getCurrencyRates) {
      return { POL: '' };
    }
    if (selector === getProviderConfig) {
      return mockProviderConfig();
    }
    if (selector === getUseCurrencyRateCheck) {
      return true;
    }
    if (selector === getUseSafeChainsListValidation) {
      return true;
    }
    if (selector === selectAnyEnabledNetworksAreAvailable) {
      return mockAnyEnabledNetworksAreAvailable;
    }
    if (selector === selectAssetsHaveLoadedForSelectedAccountGroup) {
      return mockAssetsHaveLoaded;
    }
    if (selector === getEnabledNetworksByNamespace) {
      return {
        '0x1': true,
      };
    }
    if (selector === getAllTokens) {
      return {};
    }
    if (selector === selectERC20TokensByChain) {
      // Keyed by chainId → { data: { [lowercaseAddress]: tokenEntry } }
      // so useTokenDisplayInfo can resolve the tokenImage from it.
      return {
        '0x1': {
          data: {
            '0xanothertoken': {
              iconUrl: './images/test_image.svg',
              symbol: 'TEST',
              name: 'TEST',
              decimals: 18,
              address: '0xAnotherToken',
            },
          },
        },
      };
    }
    return undefined;
  });
  (useTokenFiatAmount as jest.Mock).mockReturnValue('5.00');

  beforeEach(() => {
    mockAnyEnabledNetworksAreAvailable = true;
    mockAssetsHaveLoaded = true;
  });

  it('calls onClick when clicked', () => {
    const { queryByTestId } = renderWithProvider(
      <TokenCell {...(props as TokenCellProps)} />,
      mockStore,
    );

    const targetElem = queryByTestId('multichain-token-list-button');

    targetElem && fireEvent.click(targetElem);

    expect(props.onClick).toHaveBeenCalled();
  });

  it('should render the correct token and filter by symbol and address', () => {
    const { getByTestId, getByAltText } = renderWithProvider(
      <TokenCell {...(props as TokenCellProps)} />,
      mockStore,
    );

    const image = getByAltText('TEST logo');

    expect(getByTestId('multichain-token-list-item-value')).toBeInTheDocument();
    expect(image).toBeInTheDocument();
    expect(image).toHaveAttribute('src', './images/test_image.svg');
  });

  it('should render amount with the correct format', () => {
    const { getByTestId } = renderWithProvider(
      <TokenCell {...(propsLargeAmount as TokenCellProps)} />,
      mockStore,
    );

    const amountElement = getByTestId('multichain-token-list-item-value');

    expect(amountElement).toBeInTheDocument();
    expect(amountElement.textContent).toBe('5.00M TEST');
  });

  // TokenCell formats Number(token.balance). TokenList copies
  // assetsBalance.amount, which is already the human decimal
  // ('11.811649'), so a raw-units string like '11811649' cannot
  // reach this path.
  it('formats a 6-decimal human balance without grouping or compact millions', () => {
    const propsFrxUsd = {
      token: {
        ...propToken,
        address: '0xcacd6fd266af91b8aed52accc382b4e165586e29' as Hex,
        symbol: 'frxUSD',
        string: '11.811649',
        balance: '11.811649',
        tokenFiatAmount: 11.811649,
        decimals: 6,
      },
      onClick: jest.fn(),
    };

    const { getByTestId } = renderWithProvider(
      <TokenCell {...(propsFrxUsd as TokenCellProps)} />,
      mockStore,
    );

    const amountElement = getByTestId('multichain-token-list-item-value');

    expect(amountElement).toBeInTheDocument();
    expect(amountElement.textContent).toBe('11.812 frxUSD');
    expect(amountElement.textContent).not.toContain('11.81M');
    expect(amountElement.textContent).not.toContain('11,811,649');
  });

  it('shows skeletons for unresolved fiat values while assets are loading', () => {
    mockAssetsHaveLoaded = false;

    const tokenWithoutFiatAmount = {
      ...propToken,
      tokenFiatAmount: undefined,
    };

    const { getByTestId } = renderWithProvider(
      <TokenCell
        {...({
          ...props,
          token: tokenWithoutFiatAmount,
        } as TokenCellProps)}
      />,
      mockStore,
    );

    expect(
      getByTestId('multichain-token-list-item-percentage-skeleton'),
    ).toBeInTheDocument();
    expect(
      getByTestId('multichain-token-list-item-secondary-value-skeleton'),
    ).toBeInTheDocument();
  });

  describe('musd.convert', () => {
    it('does not show the mUSD convert CTA when musd.convert is not passed', () => {
      mockShouldShowTokenListItemCta.mockReturnValue(true);

      const { queryByTestId } = renderWithProvider(
        <TokenCell {...(props as TokenCellProps)} />,
        mockStore,
      );

      expect(queryByTestId('musd-convert-link-mock')).not.toBeInTheDocument();
    });

    it('shows the mUSD convert CTA when musd.convert is set and token is eligible', () => {
      mockShouldShowTokenListItemCta.mockReturnValue(true);

      const { queryByTestId } = renderWithProvider(
        <TokenCell
          {...(props as TokenCellProps)}
          musd={TOKEN_LIST_CELL_MUSD_OPTIONS}
        />,
        mockStore,
      );

      expect(queryByTestId('musd-convert-link-mock')).toBeInTheDocument();
    });

    it('does not show the mUSD convert CTA when musd.convert is set but token is not eligible', () => {
      mockShouldShowTokenListItemCta.mockReturnValue(false);

      const { queryByTestId } = renderWithProvider(
        <TokenCell
          {...(props as TokenCellProps)}
          musd={TOKEN_LIST_CELL_MUSD_OPTIONS}
        />,
        mockStore,
      );

      expect(queryByTestId('musd-convert-link-mock')).not.toBeInTheDocument();
    });
  });

  describe('moneyCta', () => {
    const createMoneyCta = (shouldShow: boolean) => ({
      label: 'Get 6% APY',
      isDisabled: false,
      isLoading: false,
      shouldShow: jest.fn().mockReturnValue(shouldShow),
      onClick: jest.fn(),
    });

    it('shows the Money CTA instead of the percent change when the token is eligible', () => {
      const moneyCta = createMoneyCta(true);

      const { queryByTestId } = renderWithProvider(
        <TokenCell {...(props as TokenCellProps)} moneyCta={moneyCta} />,
        mockStore,
      );

      expect(moneyCta.shouldShow).toHaveBeenCalledWith(props.token);
      expect(queryByTestId('money-token-list-cta-mock')).toBeInTheDocument();
      expect(
        queryByTestId(/^token-increase-decrease-percentage/u),
      ).not.toBeInTheDocument();
    });

    it('does not show the Money CTA when the token is not eligible', () => {
      const { queryByTestId } = renderWithProvider(
        <TokenCell
          {...(props as TokenCellProps)}
          moneyCta={createMoneyCta(false)}
        />,
        mockStore,
      );

      expect(
        queryByTestId('money-token-list-cta-mock'),
      ).not.toBeInTheDocument();
    });

    it('shows the Money CTA over the mUSD convert CTA when both are eligible', () => {
      mockShouldShowTokenListItemCta.mockReturnValue(true);

      const { queryByTestId } = renderWithProvider(
        <TokenCell
          {...(props as TokenCellProps)}
          musd={TOKEN_LIST_CELL_MUSD_OPTIONS}
          moneyCta={createMoneyCta(true)}
        />,
        mockStore,
      );

      expect(queryByTestId('money-token-list-cta-mock')).toBeInTheDocument();
      expect(queryByTestId('musd-convert-link-mock')).not.toBeInTheDocument();
    });
  });

  describe('priceChangeOverride', () => {
    it('replaces the percent change', () => {
      const { queryByTestId } = renderWithProvider(
        <TokenCell
          {...(props as TokenCellProps)}
          priceChangeOverride={<div data-testid="price-change-override" />}
        />,
        mockStore,
      );

      expect(queryByTestId('price-change-override')).toBeInTheDocument();
      expect(
        queryByTestId(/^token-increase-decrease-percentage/u),
      ).not.toBeInTheDocument();
    });

    it('yields to an eligible Money CTA', () => {
      const { queryByTestId } = renderWithProvider(
        <TokenCell
          {...(props as TokenCellProps)}
          moneyCta={{
            label: 'Get 6% APY',
            isDisabled: false,
            isLoading: false,
            shouldShow: jest.fn().mockReturnValue(true),
            onClick: jest.fn(),
          }}
          priceChangeOverride={<div data-testid="price-change-override" />}
        />,
        mockStore,
      );

      expect(queryByTestId('money-token-list-cta-mock')).toBeInTheDocument();
      expect(queryByTestId('price-change-override')).not.toBeInTheDocument();
    });
  });

  it('should show a scam warning if the native ticker does not match the expected ticker', async () => {
    const token = { ...propToken };
    token.chainId = '0x1';
    token.isNative = true;
    token.symbol = 'BTC'; // incorrect ticker
    mockProviderConfig.mockReturnValue({
      chainId: '0x1',
      ticker: 'BTC', // incorrect ticker
      rpcPrefs: { blockExplorerUrl: 'https://etherscan.io' },
      type: 'mainnet',
      rpcUrl: '',
    });

    const { getByTestId } = renderWithProvider(
      <TokenCell {...({ token } as TokenCellProps)} />,
      mockStore,
    );

    await waitFor(() => {
      expect(getByTestId('scam-warning')).toBeInTheDocument();
    });
  });
});
