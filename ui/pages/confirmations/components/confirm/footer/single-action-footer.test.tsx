import React from 'react';
import { act, fireEvent } from '@testing-library/react';
import { TransactionType } from '@metamask/transaction-controller';
import {
  PaymentOverride,
  type TransactionPaymentToken,
  type TransactionPayQuote,
  TransactionPayStrategy,
} from '@metamask/transaction-pay-controller';
import type { Json } from '@metamask/type-utils';
import { CHAIN_IDS } from '../../../../../../shared/constants/network';
import { getMockConfirmStateForTransaction } from '../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../test/data/confirmations/contract-interaction';
import { renderWithConfirmContextProvider } from '../../../../../../test/lib/confirmations/render-helpers';
import {
  enLocale as messages,
  tEn,
} from '../../../../../../test/lib/i18n-helpers';
import configureStore from '../../../../../store/store';
import { Severity } from '../../../../../helpers/constants/design-system';
import {
  useIsTransactionPayQuotePending,
  useTransactionPayHasExecutableQuote,
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayQuotes,
  useTransactionPayTotals,
} from '../../../hooks/pay/useTransactionPayData';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useLastMoneyAccountWithdrawAmount } from '../../../hooks/transactions/useLastMoneyAccountWithdrawAmount';
import { SingleActionFooter } from './single-action-footer';

jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/transactions/useLastMoneyAccountWithdrawAmount');

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => jest.fn(),
}));

const MOCK_ON_SUBMIT = jest.fn();

const NO_OP_QUOTE_MOCK = {
  strategy: TransactionPayStrategy.None,
} as TransactionPayQuote<Json>;

const RELAY_QUOTE_MOCK = {
  strategy: TransactionPayStrategy.Relay,
} as TransactionPayQuote<Json>;

function genMusdConversion() {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return { ...base, type: TransactionType.musdConversion, origin: 'metamask' };
}

function genPerpsDeposit() {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return { ...base, type: TransactionType.perpsDeposit, origin: 'metamask' };
}

function genPerpsWithdraw() {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return { ...base, type: TransactionType.perpsWithdraw, origin: 'metamask' };
}

function genMoneyAccountDeposit() {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return {
    ...base,
    type: TransactionType.moneyAccountDeposit,
    origin: 'metamask',
  };
}

function genMoneyAccountDepositBatch() {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return {
    ...base,
    type: TransactionType.batch,
    origin: 'metamask',
    nestedTransactions: [
      { type: TransactionType.tokenMethodApprove },
      { type: TransactionType.moneyAccountDeposit },
    ],
  };
}

function genMoneyAccountWithdraw() {
  const base = genUnapprovedContractInteractionConfirmation({ chainId: '0x1' });
  return {
    ...base,
    type: TransactionType.moneyAccountWithdraw,
    origin: 'metamask',
  };
}

