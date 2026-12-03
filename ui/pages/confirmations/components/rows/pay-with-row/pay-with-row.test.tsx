import React from 'react';
import { screen, fireEvent } from '@testing-library/react';
import configureStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { TransactionType } from '@metamask/transaction-controller';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import { renderWithProvider } from '../../../../../../test/lib/render-helpers-navigate';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { useTransactionPayAvailableTokens } from '../../../hooks/pay/useTransactionPayAvailableTokens';
import { useSendTokens } from '../../../hooks/send/useSendTokens';
import { useConfirmContext } from '../../../context/confirm';
import { useTransactionMetadataRequestOptional } from '../../../hooks/transactions/useTransactionMetadataRequest';
import useAlerts from '../../../../../hooks/useAlerts';
import { AlertsName } from '../../../hooks/alerts/constants';
import { useMoneyAccountWithdrawableFiat } from '../../../../../hooks/money/useMoneyAccountWithdrawableFiat';
import { useIsMoneyAccountPerpsNavigation } from '../../../hooks/pay/useIsMoneyAccountPerpsNavigation';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0021): route-isolation backlog
import { isHardwareAccount } from '../../../../multichain-accounts/account-details/account-type-utils';
import { PayWithRow, PayWithRowSkeleton } from './pay-with-row';

jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/pay/useTransactionPayAvailableTokens');
jest.mock('../../../selectors/feature-flags', () => ({
  ...jest.requireActual('../../../selectors/feature-flags'),
  selectIsMoneyAccountTransactionEnabled: jest.fn(() => false),
}));
jest.mock('../../../hooks/pay/useIsMoneyAccountPerpsNavigation', () => ({
  useIsMoneyAccountPerpsNavigation: jest.fn(() => false),
}));
jest.mock('../../../hooks/send/useSendTokens');
jest.mock('../../../context/confirm');
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
jest.mock('../../../../multichain-accounts/account-details/account-type-utils');
jest.mock('../../../../../hooks/useAlerts');
jest.mock('../../../../../hooks/money/useMoneyAccountWithdrawableFiat', () => ({
  useMoneyAccountWithdrawableFiat: jest.fn(() => ({
    withdrawableFiatFormatted: '$12.34',
  })),
}));
jest.mock('../../../../../store/actions', () => ({
  upsertTransactionUIMetricsFragment: jest.fn(),
}));

jest.mock(
  '../../../../../components/app/alert-system/contexts/alertMetricsContext',
  () => ({
    useAlertMetrics: () => ({
      trackAlertMetrics: jest.fn(),
      trackInlineAlertClicked: jest.fn(),
    }),
  }),
);

jest.mock('../../modals/pay-with-modal', () => ({
  PayWithModal: ({
    isOpen,
    onClose,
  }: {
    isOpen: boolean;
    onClose: () => void;
  }) =>
    isOpen ? (
      <div data-testid="pay-with-modal">
        <button data-testid="close-modal" onClick={onClose}>
          Close
        </button>
      </div>
    ) : null,
}));

const ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const CHAIN_ID_MOCK = '0x1';
const FROM_ADDRESS_MOCK = '0xabcdef1234567890abcdef1234567890abcdef12';

const mockStore = configureStore([thunk]);

const MOCK_TOKEN_DATA = {
  balanceHuman: '1.5',
  balanceFiat: '$150.00',
  balanceRaw: '1500000000000000000',
  balanceUsd: '150',
  decimals: 18,
  symbol: 'ETH',
} as const;

const MOCK_PAY_TOKEN = {
  ...MOCK_TOKEN_DATA,
  assetId: `eip155:1/erc20:${ADDRESS_MOCK}`,
} as const;

const MOCK_REQUIRED_TOKEN = {
  ...MOCK_TOKEN_DATA,
  address: ADDRESS_MOCK,
  chainId: CHAIN_ID_MOCK,
  allowUnderMinimum: false,
  amountFiat: '$50.00',
  amountHuman: '0.5',
  amountRaw: '500000000000000000',
  amountUsd: '50',
  skipIfBalance: false,
} as const;

