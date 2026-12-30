import React from 'react';
import {
  type TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { act, fireEvent, screen } from '@testing-library/react';
import type { Hex } from '@metamask/byte-utils';
import { MUSD_TOKEN } from '@metamask/money-account-utils';
import { renderWithLocalization } from '../../../test/lib/render-helpers-navigate';
import { enLocale as messages } from '../../../test/lib/i18n-helpers';
import {
  DEFAULT_ROUTE,
  MONEY_ACTIVITY_ROUTE,
  MONEY_HOME_ROUTE,
  PREVIOUS_ROUTE,
} from '../../helpers/constants/routes';
import { getPrivacyMode } from '../../selectors/selectors';
import { selectMoneyActivityDetailsEnabled } from '../../selectors/money/money-account-feature-flags';
import { getInternalAccountByAddress } from '../../selectors/accounts';
import { selectTransactionById } from '../../selectors/transactionController';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';
import { useMoneyTransactionFee } from '../../hooks/money/use-money-transaction-fee';
import MOCK_MONEY_TRANSACTIONS, {
  MOCK_ACCOUNTS_API_ACTIVITY,
} from './constants/mock-activity-data';
import { accountsApiItem, onchainItem } from './types/money-activity';
import { MoneyTransactionDetailsPage } from './money-transaction-details-page';
import { formatMoneyActivityDetailsDate } from './utils/money-transaction-details-display';

const mockUseMoneyAccountAvailability = jest.fn();
const mockUseMoneyActivityItems = jest.fn();
const mockNavigate = jest.fn();
const mockUseLocation = jest.fn();
const mockCopyToClipboard = jest.fn();
const mockUseParams = jest.fn();
const mockGetPrivacyMode = jest.mocked(getPrivacyMode);
const mockSelectMoneyActivityDetailsEnabled = jest.mocked(
  selectMoneyActivityDetailsEnabled,
);
const mockGetInternalAccountByAddress = jest.mocked(
  getInternalAccountByAddress,
);
const mockSelectTransactionById = jest.mocked(selectTransactionById);
const mockUseCopyToClipboard = jest.mocked(useCopyToClipboard);
const mockUseMoneyTransactionFee = jest.mocked(useMoneyTransactionFee);

jest.mock('react-redux', () => ({
  useSelector: (selector: () => unknown) => selector(),
}));

jest.mock('../../selectors/selectors', () => ({
  ...jest.requireActual('../../selectors/selectors'),
  getPrivacyMode: jest.fn(),
}));

jest.mock('../../selectors/money/money-account-feature-flags', () => ({
  ...jest.requireActual('../../selectors/money/money-account-feature-flags'),
  selectMoneyActivityDetailsEnabled: jest.fn(),
}));

jest.mock('../../selectors/accounts', () => ({
  ...jest.requireActual('../../selectors/accounts'),
  getInternalAccountByAddress: jest.fn(),
}));

jest.mock('../../selectors/transactionController', () => ({
  ...jest.requireActual('../../selectors/transactionController'),
  selectTransactionById: jest.fn(),
}));

jest.mock('../../hooks/useCopyToClipboard', () => ({
  useCopyToClipboard: jest.fn(),
}));

jest.mock('../../hooks/useFormatters', () => ({
  useFormatters: () => ({
    formatCurrencyWithMinThreshold: (value: number) => {
      if (value !== 0 && Math.abs(value) < 0.01) {
        return '<$0.01';
      }
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
      }).format(value);
    },
  }),
}));

jest.mock('../../hooks/money/use-money-transaction-fee', () => ({
  useMoneyTransactionFee: jest.fn(),
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  Navigate: ({ to }: { to: string }) => (
    <div data-testid="navigate" data-to={to} />
  ),
  useNavigate: () => mockNavigate,
  useLocation: () => mockUseLocation(),
  useParams: () => mockUseParams(),
}));

jest.mock('../../hooks/money/use-money-account-availability', () => ({
  useMoneyAccountAvailability: () => mockUseMoneyAccountAvailability(),
}));

jest.mock('../../hooks/money/use-money-activity-items', () => ({
  useMoneyActivityItems: () => mockUseMoneyActivityItems(),
}));

jest.mock('../../components/app/token-icon', () => ({
  TokenIcon: ({
    chainId,
    tokenAddress,
    symbol,
    size,
  }: {
    chainId: string;
    tokenAddress: string;
    symbol?: string;
    size?: string;
  }) => (
    <div
      data-testid="money-transaction-details-token-icon"
      data-chain-id={chainId}
      data-token-address={tokenAddress}
      data-symbol={symbol}
      data-size={size}
    />
  ),
}));