function render({
  isGaslessLoading = false,
  confirmation = genMusdConversion(),
  alerts = [] as {
    key: string;
    severity: string;
    reason?: string;
    message: string;
    isBlocking?: boolean;
  }[],
  pathname,
  isMoneyAccountPayEnabled = false,
  isPostQuoteWithdrawEnabled = false,
  quotes,
  isAmountPending = false,
  paymentOverride,
}: {
  isGaslessLoading?: boolean;
  confirmation?:
    | ReturnType<typeof genMusdConversion>
    | ReturnType<typeof genPerpsDeposit>
    | ReturnType<typeof genPerpsWithdraw>
    | ReturnType<typeof genMoneyAccountDeposit>
    | ReturnType<typeof genMoneyAccountDepositBatch>
    | ReturnType<typeof genMoneyAccountWithdraw>;
  alerts?: {
    key: string;
    severity: string;
    reason?: string;
    message: string;
    isBlocking?: boolean;
  }[];
  pathname?: string;
  isMoneyAccountPayEnabled?: boolean;
  isPostQuoteWithdrawEnabled?: boolean;
  isAmountPending?: boolean;
  paymentOverride?: PaymentOverride;
  quotes?: {
    strategy: string;
    request?: {
      isMaxAmount?: boolean;
      sourceTokenAmount?: string;
      targetAmountMinimum?: string;
    };
  }[];
} = {}) {
  const baseState = getMockConfirmStateForTransaction(confirmation);

  const state = {
    ...baseState,
    metamask: {
      ...baseState.metamask,
      remoteFeatureFlags: {
        ...baseState.metamask.remoteFeatureFlags,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        confirmations_pay_extended: {
          enableMoneyAccountTransactions: {
            perpsDeposit: isMoneyAccountPayEnabled,
          },
        },
        ...(isPostQuoteWithdrawEnabled
          ? {
              // eslint-disable-next-line @typescript-eslint/naming-convention
              confirmations_pay_post_quote: {
                moneyAccountWithdraw: { enabled: true },
              },
            }
          : {}),
      },
      ...(quotes || paymentOverride
        ? {
            transactionData: {
              [confirmation.id]: {
                ...(quotes ? { quotes } : {}),
                ...(paymentOverride ? { paymentOverride } : {}),
              },
            },
          }
        : {}),
    },
    confirmAlerts: {
      alerts: { [confirmation.id]: alerts },
      confirmed: {},
    },
  };

  return renderWithConfirmContextProvider(
    <SingleActionFooter
      onSubmit={MOCK_ON_SUBMIT}
      isGaslessLoading={isGaslessLoading}
    />,
    configureStore(state),
    pathname,
    undefined,
    undefined,
    isAmountPending,
  );
}

