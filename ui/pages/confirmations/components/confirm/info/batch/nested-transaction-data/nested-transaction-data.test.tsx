import React from 'react';
import { BatchTransactionParams } from '@metamask/transaction-controller';
import { waitFor } from '@testing-library/react';

import {
  DecodedTransactionDataMethod,
  DecodedTransactionDataResponse,
  DecodedTransactionDataSource,
} from '../../../../../../../../shared/types';
import { renderWithConfirmContextProvider } from '../../../../../../../../test/lib/confirmations/render-helpers';
import { getTokenStandardAndDetailsByChain } from '../../../../../../../store/actions';
import configureStore from '../../../../../../../store/store';
import { getMockConfirmStateForTransaction } from '../../../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../../../test/data/confirmations/contract-interaction';
import * as DappSwapContextModule from '../../../../../context/dapp-swap';
import { useFourByte } from '../../hooks/useFourByte';
import { useDecodedTransactionData } from '../../hooks/useDecodedTransactionData';
import { useApprovalResets } from '../../../../../hooks/useApprovalResets';
import { ApprovalReset } from '../../../../../../../../shared/lib/transaction/revoke-approvals';
import { AsyncResult, RESULT_IDLE } from '../../../../../../../hooks/useAsync';
import { enLocale as messages } from '../../../../../../../../test/lib/i18n-helpers';
import { NestedTransactionData } from './nested-transaction-data';

jest.mock('../../../../../../../store/actions', () => ({
  getTokenStandardAndDetailsByChain: jest.fn(),
}));

jest.mock('../../hooks/useFourByte', () => ({
  useFourByte: jest.fn(),
}));

jest.mock('../../hooks/useDecodedTransactionData', () => ({
  useDecodedTransactionData: jest.fn(),
}));

jest.mock('../../../../../hooks/useApprovalResets', () => ({
  useApprovalResets: jest.fn(),
}));

jest.mock(
  '../../../../../../../components/app/alert-system/contexts/alertMetricsContext',
  () => ({
    useAlertMetrics: () => ({
      trackAlertMetrics: jest.fn(),
    }),
  }),
);

const FUNCTION_NAME_MOCK = 'TestFunction';

const BATCH_TRANSACTION_PARAMS_MOCK: BatchTransactionParams = {
  data: '0x12345',
  to: '0x1234567890123456789012345678901234567890',
  value: '0x5',
};

function render({
  nestedTransactions,
}: {
  nestedTransactions?: BatchTransactionParams[];
}) {
  const store = configureStore(
    getMockConfirmStateForTransaction(
      genUnapprovedContractInteractionConfirmation({
        nestedTransactions,
      }),
    ),
  );

  return renderWithConfirmContextProvider(<NestedTransactionData />, store);
}