const mockItems = MOCK_MONEY_TRANSACTIONS.map(onchainItem);
const deposited = mockItems.find((item) => item.id === 'money-tx-deposited');
const failedDeposit = mockItems.find(
  (item) => item.id === 'money-tx-deposit-failed',
);

if (!deposited || !failedDeposit) {
  throw new Error('missing deposited or failed mock');
}

const VALID_TX_HASH =
  '0xabc123def456abc123def456abc123def456abc123def456abc123def456abcd';
const EXPLORER_TX_URL = `https://monadscan.com/tx/${VALID_TX_HASH}`;

describe('MoneyTransactionDetailsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLocation.mockReturnValue({ key: 'ci9s3nlq' });
    mockGetPrivacyMode.mockReturnValue(false);
    mockSelectMoneyActivityDetailsEnabled.mockReturnValue(true);
    mockGetInternalAccountByAddress.mockReturnValue({
      address: deposited.tx.txParams.from,
      metadata: { name: 'Defi account' },
    } as ReturnType<typeof getInternalAccountByAddress>);
    mockSelectTransactionById.mockReturnValue(undefined);
    mockUseCopyToClipboard.mockReturnValue([
      false,
      mockCopyToClipboard,
      jest.fn(),
    ]);
    mockUseMoneyTransactionFee.mockReturnValue({
      feeUsd: 0.16,
      totalUsd: 1000.16,
      isNetworkFeePaidByMetaMask: false,
    });
    mockUseParams.mockReturnValue({ transactionId: deposited.id });
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: {
        isAvailable: true,
        address: '0x0000000000000000000000000000000000000001',
      },
      isLoading: false,
    });
    mockUseMoneyActivityItems.mockReturnValue({
      items: mockItems,
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });
  });

  it('redirects home when Money Account is unavailable', () => {
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: false },
      isLoading: false,
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(screen.getByTestId('navigate')).toHaveAttribute(
      'data-to',
      DEFAULT_ROUTE,
    );
  });

  it('shows a loading state while availability is resolving', () => {
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: false },
      isLoading: true,
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-loading'),
    ).toBeInTheDocument();
  });

  it('redirects to the activity page when details are disabled', () => {
    mockSelectMoneyActivityDetailsEnabled.mockReturnValue(false);

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(screen.getByTestId('navigate')).toHaveAttribute(
      'data-to',
      MONEY_ACTIVITY_ROUTE,
    );
  });

  it('redirects to the activity page when the transaction is not found', () => {
    mockUseParams.mockReturnValue({ transactionId: 'missing-id' });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(screen.getByTestId('navigate')).toHaveAttribute(
      'data-to',
      MONEY_ACTIVITY_ROUTE,
    );
  });

  it('renders the confirmed deposit details', () => {
    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-page'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-transaction-details-title'),
    ).toHaveTextContent(messages.moneyActivityDeposited.message);
    expect(
      screen.getByTestId('money-transaction-details-hero-amount'),
    ).toHaveTextContent('+$1,000.00');
    expect(
      screen.getByTestId('money-transaction-details-status-value'),
    ).toHaveTextContent(messages.confirmed.message);
    expect(
      screen.getByTestId('money-transaction-details-date'),
    ).toHaveTextContent(formatMoneyActivityDetailsDate(deposited.time));
    expect(
      screen.getByTestId('money-transaction-details-paid-with'),
    ).toHaveTextContent('Transak');
    expect(
      screen.getByTestId('money-transaction-details-account'),
    ).toHaveTextContent('Defi account (0x0000...0001)');
    expect(
      screen.getByTestId('money-transaction-details-fee'),
    ).toHaveTextContent('$0.16');
    expect(
      screen.getByTestId('money-transaction-details-total'),
    ).toHaveTextContent('$1,000.16');
    expect(mockGetInternalAccountByAddress).toHaveBeenCalledWith(
      undefined,
      deposited.tx.txParams.from,
    );
    expect(
      screen.queryByTestId('money-transaction-details-hash'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('money-transaction-details-explorer'),
    ).not.toBeInTheDocument();
  });

  it('shows unavailable fee and total values as dashes', () => {
    mockUseMoneyTransactionFee.mockReturnValue({
      feeUsd: undefined,
      totalUsd: undefined,
      isNetworkFeePaidByMetaMask: false,
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-fee'),
    ).toHaveTextContent('-');
    expect(
      screen.getByTestId('money-transaction-details-total'),
    ).toHaveTextContent('-');
  });

  it('shows a minimum threshold for a sub-cent transaction fee', () => {
    mockUseMoneyTransactionFee.mockReturnValue({
      feeUsd: 0.001,
      totalUsd: 1000.001,
      isNetworkFeePaidByMetaMask: false,
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-fee'),
    ).toHaveTextContent('<$0.01');
  });

  it('shows the transaction fee tooltip when the label is hovered', async () => {
    renderWithLocalization(<MoneyTransactionDetailsPage />);

    await act(async () => {
      fireEvent.mouseEnter(
        screen.getByTestId('money-transaction-details-fee-info-trigger'),
      );
    });

    expect(
      screen.getByText(messages.moneyActivityTransactionFeeTooltip.message),
    ).toBeInTheDocument();
  });

  it('shows Paid by MetaMask when the network fee is fully sponsored', () => {
    mockUseMoneyTransactionFee.mockReturnValue({
      feeUsd: 0,
      totalUsd: 1000,
      isNetworkFeePaidByMetaMask: true,
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-fee-sponsored'),
    ).toHaveTextContent(messages.paidByMetaMask.message);
    expect(
      screen.getByTestId('money-transaction-details-fee'),
    ).not.toHaveTextContent('$0.00');
  });

  it('keeps the fee amount and shows a zero network fee in the tooltip when source gas is zero', async () => {
    mockUseMoneyTransactionFee.mockReturnValue({
      feeUsd: 0.14,
      totalUsd: 1000.14,
      isNetworkFeePaidByMetaMask: true,
    });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [
        onchainItem({
          ...deposited.tx,
          metamaskPay: {
            ...deposited.tx.metamaskPay,
            networkFeeFiat: '0',
            bridgeFeeFiat: '0.14',
          },
        }),
      ],
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-fee'),
    ).toHaveTextContent('$0.14');
    expect(
      screen.queryByTestId('money-transaction-details-fee-sponsored'),
    ).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.mouseEnter(
        screen.getByTestId('money-transaction-details-fee-info-trigger'),
      );
    });

    const tooltip = screen.getByTestId('money-transaction-details-fee-info');
    expect(tooltip).toHaveTextContent(`${messages.networkFee.message}: $0.00`);
    expect(tooltip).not.toHaveTextContent(messages.paidByMetaMask.message);
  });

  it('does not show a network fee tooltip line for user-paid cross-chain source gas', async () => {
    mockUseMoneyTransactionFee.mockReturnValue({
      feeUsd: 0.34,
      totalUsd: 1000.34,
      isNetworkFeePaidByMetaMask: true,
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-fee'),
    ).toHaveTextContent('$0.34');

    await act(async () => {
      fireEvent.mouseEnter(
        screen.getByTestId('money-transaction-details-fee-info-trigger'),
      );
    });

    expect(
      screen.getByTestId('money-transaction-details-fee-info'),
    ).not.toHaveTextContent(`${messages.networkFee.message}:`);
  });

  it('does not mention Paid by MetaMask when the fee is not sponsored', async () => {
    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.queryByTestId('money-transaction-details-fee-sponsored'),
    ).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.mouseEnter(
        screen.getByTestId('money-transaction-details-fee-info-trigger'),
      );
    });

    expect(
      screen.getByTestId('money-transaction-details-fee-info'),
    ).not.toHaveTextContent(messages.paidByMetaMask.message);
  });

  it('renders the origin address when it does not belong to an internal account', () => {
    mockGetInternalAccountByAddress.mockReturnValue(undefined);

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-account'),
    ).toHaveTextContent('0x0000...0001');
  });

  it('navigates back when the back button is clicked', () => {
    renderWithLocalization(<MoneyTransactionDetailsPage />);

    fireEvent.click(
      screen.getByTestId('money-transaction-details-back-button'),
    );
    expect(mockNavigate).toHaveBeenCalledWith(PREVIOUS_ROUTE);
  });

  it('navigates back to Money home when the page was opened directly by URL', () => {
    mockUseLocation.mockReturnValue({ key: 'default' });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    fireEvent.click(
      screen.getByTestId('money-transaction-details-back-button'),
    );
    expect(mockNavigate).toHaveBeenCalledWith(MONEY_HOME_ROUTE, {
      replace: true,
      state: { fromFreshTab: true },
    });
  });

  it('masks the hero amount in privacy mode', () => {
    mockGetPrivacyMode.mockReturnValue(true);

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-hero-amount'),
    ).toHaveTextContent('•'.repeat(9));
  });

  it('renders a pending title and status', () => {
    const pending = onchainItem({
      ...deposited.tx,
      id: 'money-tx-depositing',
      status: TransactionStatus.submitted,
      type: TransactionType.moneyAccountDeposit,
    } as TransactionMeta);
    mockUseParams.mockReturnValue({ transactionId: pending.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [pending],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-title'),
    ).toHaveTextContent(messages.moneyActivityDepositing.message);
    expect(
      screen.getByTestId('money-transaction-details-status-value'),
    ).toHaveTextContent(messages.pending.message);
  });

  it('renders a failed status and foldable error message', () => {
    const failed = onchainItem({
      ...failedDeposit.tx,
      error: {
        message:
          "MetaMask Pay: Relay submit: Relay execute: 500... body/executionOptions must have required property 'referrer'",
      },
    } as TransactionMeta);
    mockUseParams.mockReturnValue({ transactionId: failed.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [failed],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-title'),
    ).toHaveTextContent(messages.moneyActivityDepositFailed.message);
    expect(
      screen.getByTestId('money-transaction-details-status-value'),
    ).toHaveTextContent(messages.failed.message);
    expect(
      screen.getByTestId('money-transaction-details-error'),
    ).toHaveTextContent(
      "MetaMask Pay: Relay submit: Relay execute: 500... body/executionOptions must have required property 'referrer'",
    );
  });

  it('copies the transaction hash when the copy button is pressed', () => {
    const hashed = onchainItem({
      ...deposited.tx,
      hash: VALID_TX_HASH,
    } as TransactionMeta);
    mockUseParams.mockReturnValue({ transactionId: hashed.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [hashed],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    fireEvent.click(screen.getByTestId('money-transaction-details-copy-hash'));
    expect(mockCopyToClipboard).toHaveBeenCalledWith(hashed.tx.hash);
    expect(
      screen.getByTestId('money-transaction-details-explorer'),
    ).toBeInTheDocument();
  });

  it('shows the required source transaction hash when Pay published the 0x0 placeholder', () => {
    const placeholder = onchainItem({
      ...deposited.tx,
      hash: '0x0',
      requiredTransactionIds: ['source-tx'],
    } as TransactionMeta);
    mockUseParams.mockReturnValue({ transactionId: placeholder.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [placeholder],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });
    mockSelectTransactionById.mockImplementation((_state, id) =>
      id === 'source-tx'
        ? ({
            id: 'source-tx',
            hash: VALID_TX_HASH,
            chainId: placeholder.tx.chainId,
          } as TransactionMeta)
        : undefined,
    );
    global.platform.openTab = jest.fn();

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-hash'),
    ).not.toHaveTextContent('0x0');
    fireEvent.click(screen.getByTestId('money-transaction-details-copy-hash'));
    expect(mockCopyToClipboard).toHaveBeenCalledWith(VALID_TX_HASH);
    fireEvent.click(screen.getByTestId('money-transaction-details-explorer'));
    expect(global.platform.openTab).toHaveBeenCalledWith({
      url: EXPLORER_TX_URL,
    });
  });

  it('hides the transaction id when only the 0x0 placeholder is known', () => {
    const placeholder = onchainItem({
      ...deposited.tx,
      hash: '0x0',
    } as TransactionMeta);
    mockUseParams.mockReturnValue({ transactionId: placeholder.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [placeholder],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.queryByTestId('money-transaction-details-hash'),
    ).not.toBeInTheDocument();
  });

  it('opens the block explorer when the explorer button is pressed', () => {
    const hashed = onchainItem({
      ...deposited.tx,
      hash: VALID_TX_HASH,
    } as TransactionMeta);
    mockUseParams.mockReturnValue({ transactionId: hashed.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [hashed],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });
    global.platform.openTab = jest.fn();

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    fireEvent.click(screen.getByTestId('money-transaction-details-explorer'));
    expect(global.platform.openTab).toHaveBeenCalledWith({
      url: EXPLORER_TX_URL,
    });
  });

  it('prefers the activity list item over the raw controller transaction', () => {
    const promoted = onchainItem({
      ...deposited.tx,
      id: 'promoted-child',
      type: TransactionType.moneyAccountDeposit,
    } as TransactionMeta);
    const rawChild = {
      ...promoted.tx,
      type: TransactionType.swap,
      metamaskPay: undefined,
    } as TransactionMeta;
    mockUseParams.mockReturnValue({ transactionId: promoted.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [promoted],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    mockSelectTransactionById.mockReturnValue(rawChild);

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-title'),
    ).toHaveTextContent(messages.moneyActivityDeposited.message);
  });

  it('redirects when the controller transaction is not Money activity and is absent from the list', () => {
    mockUseMoneyActivityItems.mockReturnValue({
      items: [],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });
    mockSelectTransactionById.mockReturnValue({
      ...deposited.tx,
      type: TransactionType.swap,
      metamaskPay: undefined,
    } as TransactionMeta);

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(screen.getByTestId('navigate')).toHaveAttribute(
      'data-to',
      MONEY_ACTIVITY_ROUTE,
    );
  });

  it('resolves a live transaction from TransactionController instead of the paged feed', () => {
    mockUseMoneyActivityItems.mockReturnValue({
      items: [],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });
    mockSelectTransactionById.mockReturnValue(deposited.tx);

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-page'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-transaction-details-title'),
    ).toHaveTextContent(messages.moneyActivityDeposited.message);
  });

  it('renders Accounts API card purchase details', () => {
    const cardItem = accountsApiItem(MOCK_ACCOUNTS_API_ACTIVITY[0]);
    mockUseParams.mockReturnValue({ transactionId: cardItem.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [cardItem],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-api-activity-details'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('money-api-activity-details-title'),
    ).toHaveTextContent(messages.moneyActivityPurchase.message);
    expect(
      screen.getByTestId('money-api-activity-details-hero-copy'),
    ).toHaveTextContent(messages.moneyActivityDetailsYouSpent.message);
  });

  it('shows a loading state while activity is settling and the item is missing', () => {
    mockUseParams.mockReturnValue({ transactionId: 'card:0xmissing' });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [],
      isSettling: true,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-loading'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('navigate')).not.toBeInTheDocument();
  });

  it('keeps loading and pages while an Accounts API id is missing and hasMore', () => {
    const loadMore = jest.fn();
    mockUseParams.mockReturnValue({ transactionId: 'card:0xlater' });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [],
      isSettling: false,
      hasMore: true,
      isLoadingMore: false,
      loadMore,
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(
      screen.getByTestId('money-transaction-details-loading'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('navigate')).not.toBeInTheDocument();
    expect(loadMore).toHaveBeenCalled();
  });

  it('redirects once settled when the Accounts API item is still missing', () => {
    mockUseParams.mockReturnValue({ transactionId: 'card:0xmissing' });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    expect(screen.getByTestId('navigate')).toHaveAttribute(
      'data-to',
      MONEY_ACTIVITY_ROUTE,
    );
  });

  it('renders the MetaMask Pay token icon for a crypto deposit', () => {
    const usdcAddress = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as Hex;
    const payDeposit = onchainItem({
      ...deposited.tx,
      id: 'money-tx-pay-deposit',
      metamaskPay: {
        tokenAddress: usdcAddress,
        chainId: '0x1',
      },
      transferInformation: undefined,
    } as TransactionMeta);
    mockUseParams.mockReturnValue({ transactionId: payDeposit.id });
    mockUseMoneyActivityItems.mockReturnValue({
      items: [payDeposit],
      isSettling: false,
      hasMore: false,
      isLoadingMore: false,
      loadMore: jest.fn(),
    });

    renderWithLocalization(<MoneyTransactionDetailsPage />);

    const icon = screen.getByTestId('money-transaction-details-token-icon');
    expect(icon).toHaveAttribute('data-chain-id', '0x1');
    expect(icon).toHaveAttribute('data-token-address', usdcAddress);
    expect(icon).toHaveAttribute('data-size', 'xl');
  });

  it('renders the mUSD token icon when no pay token is present', () => {
    renderWithLocalization(<MoneyTransactionDetailsPage />);

    const icon = screen.getByTestId('money-transaction-details-token-icon');
    expect(icon).toHaveAttribute('data-chain-id', deposited.tx.chainId);
    expect(icon).toHaveAttribute(
      'data-token-address',
      deposited.tx.transferInformation?.contractAddress,
    );
    expect(icon).toHaveAttribute('data-symbol', MUSD_TOKEN.symbol);
    expect(icon).toHaveAttribute('data-size', 'xl');
  });
});