describe('<SingleActionFooter />', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(useIsTransactionPayQuotePending).mockReturnValue(false);
    jest.mocked(useTransactionPayQuotes).mockReturnValue([RELAY_QUOTE_MOCK]);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(true);
    jest.mocked(useTransactionPayTotals).mockReturnValue(undefined);
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue(undefined);
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
    } as ReturnType<typeof useTransactionPayToken>);
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '10.00',
      skipIfBalance: false,
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
  });

  it('renders the button', () => {
    const { getByTestId } = render();

    expect(getByTestId('confirm-footer-button')).toBeInTheDocument();
  });

  it('calls onSubmit when button is clicked', async () => {
    const { getByTestId } = render();

    await act(async () => {
      fireEvent.click(getByTestId('confirm-footer-button'));
    });

    expect(MOCK_ON_SUBMIT).toHaveBeenCalledTimes(1);
  });

  it('disables the button when gasless is loading', () => {
    const { getByTestId } = render({ isGaslessLoading: true });

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('does not keep Send loading for a withdraw when gasless tokens never arrive', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('0.05');
    jest
      .mocked(useTransactionPayPrimaryRequiredToken)
      .mockReturnValue(undefined);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
      isGaslessLoading: true,
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  it('disables the button when pay token data is loading', () => {
    jest.mocked(useIsTransactionPayQuotePending).mockReturnValue(true);

    const { getByTestId } = render();

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('prefers alert reason as button text when blocking alert has both reason and message', () => {
    const { getByTestId } = render({
      alerts: [
        {
          key: 'some-blocking-alert',
          severity: Severity.Danger,
          reason: 'No quotes',
          message: 'This payment route is not available right now.',
          isBlocking: true,
        },
      ],
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('No quotes');
  });

  it('falls back to alert message as button text when reason is absent', () => {
    const { getByTestId } = render({
      alerts: [
        {
          key: 'some-blocking-alert',
          severity: Severity.Danger,
          message: 'Insufficient funds',
          isBlocking: true,
        },
      ],
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Insufficient funds');
  });

  it('shows alert reason on perpsDeposit button when there is a blocking alert', () => {
    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
      alerts: [
        {
          key: 'some-blocking-alert',
          severity: Severity.Danger,
          reason: 'Insufficient funds',
          message: 'Some longer description',
          isBlocking: true,
        },
      ],
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Insufficient funds');
  });

  it('shows insufficient funds on perpsWithdraw button when amount exceeds balance', () => {
    const { getByTestId } = render({
      confirmation: genPerpsWithdraw(),
      alerts: [
        {
          key: 'insufficient-pay-token-balance',
          severity: Severity.Danger,
          reason: 'Insufficient funds',
          message: 'Amount exceeds your available Perps balance.',
          isBlocking: true,
        },
      ],
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Insufficient funds');
  });

  it('disables button when amount is zero', () => {
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '0',
      skipIfBalance: false,
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);

    const { getByTestId } = render();

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('enables button when amountUsd is zero but amountHuman is committed', () => {
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '0',
      amountHuman: '0.05',
      skipIfBalance: false,
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);

    const { getByTestId } = render();

    expect(getByTestId('confirm-footer-button')).toBeEnabled();
  });

  it('disables button when amount is zero even if totals exist at zero', () => {
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '0',
      amountHuman: '0',
      amountRaw: '0',
      skipIfBalance: false,
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
    jest.mocked(useTransactionPayTotals).mockReturnValue({
      targetAmount: { usd: '0' },
      sourceAmount: { usd: '0' },
    } as ReturnType<typeof useTransactionPayTotals>);

    const { getByTestId } = render();

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('enables button when amountUsd is zero but quote totals are positive', () => {
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '0',
      skipIfBalance: false,
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);
    jest.mocked(useTransactionPayTotals).mockReturnValue({
      targetAmount: { usd: '0.05' },
    } as ReturnType<typeof useTransactionPayTotals>);

    const { getByTestId } = render();

    expect(getByTestId('confirm-footer-button')).toBeEnabled();
  });

  it('shows disabled loading when primary required token is not yet resolved', () => {
    jest
      .mocked(useTransactionPayPrimaryRequiredToken)
      .mockReturnValue(undefined);

    const { getByTestId } = render();

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('shows disabled loading over blocking alerts when awaiting required token', () => {
    jest
      .mocked(useTransactionPayPrimaryRequiredToken)
      .mockReturnValue(undefined);

    const { getByTestId } = render({
      alerts: [
        {
          key: 'some-blocking-alert',
          severity: Severity.Danger,
          reason: 'Hardware wallet not supported',
          message: 'Switch wallets to continue.',
          isBlocking: true,
        },
      ],
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('shows Add funds label for perpsDeposit transaction type', () => {
    const { getByTestId } = render({ confirmation: genPerpsDeposit() });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.addFunds.message,
    );
  });

  it('shows Send label for perpsDeposit from money account', () => {
    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
      pathname: '/?payWithOption=money_account',
      isMoneyAccountPayEnabled: true,
    });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.send.message,
    );
  });

  it('keeps the Add funds label when Money Account pay is not enabled for perps deposit', () => {
    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
      pathname: '/?payWithOption=money_account',
    });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.addFunds.message,
    );
  });

  it('keeps Add funds for moneyAccountDeposit until a pay token is selected', () => {
    const { getByTestId } = render({ confirmation: genMoneyAccountDeposit() });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.addFunds.message,
    );
  });

  it('shows Convert [symbol] for moneyAccountDeposit when a pay token is selected', () => {
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: { symbol: 'USDC' } as TransactionPaymentToken,
      setPayToken: jest.fn(),
    });

    const { getByTestId } = render({ confirmation: genMoneyAccountDeposit() });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      tEn('moneyAccountDepositConvert', ['USDC']),
    );
  });

  it('shows Convert [symbol] for perpsDeposit when a pay token is selected', () => {
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: { symbol: 'USDC' } as TransactionPaymentToken,
      setPayToken: jest.fn(),
    });

    const { getByTestId } = render({ confirmation: genPerpsDeposit() });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      tEn('moneyAccountDepositConvert', ['USDC']),
    );
  });

  it('keeps Add funds for perpsDeposit when Money Account override is active', () => {
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: { symbol: 'USDC' } as TransactionPaymentToken,
      setPayToken: jest.fn(),
    });

    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
      paymentOverride: PaymentOverride.MoneyAccount,
    });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.addFunds.message,
    );
  });

  it('shows Convert [symbol] for moneyAccountDeposit nested in a batch', () => {
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: { symbol: 'ETH' } as TransactionPaymentToken,
      setPayToken: jest.fn(),
    });

    const { getByTestId } = render({
      confirmation: genMoneyAccountDepositBatch(),
    });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      tEn('moneyAccountDepositConvert', ['ETH']),
    );
  });

  it('disables money-account deposit without an executable quote', () => {
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);

    const { getByTestId } = render({
      confirmation: genMoneyAccountDepositBatch(),
    });

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('keeps confirm pending while the typed amount has not been committed', () => {
    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
      isAmountPending: true,
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('enables confirm once the typed amount is no longer pending', () => {
    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
      isAmountPending: false,
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  it('shows Withdraw label for perpsWithdraw transaction type', () => {
    const { getByTestId } = render({ confirmation: genPerpsWithdraw() });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.perpsWithdraw.message,
    );
  });

  it('shows Send label for moneyAccountWithdraw transaction type', () => {
    const { getByTestId } = render({ confirmation: genMoneyAccountWithdraw() });

    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.send.message,
    );
  });

  it('does not show a loader for moneyAccountWithdraw when no required token is resolved', () => {
    jest
      .mocked(useTransactionPayPrimaryRequiredToken)
      .mockReturnValue(undefined);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  it('does not show a loader before a Perps Withdraw amount is entered', () => {
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '0',
      skipIfBalance: false,
    } as never);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);

    const { getByTestId } = render({ confirmation: genPerpsWithdraw() });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  it('disables perps withdrawal while post-quote setup is pending', () => {
    jest.mocked(useIsTransactionPayQuotePending).mockReturnValue(true);

    const { getByTestId } = render({ confirmation: genPerpsWithdraw() });

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('disables perps withdrawal without an executable quote', () => {
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);

    const { getByTestId } = render({ confirmation: genPerpsWithdraw() });

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('submits perps withdrawal when an executable quote is ready', async () => {
    const { getByTestId } = render({ confirmation: genPerpsWithdraw() });

    // `handleSubmit` is async: it flips `isSubmitting` back in a `finally`
    // that lands a microtask after the click, so the click must be awaited
    // inside `act` for that update to be covered.
    await act(async () => {
      fireEvent.click(getByTestId('confirm-footer-button'));
    });

    expect(MOCK_ON_SUBMIT).toHaveBeenCalledTimes(1);
  });

  it('enables Send for a withdraw when a positive amount was typed', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('0.05');
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '0',
      skipIfBalance: false,
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
    });

    expect(getByTestId('confirm-footer-button')).toBeEnabled();
    expect(getByTestId('confirm-footer-button')).toHaveTextContent(
      messages.send.message,
    );
  });

  it('disables Send for a withdraw when the typed amount is zero', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('0');
    jest.mocked(useTransactionPayPrimaryRequiredToken).mockReturnValue({
      amountUsd: '0',
      skipIfBalance: false,
    } as ReturnType<typeof useTransactionPayPrimaryRequiredToken>);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
    });

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('enables Send for a withdraw without a required token once an amount is typed', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('0.05');
    jest
      .mocked(useTransactionPayPrimaryRequiredToken)
      .mockReturnValue(undefined);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  it('disables confirm when no quote is available', () => {
    jest.mocked(useTransactionPayQuotes).mockReturnValue([]);

    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
    });

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('enables confirm when a dummy no-op quote is available', () => {
    jest.mocked(useTransactionPayQuotes).mockReturnValue([NO_OP_QUOTE_MOCK]);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);

    const { getByTestId } = render({
      confirmation: genPerpsDeposit(),
    });

    expect(getByTestId('confirm-footer-button')).toBeEnabled();
  });

  it('disables Send for a post-quote withdraw without a quote', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('10');
    jest.mocked(useTransactionPayQuotes).mockReturnValue([]);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
      isPostQuoteWithdrawEnabled: true,
    });

    expect(getByTestId('confirm-footer-button')).toBeDisabled();
  });

  it('shows loading on Send for a post-quote withdraw while quote is pending', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('10');
    jest.mocked(useIsTransactionPayQuotePending).mockReturnValue(true);
    jest.mocked(useTransactionPayQuotes).mockReturnValue([]);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);
    jest
      .mocked(useTransactionPayPrimaryRequiredToken)
      .mockReturnValue(undefined);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
      isPostQuoteWithdrawEnabled: true,
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('does not show loading on Send for a post-quote withdraw before an amount is entered', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('0');
    jest.mocked(useIsTransactionPayQuotePending).mockReturnValue(true);
    jest.mocked(useTransactionPayQuotes).mockReturnValue([]);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);
    jest
      .mocked(useTransactionPayPrimaryRequiredToken)
      .mockReturnValue(undefined);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
      isPostQuoteWithdrawEnabled: true,
    });

    const button = getByTestId('confirm-footer-button');
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  it('enables Send for a post-quote withdraw with an executable quote', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('10');
    jest.mocked(useTransactionPayQuotes).mockReturnValue([RELAY_QUOTE_MOCK]);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(true);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
      isPostQuoteWithdrawEnabled: true,
    });

    expect(getByTestId('confirm-footer-button')).toBeEnabled();
  });

  it('enables Send for a post-quote withdraw with a dummy no-op quote', () => {
    jest.mocked(useLastMoneyAccountWithdrawAmount).mockReturnValue('10');
    jest.mocked(useTransactionPayQuotes).mockReturnValue([NO_OP_QUOTE_MOCK]);
    jest.mocked(useTransactionPayHasExecutableQuote).mockReturnValue(false);

    const { getByTestId } = render({
      confirmation: genMoneyAccountWithdraw(),
      isPostQuoteWithdrawEnabled: true,
    });

    expect(getByTestId('confirm-footer-button')).toBeEnabled();
  });

  describe('testnet perps deposits (Pay disabled)', () => {
    const ZERO_TRANSFER_DATA =
      '0xa9059cbb0000000000000000000000002df1c51e09aecf9cacb7bc98cb1742757f163df70000000000000000000000000000000000000000000000000000000000000000';
    const TEN_USDC_TRANSFER_DATA =
      '0xa9059cbb0000000000000000000000002df1c51e09aecf9cacb7bc98cb1742757f163df70000000000000000000000000000000000000000000000000000000000989680';

    function genTestnetPerpsDeposit(data: string) {
      const base = genUnapprovedContractInteractionConfirmation({
        chainId: CHAIN_IDS.ARBITRUM_SEPOLIA,
      });
      return {
        ...base,
        type: TransactionType.perpsDeposit,
        origin: 'metamask',
        txParams: {
          ...('txParams' in base ? base.txParams : {}),
          data,
        },
      };
    }

    it('keeps Add funds disabled and not loading before a positive transfer amount is written', () => {
      jest
        .mocked(useTransactionPayPrimaryRequiredToken)
        .mockReturnValue(undefined);
      jest.mocked(useTransactionPayQuotes).mockReturnValue([]);

      const { getByTestId } = render({
        confirmation: genTestnetPerpsDeposit(ZERO_TRANSFER_DATA),
      });

      const button = getByTestId('confirm-footer-button');
      expect(button).toHaveTextContent(messages.addFunds.message);
      expect(button).toBeDisabled();
      expect(button).not.toHaveAttribute('aria-busy', 'true');
    });

    it('enables Add funds once the transfer calldata has a positive amount without Pay quotes or required tokens', () => {
      jest
        .mocked(useTransactionPayPrimaryRequiredToken)
        .mockReturnValue(undefined);
      jest.mocked(useTransactionPayQuotes).mockReturnValue([]);

      const { getByTestId } = render({
        confirmation: genTestnetPerpsDeposit(TEN_USDC_TRANSFER_DATA),
      });

      const button = getByTestId('confirm-footer-button');
      expect(button).toHaveTextContent(messages.addFunds.message);
      expect(button).toBeEnabled();
      expect(button).not.toHaveAttribute('aria-busy', 'true');
    });
  });
});
