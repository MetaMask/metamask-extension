import { act } from '@testing-library/react';
import {
  BatchTransactionParams,
  SimulationData,
  SimulationTokenStandard,
  TransactionContainerType,
} from '@metamask/transaction-controller';
import { renderHookWithConfirmContextProvider } from '../../../../test/lib/confirmations/render-helpers';
import { getMockConfirmStateForTransaction } from '../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../test/data/confirmations/contract-interaction';
import { getTokenStandardAndDetailsByChain } from '../../../store/actions';
import { useApprovalResets } from './useApprovalResets';

jest.mock('../../../store/actions', () => ({
  getTokenStandardAndDetailsByChain: jest.fn(),
}));

const TOKEN_ADDRESS_MOCK = '0x1111111111111111111111111111111111111111';
const SPENDER_MOCK = '0x3333333333333333333333333333333333333333';
const CHAIN_ID_MOCK = '0x1';

const NESTED_TRANSACTIONS_MOCK: BatchTransactionParams[] = [
  {
    data: `0x095ea7b3${SPENDER_MOCK.slice(2).padStart(64, '0')}${'0'.repeat(63)}1`,
    to: TOKEN_ADDRESS_MOCK,
  },
];

const SIMULATION_DATA_MOCK: SimulationData = {
  tokenBalanceChanges: [
    {
      address: TOKEN_ADDRESS_MOCK,
      difference: '0x1',
      isDecrease: true,
      newBalance: '0x0',
      previousBalance: '0x1',
      standard: SimulationTokenStandard.erc20,
    },
  ],
};

function render({
  containerTypes,
  simulationData = SIMULATION_DATA_MOCK,
}: {
  containerTypes?: TransactionContainerType[];
  simulationData?: typeof SIMULATION_DATA_MOCK;
} = {}) {
  const transaction = genUnapprovedContractInteractionConfirmation({
    chainId: CHAIN_ID_MOCK,
    containerTypes,
    nestedTransactions: NESTED_TRANSACTIONS_MOCK,
    simulationData,
  });

  const state = getMockConfirmStateForTransaction(transaction);

  return renderHookWithConfirmContextProvider(useApprovalResets, state);
}

async function renderAndSettle(
  ...args: Parameters<typeof render>
): Promise<ReturnType<typeof render>> {
  let rendered: ReturnType<typeof render> | undefined;

  await act(async () => {
    rendered = render(...args);
  });

  return rendered as ReturnType<typeof render>;
}

describe('useApprovalResets', () => {
  const getTokenStandardAndDetailsByChainMock = jest.mocked(
    getTokenStandardAndDetailsByChain,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    getTokenStandardAndDetailsByChainMock.mockResolvedValue({
      standard: 'ERC20',
    } as never);
  });

  it('is not applied and does not look up tokens without RevokeApproval', async () => {
    const { result } = await renderAndSettle({
      containerTypes: [TransactionContainerType.EnforcedSimulations],
    });

    expect(result.current).toStrictEqual({
      isApplied: false,
      resets: [],
      pending: false,
    });
    expect(getTokenStandardAndDetailsByChainMock).not.toHaveBeenCalled();
  });

  it('is not applied without EnforcedSimulations', async () => {
    const { result } = await renderAndSettle({
      containerTypes: [TransactionContainerType.RevokeApproval],
    });

    expect(result.current).toStrictEqual({
      isApplied: false,
      resets: [],
      pending: false,
    });
    expect(getTokenStandardAndDetailsByChainMock).not.toHaveBeenCalled();
  });

  it('is not applied when no container types are set', async () => {
    const { result } = await renderAndSettle({ containerTypes: undefined });

    expect(result.current).toStrictEqual({
      isApplied: false,
      resets: [],
      pending: false,
    });
    expect(getTokenStandardAndDetailsByChainMock).not.toHaveBeenCalled();
  });

  it('is pending while the reset lookup is in flight', async () => {
    let resolveLookup: (value: never) => void = () => undefined;
    getTokenStandardAndDetailsByChainMock.mockReturnValue(
      new Promise((resolve) => {
        resolveLookup = resolve;
      }),
    );

    const { result } = render({
      containerTypes: [
        TransactionContainerType.EnforcedSimulations,
        TransactionContainerType.RevokeApproval,
      ],
    });

    expect(result.current.pending).toBe(true);
    expect(result.current.isApplied).toBe(false);
    expect(result.current.resets).toStrictEqual([]);

    await act(async () => {
      resolveLookup({ standard: 'ERC20' } as never);
    });
  });

  it('is applied with the resets once the lookup resolves', async () => {
    const { result } = await renderAndSettle({
      containerTypes: [
        TransactionContainerType.EnforcedSimulations,
        TransactionContainerType.RevokeApproval,
      ],
    });

    expect(result.current.pending).toBe(false);

    expect(result.current.isApplied).toBe(true);
    expect(result.current.resets).toHaveLength(1);
    expect(result.current.resets[0]).toMatchObject({
      kind: 'erc20',
      nestedTransactionIndex: 0,
      spender: SPENDER_MOCK,
      tokenAddress: TOKEN_ADDRESS_MOCK,
    });
  });

  it('looks up the token standard on the transaction chain', async () => {
    await renderAndSettle({
      containerTypes: [
        TransactionContainerType.EnforcedSimulations,
        TransactionContainerType.RevokeApproval,
      ],
    });

    expect(getTokenStandardAndDetailsByChainMock).toHaveBeenCalledWith(
      TOKEN_ADDRESS_MOCK,
      undefined,
      undefined,
      CHAIN_ID_MOCK,
    );
  });

  it('is not applied when the approved token is not spent', async () => {
    const { result } = await renderAndSettle({
      containerTypes: [
        TransactionContainerType.EnforcedSimulations,
        TransactionContainerType.RevokeApproval,
      ],
      simulationData: { tokenBalanceChanges: [] },
    });

    expect(result.current.pending).toBe(false);

    expect(result.current).toStrictEqual({
      isApplied: false,
      resets: [],
      pending: false,
    });
  });
});
