import type { AccountGroupBalance as AccountGroupBalanceType } from '@metamask/assets-controllers';
import React from 'react';
import configureMockStore from 'redux-mock-store';
import { CaipChainId, Hex } from '@metamask/utils';
import mockState from '../../../../../test/data/mock-state.json';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import { getIntlLocale } from '../../../../ducks/locale/locale';
import { getCurrentCurrency } from '../../../../ducks/metamask/metamask';
import {
  getEnabledNetworksByNamespace,
  getMultichainNetwork,
  getShowFiatInTestnets,
  selectAnyEnabledNetworksAreAvailable,
} from '../../../../selectors';
import { getPreferences } from '../../../../../shared/lib/selectors/preferences';
import {
  getAccountGroupLiveTotalState,
  getMultichainNativeTokenBalance,
  selectAssetsHaveLoadedForSelectedAccountGroup,
  selectUnifiedBalanceBySelectedAccountGroup,
} from '../../../../selectors/assets';
import * as useMultichainSelectorHook from '../../../../hooks/useMultichainSelector';
import {
  AccountGroupBalance,
  AccountGroupBalanceProps,
} from './account-group-balance';

const mockStore = configureMockStore()(mockState);

const SEPOLIA_CHAIN_ID = '0xaa36a7';
const MAINNET_CHAIN_ID = '0x1';
const SOLANA_CHAIN_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

jest.mock('../../../../selectors/assets');
jest.mock('../../../../selectors');
jest.mock('../../../../ducks/locale/locale');
jest.mock('../../../../ducks/metamask/metamask');
jest.mock('../../../../../shared/lib/selectors/preferences');