const getMockState = ({
  paymentOverride,
}: {
  paymentOverride?: PaymentOverride;
} = {}) => ({
  metamask: {
    internalAccounts: {
      accounts: {
        'account-1': {
          address: FROM_ADDRESS_MOCK,
          id: 'account-1',
          metadata: { name: 'Account 1', keyring: { type: 'HD Key Tree' } },
          type: 'eip155:eoa',
        },
      },
      selectedAccount: 'account-1',
    },
    accountIdByAddress: {
      [FROM_ADDRESS_MOCK]: 'account-1',
    },
    accounts: {
      [FROM_ADDRESS_MOCK]: {
        address: FROM_ADDRESS_MOCK,
        balance: '0x0',
      },
    },
    keyrings: [
      {
        type: 'HD Key Tree',
        accounts: [FROM_ADDRESS_MOCK],
      },
    ],
    completedOnboarding: true,
    networkConfigurationsByChainId: {
      [CHAIN_ID_MOCK]: {
        chainId: CHAIN_ID_MOCK,
        name: 'Ethereum Mainnet',
        nativeCurrency: 'ETH',
        rpcEndpoints: [
          {
            url: 'https://mainnet.infura.io/v3/',
            type: 'infura',
            networkClientId: 'mainnet',
          },
        ],
        defaultRpcEndpointIndex: 0,
      },
    },
    multichainNetworkConfigurationsByChainId: {},
    transactionData: {
      'test-id': {
        paymentOverride,
        paymentToken: MOCK_PAY_TOKEN,
      },
    },
  },
});

