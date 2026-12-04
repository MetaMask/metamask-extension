import React from 'react';
import { BigNumber } from 'bignumber.js';
import {
  BatchTransactionParams,
  TransactionContainerType,
} from '@metamask/transaction-controller';
import { act, fireEvent } from '@testing-library/react';
import { renderWithConfirmContextProvider } from '../../../../../../../../test/lib/confirmations/render-helpers';
import { enLocale as messages } from '../../../../../../../../test/lib/i18n-helpers';
import configureStore from '../../../../../../../store/store';
import { getMockConfirmStateForTransaction } from '../../../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../../../test/data/confirmations/contract-interaction';
import {
  ApprovalBalanceChange,
  useBatchApproveBalanceChanges,
} from '../../hooks/useBatchApproveBalanceChanges';
import { AlertMetricsProvider } from '../../../../../../../components/app/alert-system/contexts/alertMetricsContext';
import { useBalanceChanges } from '../../../../simulation-details/useBalanceChanges';
import { TokenStandard } from '../../../../../../../../shared/constants/transaction';
import { buildApproveTransactionData } from '../../../../../../../../test/data/confirmations/token-approve';
import {
  downgradeAccountConfirmation,
  upgradeAccountConfirmationOnly,
} from '../../../../../../../../test/data/confirmations/batch-transaction';
import { updateAtomicBatchData } from '../../../../../../../store/controller-actions/transaction-controller';
import { Confirmation } from '../../../../../types/confirm';
import { updateApprovalAmount } from '../../../../../../../../shared/lib/transactions/approvals';
import { useApprovalResets } from '../../../../../hooks/useApprovalResets';
import { BatchSimulationDetails } from './batch-simulation-details';

jest.mock('../../../../../../../../shared/lib/transactions/approvals');

jest.mock('../../../../../hooks/useApprovalResets', () => ({
  useApprovalResets: jest.fn(),
}));

jest.mock('../../../../../../../store/actions', () => ({
  ...jest.requireActual('../../../../../../../store/actions'),
  getTokenStandardAndDetailsByChain: jest.fn().mockResolvedValue({}),
}));

jest.mock('../../../../simulation-details/useBalanceChanges', () => ({
  useBalanceChanges: jest.fn(),
}));

jest.mock('../../hooks/useBatchApproveBalanceChanges', () => ({
  useBatchApproveBalanceChanges: jest.fn(),
}));

jest.mock(
  '../../../../../../../store/controller-actions/transaction-controller',
  () => ({
    updateAtomicBatchData: jest.fn(),
  }),
);

const ADDRESS_MOCK = '0x1234567891234567891234567891234567891234';
const ADDRESS_SHORT_MOCK = '0x12345...91234';
const DATA_MOCK = '0x12345678';

const NESTED_TRANSACTION_MOCK: BatchTransactionParams = {
  data: buildApproveTransactionData(ADDRESS_MOCK, 123),
  to: ADDRESS_MOCK,
};

const BALANCE_CHANGE_ERC20_MOCK: ApprovalBalanceChange = {
  asset: {
    address: ADDRESS_MOCK,
    chainId: '0x123',
    standard: TokenStandard.ERC20,
  },
  amount: new BigNumber(123.56),
  fiatAmount: null,
  isApproval: true,
  isAllApproval: false,
  isUnlimitedApproval: false,
  nestedTransactionIndex: 0,
  usdAmount: null,
};

const BALANCE_CHANGE_ERC721_MOCK: ApprovalBalanceChange = {
  asset: {
    address: ADDRESS_MOCK,
    chainId: '0x123',
    standard: TokenStandard.ERC721,
    tokenId: '0x141',
  },
  amount: new BigNumber(1),
  fiatAmount: null,
  isApproval: true,
  isAllApproval: false,
  isUnlimitedApproval: false,
  nestedTransactionIndex: 0,
  usdAmount: null,
};

const BALANCE_CHANGE_ERC1155_MOCK: ApprovalBalanceChange = {
  asset: {
    address: ADDRESS_MOCK,
    chainId: '0x123',
    standard: TokenStandard.ERC1155,
    tokenId: '0x141',
  },
  amount: new BigNumber(123),
  fiatAmount: null,
  isApproval: true,
  isAllApproval: false,
  isUnlimitedApproval: false,
  nestedTransactionIndex: 0,
  usdAmount: null,
};