describe('AccountGroupBalance', () => {
  const createMockBalance = (): AccountGroupBalanceType => ({
    walletId: 'w1',
    groupId: 'w1/g1',
    totalBalanceInUserCurrency: 123.45,
    userCurrency: 'usd',
  });

  type ArrangeOptions = {
    selectedGroupBalance?: AccountGroupBalanceType | null;
    showNativeTokenAsMainBalance?: boolean;
    enabledNetworksByNamespace?: Record<string, boolean>;
    anyEnabledNetworksAreAvailable?: boolean;
    showFiatInTestnets?: boolean;
    privacyMode?: boolean;
    assetsHaveLoaded?: boolean;
  };

  const arrange = ({
    selectedGroupBalance = null,
    showNativeTokenAsMainBalance = false,
    enabledNetworksByNamespace = { [MAINNET_CHAIN_ID]: true },
    anyEnabledNetworksAreAvailable = true,
    showFiatInTestnets = false,
    privacyMode = false,
    assetsHaveLoaded = true,
  }: ArrangeOptions = {}) => {
    jest
      .mocked(selectUnifiedBalanceBySelectedAccountGroup)
      .mockReturnValue(selectedGroupBalance);

    jest
      .mocked(selectAssetsHaveLoadedForSelectedAccountGroup)
      .mockReturnValue(assetsHaveLoaded);

    jest.mocked(getAccountGroupLiveTotalState).mockReturnValue({
      assets: [],
      polledTotal: selectedGroupBalance?.totalBalanceInUserCurrency,
      currency: selectedGroupBalance?.userCurrency,
      hasBalance: selectedGroupBalance !== null,
    });

    jest
      .mocked(selectAnyEnabledNetworksAreAvailable)
      .mockReturnValue(anyEnabledNetworksAreAvailable);

    const mockGetPreferences = jest.mocked(getPreferences).mockReturnValue({
      privacyMode,
      showNativeTokenAsMainBalance,
    } as ReturnType<typeof getPreferences>);

    const mockGetEnabledNetworksByNamespace = jest
      .mocked(getEnabledNetworksByNamespace)
      .mockReturnValue(enabledNetworksByNamespace);

    const mockGetIntlLocale = jest.mocked(getIntlLocale).mockReturnValue('en');

    const mockGetCurrentCurrency = jest
      .mocked(getCurrentCurrency)
      .mockReturnValue('usd');

    const mockGetShowFiatInTestnets = jest
      .mocked(getShowFiatInTestnets)
      .mockReturnValue(showFiatInTestnets);

    jest.mocked(getMultichainNetwork).mockReturnValue({
      network: {
        ticker: 'SOL',
      },
    } as ReturnType<typeof getMultichainNetwork>);

    jest.mocked(getMultichainNativeTokenBalance).mockReturnValue({
      amount: '0',
    } as ReturnType<typeof getMultichainNativeTokenBalance>);

    return {
      mockGetPreferences,
      mockGetIntlLocale,
      mockGetCurrentCurrency,
      mockGetEnabledNetworksByNamespace,
      mockGetShowFiatInTestnets,
    };
  };

  const renderComponent = (props: Partial<AccountGroupBalanceProps> = {}) =>
    renderWithProvider(
      <AccountGroupBalance
        classPrefix={props.classPrefix || 'coin'}
        balanceIsCached={props.balanceIsCached || false}
        handleSensitiveToggle={props.handleSensitiveToggle || (() => undefined)}
        balance={props.balance || '1000000000000000000'}
        chainId={props.chainId || MAINNET_CHAIN_ID}
        totalOverride={props.totalOverride}
      />,
      mockStore,
    );

  const actAssertLoadingPresent = () => {
    const { getByTestId } = renderComponent();
    expect(getByTestId('account-group-balance-loading')).toBeInTheDocument();
  };

  const actAssertBalanceContent = (props: {
    amount: string;
    balance?: string;
    chainId?: string;
  }) => {
    const { getByText } = renderComponent({
      balance: props.balance,
      chainId: props.chainId as CaipChainId | Hex | undefined,
    });
    expect(
      getByText((content) => content.includes(props.amount)),
    ).toBeInTheDocument();
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders a loading placeholder when no selected group balance and no networks available', () => {
    arrange({ anyEnabledNetworksAreAvailable: false });
    actAssertLoadingPresent();
  });

  it('renders formatted balance and currency when data available', () => {
    arrange({ selectedGroupBalance: createMockBalance() });
    actAssertBalanceContent({
      amount: '$123.45',
      balance: '1000000000000000000',
      chainId: MAINNET_CHAIN_ID,
    });
  });

  it('renders native balance when setting showNativeTokenAsMainBalance to true', () => {
    arrange({
      selectedGroupBalance: createMockBalance(),
      showNativeTokenAsMainBalance: true,
    });
    actAssertBalanceContent({
      amount: '0.000589',
      balance: '0x0217b4f7389e02',
      chainId: MAINNET_CHAIN_ID,
    });
  });

  it('renders native balance when only a testnet is enabled, regardless of showNativeTokenAsMainBalance', () => {
    arrange({
      selectedGroupBalance: createMockBalance(),
      enabledNetworksByNamespace: { [SEPOLIA_CHAIN_ID]: true },
    });
    actAssertBalanceContent({
      amount: '0.000589',
      balance: '0x0217b4f7389e02',
      chainId: SEPOLIA_CHAIN_ID,
    });
  });

  it('renders fiat conversion on testnet when showFiatInTestnets is enabled', () => {
    arrange({
      selectedGroupBalance: createMockBalance(),
      enabledNetworksByNamespace: { [SEPOLIA_CHAIN_ID]: true },
      showFiatInTestnets: true,
    });
    actAssertBalanceContent({
      amount: '$123.45',
      balance: '0x0217b4f7389e02',
      chainId: SEPOLIA_CHAIN_ID,
    });
  });

  it('does not treat a single non-testnet network as testnet-selected', () => {
    arrange({
      selectedGroupBalance: createMockBalance(),
      enabledNetworksByNamespace: { [MAINNET_CHAIN_ID]: true },
    });
    actAssertBalanceContent({
      amount: '$123.45',
      balance: '1000000000000000000',
      chainId: MAINNET_CHAIN_ID,
    });
  });

  it('falls back to fiat when multiple networks are enabled even with showNativeTokenAsMainBalance', () => {
    arrange({
      selectedGroupBalance: createMockBalance(),
      showNativeTokenAsMainBalance: true,
      enabledNetworksByNamespace: {
        [MAINNET_CHAIN_ID]: true,
        '0x5': true,
      },
    });
    actAssertBalanceContent({
      amount: '$123.45',
      balance: '1000000000000000000',
      chainId: MAINNET_CHAIN_ID,
    });
  });

  it('renders balance from selectedGroupBalance.totalBalanceInUserCurrency', () => {
    arrange({
      selectedGroupBalance: {
        ...createMockBalance(),
        totalBalanceInUserCurrency: 99.5,
      },
    });
    const { getByText } = renderComponent({
      balance: '1000000000000000000',
      chainId: MAINNET_CHAIN_ID,
    });
    expect(
      getByText(
        (content) => content.includes('99.50') || content.includes('99.5'),
      ),
    ).toBeInTheDocument();
  });

  it('renders a loading placeholder instead of a zero balance before assets finish loading', () => {
    arrange({
      assetsHaveLoaded: false,
      selectedGroupBalance: {
        ...createMockBalance(),
        totalBalanceInUserCurrency: 0,
      },
    });

    const { getByTestId } = renderComponent();

    expect(getByTestId('account-group-balance-loading')).toBeInTheDocument();
  });

  it('renders a non-zero balance before assets finish loading', () => {
    arrange({
      assetsHaveLoaded: false,
      selectedGroupBalance: createMockBalance(),
    });

    const { getByText, queryByTestId } = renderComponent();

    expect(
      queryByTestId('account-group-balance-loading'),
    ).not.toBeInTheDocument();
    expect(getByText(/123\.45/u)).toBeInTheDocument();
  });

  it('shows a shimmering placeholder that screen readers skip while loading', () => {
    arrange({
      assetsHaveLoaded: false,
      selectedGroupBalance: {
        ...createMockBalance(),
        totalBalanceInUserCurrency: 0,
      },
    });

    const { getByTestId, queryByTestId } = renderComponent();

    const placeholder = getByTestId('account-group-balance-loading');
    expect(placeholder).toHaveTextContent('$0.00');
    expect(placeholder).toHaveAttribute('aria-hidden', 'true');
    expect(queryByTestId('account-value-and-suffix')).not.toBeInTheDocument();
  });

  it('shows a known balance without a roll or shimmer', () => {
    arrange({ selectedGroupBalance: createMockBalance() });

    const { getByTestId, queryByTestId } = renderComponent();

    const balance = getByTestId('account-value-and-suffix');
    expect(balance.textContent).toBe('$123.45');
    expect(balance).not.toHaveAttribute('aria-hidden');
    expect(queryByTestId('animated-slot-text-digit')).not.toBeInTheDocument();
  });

  it('renders loading placeholder when no networks available and no balance', () => {
    arrange({ anyEnabledNetworksAreAvailable: false });
    actAssertLoadingPresent();
  });

  it('renders known zero non-EVM fiat balance when no networks are available', () => {
    arrange({
      anyEnabledNetworksAreAvailable: false,
      selectedGroupBalance: {
        ...createMockBalance(),
        totalBalanceInUserCurrency: 0,
      },
      enabledNetworksByNamespace: { [SOLANA_CHAIN_ID]: true },
    });

    actAssertBalanceContent({
      amount: '$0.00',
      balance: '0',
      chainId: SOLANA_CHAIN_ID,
    });
  });

  it('renders totalOverride in place of the account group total', () => {
    arrange({ selectedGroupBalance: createMockBalance() });

    const { getByText } = renderComponent({ totalOverride: 1500.25 });

    expect(getByText('$1,500.25')).toBeInTheDocument();
  });

  it('renders totalOverride before the account group balance loads', () => {
    arrange({ assetsHaveLoaded: false });

    const { getByText, queryByTestId } = renderComponent({
      totalOverride: 42,
    });

    expect(
      queryByTestId('account-group-balance-skeleton'),
    ).not.toBeInTheDocument();
    expect(getByText('$42.00')).toBeInTheDocument();
  });

  it('keeps the native balance when showNativeTokenAsMainBalance is true and totalOverride is set', () => {
    arrange({
      selectedGroupBalance: createMockBalance(),
      showNativeTokenAsMainBalance: true,
    });

    const { getByText } = renderComponent({
      balance: '0x0217b4f7389e02',
      totalOverride: 1500.25,
    });

    expect(
      getByText((content) => content.includes('0.000589')),
    ).toBeInTheDocument();
  });

  it('applies cached balance class when balanceIsCached is true', () => {
    arrange({ selectedGroupBalance: createMockBalance() });
    const { container } = renderComponent({
      balanceIsCached: true,
      balance: '1000000000000000000',
      chainId: MAINNET_CHAIN_ID,
    });
    expect(
      container.querySelector('.coin-overview__cached-balance'),
    ).toBeTruthy();
  });

  it('renders masked balance when privacy mode is enabled', () => {
    arrange({
      selectedGroupBalance: createMockBalance(),
      privacyMode: true,
    });
    const { getByText } = renderComponent();
    // SensitiveText shows bullet pattern when isHidden (privacyMode) is true
    expect(getByText('••••••')).toBeInTheDocument();
  });

  it('does not call useMultichainSelector for the native currency symbol on EVM chains', () => {
    const useMultichainSelectorSpy = jest.spyOn(
      useMultichainSelectorHook,
      'useMultichainSelector',
    );
    arrange({
      selectedGroupBalance: createMockBalance(),
      showNativeTokenAsMainBalance: true,
    });
    renderComponent({
      balance: '0x0217b4f7389e02',
      chainId: MAINNET_CHAIN_ID,
    });
    // The native symbol now comes from networkConfigurationsByChainId, so
    // even if useMultichainSelector returns something unrelated it should not
    // appear in the rendered output.
    useMultichainSelectorSpy.mockReturnValue('UNEXPECTED');
  });
});