describe('PayWithRow', () => {
  const useTransactionPayTokenMock = jest.mocked(useTransactionPayToken);
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const useTransactionPayAvailableTokensMock = jest.mocked(
    useTransactionPayAvailableTokens,
  );
  const useSendTokensMock = jest.mocked(useSendTokens);
  const useConfirmContextMock = jest.mocked(useConfirmContext);
  const useTransactionMetadataRequestOptionalMock = jest.mocked(
    useTransactionMetadataRequestOptional,
  );
  const useAlertsMock = jest.mocked(useAlerts);
  const isHardwareAccountMock = jest.mocked(isHardwareAccount);
  const useMoneyAccountWithdrawableFiatMock = jest.mocked(
    useMoneyAccountWithdrawableFiat,
  );
  const getFieldAlertsMock = jest.fn(
    (_field?: string | undefined): { key: string }[] => [],
  );

  beforeEach(() => {
    jest.resetAllMocks();

    useSendTokensMock.mockReturnValue([]);
    useTransactionPayAvailableTokensMock.mockReturnValue([]);
    useTransactionPayRequiredTokensMock.mockReturnValue([]);
    getFieldAlertsMock.mockReturnValue([]);
    useMoneyAccountWithdrawableFiatMock.mockReturnValue({
      isLoading: false,
      withdrawableFiatFormatted: '$12.34',
      withdrawableFiatRaw: '12.34',
    });
    useAlertsMock.mockReturnValue({
      alerts: [],
      getFieldAlerts: getFieldAlertsMock,
    } as never);

    useTransactionPayTokenMock.mockReturnValue({
      payToken: MOCK_PAY_TOKEN,
      setPayToken: jest.fn(),
      isNative: true,
    });

    useConfirmContextMock.mockReturnValue({
      currentConfirmation: {
        id: 'test-id',
        chainId: CHAIN_ID_MOCK,
        txParams: {
          from: FROM_ADDRESS_MOCK,
        },
      },
    } as never);
    useTransactionMetadataRequestOptionalMock.mockReturnValue(undefined);

    isHardwareAccountMock.mockReturnValue(false);
  });

  it('renders selected pay token with symbol', () => {
    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRow />, store);

    expect(screen.getByTestId('pay-with-row')).toBeInTheDocument();
    expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent('ETH');
  });

  it('renders the receive token fallback icon when metadata is missing', () => {
    useSendTokensMock.mockReturnValue([]);

    const store = mockStore(getMockState());
    const { container } = renderWithProvider(<PayWithRow />, store);

    const img = container.querySelector('.mm-avatar-token img');
    expect(img).toHaveAttribute(
      'src',
      `https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/${ADDRESS_MOCK}.png`,
    );
    expect(img).toHaveAttribute('alt', 'ETH logo');
  });

  it('opens modal when clicked', () => {
    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRow />, store);

    expect(screen.queryByTestId('pay-with-modal')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('pay-with-pill'));

    expect(screen.getByTestId('pay-with-modal')).toBeInTheDocument();
  });

  it('closes modal when onClose is called', () => {
    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRow />, store);

    fireEvent.click(screen.getByTestId('pay-with-pill'));
    expect(screen.getByTestId('pay-with-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('close-modal'));
    expect(screen.queryByTestId('pay-with-modal')).not.toBeInTheDocument();
  });

  it('renders empty selection when no display token and no available tokens', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
      isNative: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([]);

    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRow />, store);

    expect(
      screen.queryByTestId('pay-with-row-skeleton'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('pay-with-row')).toBeInTheDocument();
    expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent(
      'Select payment method',
    );
  });

  it('renders skeleton while available tokens exist and pay token is not set', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
      isNative: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([]);
    useTransactionPayAvailableTokensMock.mockReturnValue([
      {
        address: ADDRESS_MOCK,
        chainId: CHAIN_ID_MOCK,
        disabled: false,
      },
    ] as never);

    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRow />, store);

    expect(screen.getByTestId('pay-with-row-skeleton')).toBeInTheDocument();
  });

  it('renders empty selection placeholder when account has no funds', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
      isNative: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([]);
    useAlertsMock.mockReturnValue({
      alerts: [{ key: AlertsName.AccountNoFunds }],
      getFieldAlerts: getFieldAlertsMock,
    } as never);

    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRow />, store);

    expect(
      screen.queryByTestId('pay-with-row-skeleton'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('pay-with-row')).toBeInTheDocument();
    expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent(
      'Select payment method',
    );
  });

  it('falls back to first required token when no pay token', () => {
    useTransactionPayTokenMock.mockReturnValue({
      payToken: undefined,
      setPayToken: jest.fn(),
      isNative: false,
    });
    useTransactionPayRequiredTokensMock.mockReturnValue([MOCK_REQUIRED_TOKEN]);

    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRow />, store);

    expect(screen.getByTestId('pay-with-row')).toBeInTheDocument();
    expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent('ETH');
  });

  [TransactionType.perpsWithdraw, TransactionType.moneyAccountDeposit].forEach(
    (transactionType) => {
      describe(`${transactionType} fallback behaviour`, () => {
        beforeEach(() => {
          useTransactionPayTokenMock.mockReturnValue({
            payToken: undefined,
            setPayToken: jest.fn(),
            isNative: false,
          });
          useTransactionPayRequiredTokensMock.mockReturnValue([
            MOCK_REQUIRED_TOKEN,
          ]);
          useConfirmContextMock.mockReturnValue({
            currentConfirmation: {
              id: 'test-id',
              type: transactionType,
              chainId: CHAIN_ID_MOCK,
              txParams: { from: FROM_ADDRESS_MOCK },
            },
          } as never);
        });

        it('does not flash the required token while waiting for payToken', () => {
          const store = mockStore(getMockState());
          renderWithProvider(<PayWithRow />, store);

          // No funding tokens yet: show the empty selector instead of an
          // endless skeleton (same as mobile).
          expect(screen.getByTestId('pay-with-row')).toBeInTheDocument();
          expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent(
            'Select payment method',
          );
        });

        it('renders the resolved payToken once it is set', () => {
          useTransactionPayTokenMock.mockReturnValue({
            payToken: MOCK_PAY_TOKEN,
            setPayToken: jest.fn(),
            isNative: true,
          });

          const store = mockStore(getMockState());
          renderWithProvider(<PayWithRow />, store);

          expect(
            screen.queryByTestId('pay-with-row-skeleton'),
          ).not.toBeInTheDocument();
          expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent(
            'ETH',
          );
        });
      });
    },
  );

  describe('Default variant (inline row with pill selector)', () => {
    it('renders row with symbol in pill', () => {
      const store = mockStore(getMockState());
      renderWithProvider(<PayWithRow />, store);

      expect(screen.getByTestId('pay-with-row')).toBeInTheDocument();
      expect(screen.getByTestId('pay-with-pill')).toBeInTheDocument();
      expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent('ETH');
    });

    it('shows arrow icon when editable', () => {
      const store = mockStore(getMockState());
      renderWithProvider(<PayWithRow />, store);

      expect(screen.getByTestId('pay-with-arrow')).toBeInTheDocument();
    });
  });

  describe('USD balance', () => {
    it('renders the parenthesized balance in the default inline row', () => {
      const store = mockStore(getMockState());
      renderWithProvider(<PayWithRow />, store);

      expect(screen.getByTestId('pay-with-balance')).toHaveTextContent(
        '($150.00)',
      );
    });

    it('does not render the balance for a perps withdraw', () => {
      useConfirmContextMock.mockReturnValue({
        currentConfirmation: {
          id: 'test-id',
          type: TransactionType.perpsWithdraw,
          chainId: CHAIN_ID_MOCK,
          txParams: { from: FROM_ADDRESS_MOCK },
        },
      } as never);

      const store = mockStore(getMockState());
      renderWithProvider(<PayWithRow />, store);

      expect(screen.queryByTestId('pay-with-balance')).not.toBeInTheDocument();
    });
  });

  it('renders the Money account icon and balance when selected', () => {
    const store = mockStore(
      getMockState({ paymentOverride: PaymentOverride.MoneyAccount }),
    );
    renderWithProvider(<PayWithRow />, store);

    expect(
      screen.getByTestId('pay-with-money-account-icon'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('pay-with-symbol')).toHaveTextContent(
      'Money account',
    );
    expect(screen.getByTestId('pay-with-balance')).toHaveTextContent(
      '($12.34)',
    );
  });

  it('hides the token select for money account perps deposits', () => {
    jest.mocked(useIsMoneyAccountPerpsNavigation).mockReturnValue(true);
    const store = mockStore(getMockState());
    useTransactionMetadataRequestOptionalMock.mockReturnValue({
      id: 'test-id',
      type: TransactionType.perpsDeposit,
      chainId: CHAIN_ID_MOCK,
      txParams: {
        from: FROM_ADDRESS_MOCK,
      },
    } as never);

    renderWithProvider(<PayWithRow />, store, '/?payWithOption=money_account');

    expect(screen.queryByTestId('pay-with-row')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pay-with-pill')).not.toBeInTheDocument();
  });

  it('shows the token select when Money Account pay is not enabled for perps deposit', () => {
    jest.mocked(useIsMoneyAccountPerpsNavigation).mockReturnValue(false);
    const store = mockStore(getMockState());
    useTransactionMetadataRequestOptionalMock.mockReturnValue({
      id: 'test-id',
      type: TransactionType.perpsDeposit,
      chainId: CHAIN_ID_MOCK,
      txParams: {
        from: FROM_ADDRESS_MOCK,
      },
    } as never);

    renderWithProvider(<PayWithRow />, store, '/?payWithOption=money_account');

    expect(screen.getByTestId('pay-with-row')).toBeInTheDocument();
    expect(screen.getByTestId('pay-with-pill')).toBeInTheDocument();
  });
});

describe('PayWithRowSkeleton', () => {
  it('renders skeleton elements', () => {
    const store = mockStore(getMockState());
    renderWithProvider(<PayWithRowSkeleton />, store);

    expect(screen.getByTestId('pay-with-row-skeleton')).toBeInTheDocument();
  });
});