describe('NestedTransaction', () => {
  const useFourByteMock = jest.mocked(useFourByte);
  const useDecodedTransactionDataMock = jest.mocked(useDecodedTransactionData);

  beforeEach(() => {
    jest.resetAllMocks();

    useFourByteMock.mockReturnValue(undefined);
    useDecodedTransactionDataMock.mockReturnValue(RESULT_IDLE);
    jest.mocked(useApprovalResets).mockReturnValue({
      isApplied: false,
      resets: [],
      pending: false,
    });
  });

  it('renders label as transaction index', () => {
    const { getByText } = render({
      nestedTransactions: [BATCH_TRANSACTION_PARAMS_MOCK],
    });

    expect(getByText('Transaction 1')).toBeInTheDocument();
  });

  it('renders label as function name', () => {
    useFourByteMock.mockReturnValue({ name: FUNCTION_NAME_MOCK });

    const { getByText } = render({
      nestedTransactions: [BATCH_TRANSACTION_PARAMS_MOCK],
    });

    expect(getByText(FUNCTION_NAME_MOCK)).toBeInTheDocument();
  });

  it('renders recipient', () => {
    const { getByText } = render({
      nestedTransactions: [BATCH_TRANSACTION_PARAMS_MOCK],
    });

    expect(
      getByText(BATCH_TRANSACTION_PARAMS_MOCK.to as string),
    ).toBeInTheDocument();
    expect(getByText(messages.amount.message)).toBeInTheDocument();
    expect(getByText('<0.000001')).toBeInTheDocument();
    expect(getByText('GoerliETH')).toBeInTheDocument();
  });

  for (const value of ['0x0', '0x00', '0x'] as const) {
    it(`does not render amount when value is ${value}`, () => {
      const { queryByText } = render({
        nestedTransactions: [{ ...BATCH_TRANSACTION_PARAMS_MOCK, value }],
      });

      expect(queryByText(messages.amount.message)).not.toBeInTheDocument();
    });
  }

  it('renders transaction data', () => {
    const { getByText } = render({
      nestedTransactions: [BATCH_TRANSACTION_PARAMS_MOCK],
    });

    expect(
      getByText(BATCH_TRANSACTION_PARAMS_MOCK.data as string),
    ).toBeInTheDocument();
  });

  it('renders multiple nested transactions', () => {
    const { getByText } = render({
      nestedTransactions: [
        BATCH_TRANSACTION_PARAMS_MOCK,
        BATCH_TRANSACTION_PARAMS_MOCK,
      ],
    });

    expect(getByText('Transaction 1')).toBeInTheDocument();
    expect(getByText('Transaction 2')).toBeInTheDocument();
  });

  it('renders nested approvals', async () => {
    (getTokenStandardAndDetailsByChain as jest.Mock).mockResolvedValue({
      decimals: 6,
      symbol: 'ETH',
      standard: 'ERC20',
      amountOrTokenId: '10000000',
    });
    useDecodedTransactionDataMock.mockReturnValue({
      pending: false as const,
      value: {
        data: [{ name: 'approve' } as DecodedTransactionDataMethod],
        source: '' as DecodedTransactionDataSource,
      },
    } as unknown as AsyncResult<DecodedTransactionDataResponse>);

    const container = render({
      nestedTransactions: [
        {
          data: '0x095ea7b30000000000000000000000001231deb6f5749ef6ce6943a275a1d3e7486f4eae000000000000000000000000000000000000000000000000000009184e72a000',
          to: '0x1234567890123456789012345678901234567890',
        },
      ],
    });

    const { getByText } = container;

    await waitFor(() => {
      expect(getByText('approve')).toBeInTheDocument();
      expect(getByText(messages.spender.message)).toBeInTheDocument();
      expect(getByText(messages.amount.message)).toBeInTheDocument();
      expect(getByText('10000000 ETH')).toBeInTheDocument();
    });
  });

  it('does not render if no nested transactions', () => {
    const { container } = render({});
    expect(container).toBeEmptyDOMElement();
  });

  describe('approval resets', () => {
    const RESET_MOCK: ApprovalReset = {
      data: '0x095ea7b3',
      kind: 'erc20',
      nestedTransactionIndex: 0,
      spender: '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae',
      to: '0x1234567890123456789012345678901234567890',
      tokenAddress: '0x1234567890123456789012345678901234567890',
    };

    beforeEach(() => {
      jest.mocked(getTokenStandardAndDetailsByChain).mockResolvedValue({
        symbol: 'USDC',
      } as never);
    });

    it('renders a revoke row per reset after the nested transactions when applied', async () => {
      jest.mocked(useApprovalResets).mockReturnValue({
        isApplied: true,
        resets: [
          RESET_MOCK,
          { ...RESET_MOCK, nestedTransactionIndex: 1, kind: 'approvalForAll' },
        ],
        pending: false,
      });

      const { getAllByTestId, getByText, findAllByText } = render({
        nestedTransactions: [BATCH_TRANSACTION_PARAMS_MOCK],
      });

      await findAllByText('Revoke USDC');

      const resetRows = getAllByTestId('approval-reset-row');
      expect(resetRows).toHaveLength(2);

      const nestedRow = getByText('Transaction 1');
      expect(nestedRow.compareDocumentPosition(resetRows[0])).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(resetRows[0].compareDocumentPosition(resetRows[1])).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });

    it('does not render revoke rows when not applied', () => {
      jest.mocked(useApprovalResets).mockReturnValue({
        isApplied: false,
        resets: [RESET_MOCK],
        pending: false,
      });

      const { queryAllByTestId } = render({
        nestedTransactions: [BATCH_TRANSACTION_PARAMS_MOCK],
      });

      expect(queryAllByTestId('approval-reset-row')).toHaveLength(0);
    });
  });

  it('does not render if quoted swap is selected', () => {
    jest.spyOn(DappSwapContextModule, 'useDappSwapContext').mockReturnValue({
      isQuotedSwapDisplayedInInfo: true,
    } as unknown as ReturnType<
      typeof DappSwapContextModule.useDappSwapContext
    >);

    const { queryByText } = render({
      nestedTransactions: [
        BATCH_TRANSACTION_PARAMS_MOCK,
        BATCH_TRANSACTION_PARAMS_MOCK,
      ],
    });

    expect(queryByText('Transaction 1')).not.toBeInTheDocument();
  });
});