function render(transaction?: Confirmation) {
  const store = configureStore(
    getMockConfirmStateForTransaction(
      transaction ??
        genUnapprovedContractInteractionConfirmation({
          nestedTransactions: [NESTED_TRANSACTION_MOCK],
          simulationData: {
            tokenBalanceChanges: [],
          },
        }),
    ),
  );

  return renderWithConfirmContextProvider(
    <AlertMetricsProvider metrics={{} as never}>
      <BatchSimulationDetails />
    </AlertMetricsProvider>,
    store,
  );
}

describe('BatchSimulationDetails', () => {
  const useBalanceChangesMock = jest.mocked(useBalanceChanges);
  const updateAtomicBatchDataMock = jest.mocked(updateAtomicBatchData);
  const updateApprovalAmountMock = jest.mocked(updateApprovalAmount);

  const useBatchApproveBalanceChangesMock = jest.mocked(
    useBatchApproveBalanceChanges,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    useBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [],
    });

    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [],
    });

    jest.mocked(useApprovalResets).mockReturnValue({
      isApplied: false,
      resets: [],
      pending: false,
    });
  });

  it('renders ERC-20 approve row', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC20_MOCK],
    });

    const { getByTestId, getByText } = render(
      genUnapprovedContractInteractionConfirmation({
        containerTypes: [TransactionContainerType.EnforcedSimulations],
        nestedTransactions: [NESTED_TRANSACTION_MOCK],
        simulationData: {
          tokenBalanceChanges: [],
        },
      }),
    );
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
    expect(getByText('123.56')).toBeInTheDocument();
    expect(getByText(ADDRESS_SHORT_MOCK)).toBeInTheDocument();
    expect(getByTestId('simulation-details-layout').parentElement).toHaveClass(
      'mm-box--margin-bottom-2',
    );
  });

  it('renders unlimited ERC-20 approve row', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [{ ...BALANCE_CHANGE_ERC20_MOCK, isUnlimitedApproval: true }],
    });

    const { getByText } = render();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
    expect(getByText(messages.unlimited.message)).toBeInTheDocument();
    expect(getByText(ADDRESS_SHORT_MOCK)).toBeInTheDocument();
  });

  it('renders ERC-721 approve row', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC721_MOCK],
    });

    const { getByText } = render();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
    expect(getByText('#321')).toBeInTheDocument();
    expect(getByText(ADDRESS_SHORT_MOCK)).toBeInTheDocument();
  });

  it('renders all ERC-721 approve row', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [
        {
          ...BALANCE_CHANGE_ERC721_MOCK,
          asset: {
            ...BALANCE_CHANGE_ERC721_MOCK.asset,
            tokenId: undefined,
          },
          isAllApproval: true,
        },
      ],
    });

    const { getByText } = render();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
    expect(getByText(messages.all.message)).toBeInTheDocument();
    expect(getByText(ADDRESS_SHORT_MOCK)).toBeInTheDocument();
  });

  it('renders ERC-1155 approve row', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC1155_MOCK],
    });

    const { getByText } = render();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
    expect(getByText('123 #321')).toBeInTheDocument();
    expect(getByText(ADDRESS_SHORT_MOCK)).toBeInTheDocument();
  });

  it('renders all ERC-1155 approve row', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [
        {
          ...BALANCE_CHANGE_ERC1155_MOCK,
          asset: {
            ...BALANCE_CHANGE_ERC1155_MOCK.asset,
            tokenId: undefined,
          },
          isAllApproval: true,
        },
      ],
    });

    const { getByText } = render();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
    expect(getByText(messages.all.message)).toBeInTheDocument();
    expect(getByText(ADDRESS_SHORT_MOCK)).toBeInTheDocument();
  });

  it('renders multiple approve rows', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC20_MOCK, BALANCE_CHANGE_ERC721_MOCK],
    });

    const { getByText } = render();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
    expect(getByText('123.56')).toBeInTheDocument();
    expect(getByText('#321')).toBeInTheDocument();
  });

  it('does not render approve row if no approve balance changes', () => {
    const { queryByText } = render();
    expect(queryByText(messages.confirmSimulationApprove.message)).toBeNull();
  });

  it('shows edit modal on edit click', async () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC20_MOCK],
    });

    const { getByTestId, findByText } = render();

    fireEvent.click(getByTestId('balance-change-edit'));

    expect(
      await findByText(messages.editSpendingCap.message),
    ).toBeInTheDocument();
  });

  it('updates nested transaction data on modal submit', async () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC20_MOCK],
    });

    updateApprovalAmountMock.mockReturnValue(DATA_MOCK);

    const { getByTestId, getByText } = render();

    await act(async () => {
      getByTestId('balance-change-edit').click();
    });

    await act(async () => {
      getByText(messages.save.message).click();
    });

    expect(updateAtomicBatchDataMock).toHaveBeenCalledTimes(1);
    expect(updateAtomicBatchDataMock).toHaveBeenCalledWith({
      transactionId: expect.any(String),
      transactionData: DATA_MOCK,
      transactionIndex: 0,
    });
  });

  it('return null for transaction of type revokeDelegation', () => {
    const { container } = render(downgradeAccountConfirmation);
    expect(container.firstChild).toBeNull();
  });

  it('return null for upgrade transaction if there are no nested transactions', () => {
    const { container } = render(upgradeAccountConfirmationOnly);
    expect(container.firstChild).toBeNull();
  });

  it('hides approval rows that get a reset when RevokeApproval is applied', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [
        BALANCE_CHANGE_ERC20_MOCK,
        { ...BALANCE_CHANGE_ERC721_MOCK, nestedTransactionIndex: 1 },
      ],
    });
    jest.mocked(useApprovalResets).mockReturnValue({
      isApplied: true,
      resets: [
        {
          data: '0x',
          kind: 'erc20',
          nestedTransactionIndex: 0,
          spender: ADDRESS_MOCK,
          to: ADDRESS_MOCK,
          tokenAddress: ADDRESS_MOCK,
        },
      ],
      pending: false,
    });

    const { queryByText, getByText } = render();

    expect(queryByText('123.56')).toBeNull();
    expect(getByText('#321')).toBeInTheDocument();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
  });

  it('keeps every approval row when RevokeApproval is not applied', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC20_MOCK],
    });
    jest.mocked(useApprovalResets).mockReturnValue({
      isApplied: false,
      resets: [
        {
          data: '0x',
          kind: 'erc20',
          nestedTransactionIndex: 0,
          spender: ADDRESS_MOCK,
          to: ADDRESS_MOCK,
          tokenAddress: ADDRESS_MOCK,
        },
      ],
      pending: false,
    });

    const { getByText } = render();

    expect(getByText('123.56')).toBeInTheDocument();
    expect(getByText(messages.youApprove.message)).toBeInTheDocument();
  });

  it('removes the "You approve" row when every approval is reset', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC20_MOCK],
    });
    jest.mocked(useApprovalResets).mockReturnValue({
      isApplied: true,
      resets: [
        {
          data: '0x',
          kind: 'erc20',
          nestedTransactionIndex: 0,
          spender: ADDRESS_MOCK,
          to: ADDRESS_MOCK,
          tokenAddress: ADDRESS_MOCK,
        },
      ],
      pending: false,
    });

    const { queryByText } = render();

    expect(queryByText(messages.youApprove.message)).toBeNull();
    expect(queryByText('123.56')).toBeNull();
  });

  it('does not render the approval rows while the resets are pending', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: false,
      value: [BALANCE_CHANGE_ERC20_MOCK],
    });
    jest.mocked(useApprovalResets).mockReturnValue({
      isApplied: false,
      resets: [],
      pending: true,
    });

    const { queryByText } = render();

    expect(queryByText(messages.youApprove.message)).toBeNull();
    expect(queryByText(messages.editSpendingCap.message)).toBeNull();
  });

  it('does not render SimulationDetails and EditSpendingCapModal while approvePending is true', () => {
    useBatchApproveBalanceChangesMock.mockReturnValue({
      pending: true,
      value: [BALANCE_CHANGE_ERC20_MOCK],
    });
    const { queryByText, queryByTestId } = render();
    expect(queryByText(messages.editSpendingCap.message)).toBeNull();
    expect(queryByTestId('balance-change-edit')).toBeNull();
    expect(queryByText(messages.confirmSimulationApprove.message)).toBeNull();
  });
});
