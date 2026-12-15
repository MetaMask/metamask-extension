import { TransactionMeta } from '@metamask/transaction-controller';
import { renderHookWithConfirmContextProvider } from '../../../../test/lib/confirmations/render-helpers';
import { getMockConfirmState } from '../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../test/data/confirmations/contract-interaction';
import { submitRequestToBackground } from '../../../store/background-connection';
import { useRefreshNonSelectedFromBalance } from './useRefreshNonSelectedFromBalance';

jest.mock('../../../store/background-connection', () => ({
  ...jest.requireActual('../../../store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));

const SELECTED_ACCOUNT_ID = 'selected-id';
const FROM_ACCOUNT_ID = 'from-id';
const SELECTED_ADDRESS = '0x6d404afe1a6a07aa3cbcbf9fd027671df628ebfc';
const FROM_ADDRESS = '0x494eda7e884673bb1eb1d3f9532a4d7f5a7ec919';
const CHAIN_ID_MOCK = '0x1';

const buildAccount = (id: string, address: string) => ({
  id,
  address,
  type: 'eip155:eoa',
  methods: [],
  options: {},
  metadata: { name: id, keyring: { type: 'HD Key Tree' } },
  scopes: ['eip155:0'],
});

const TRANSACTION_MOCK = {
  ...genUnapprovedContractInteractionConfirmation({ chainId: CHAIN_ID_MOCK }),
  id: '123-456',
  txParams: { from: FROM_ADDRESS, value: '0x0' },
} as TransactionMeta;

function buildState({
  from = FROM_ADDRESS,
  origin,
}: { from?: string; origin?: string } = {}) {
  const accounts = {
    [SELECTED_ACCOUNT_ID]: buildAccount(SELECTED_ACCOUNT_ID, SELECTED_ADDRESS),
    [FROM_ACCOUNT_ID]: buildAccount(FROM_ACCOUNT_ID, FROM_ADDRESS),
  };

  return getMockConfirmState({
    metamask: {
      pendingApprovals: {
        [TRANSACTION_MOCK.id]: { id: TRANSACTION_MOCK.id, type: 'transaction' },
      },
      transactions: [{ ...TRANSACTION_MOCK, txParams: { from }, origin }],
      internalAccounts: {
        accounts,
        selectedAccount: SELECTED_ACCOUNT_ID,
      },
      accountIdByAddress: {
        [SELECTED_ADDRESS]: SELECTED_ACCOUNT_ID,
        [FROM_ADDRESS]: FROM_ACCOUNT_ID,
      },
    },
  });
}

function runHook(stateOptions?: Parameters<typeof buildState>[0]) {
  return renderHookWithConfirmContextProvider(
    () => useRefreshNonSelectedFromBalance(),
    buildState(stateOptions),
  );
}

describe('useRefreshNonSelectedFromBalance', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(submitRequestToBackground).mockResolvedValue(undefined);
  });

  it('requests balances for a from account that is not selected', async () => {
    runHook();

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(submitRequestToBackground).toHaveBeenCalledWith('messengerCall', [
      'AssetsController:getAssets',
      [
        [expect.objectContaining({ id: FROM_ACCOUNT_ID })],
        {
          chainIds: ['eip155:1'],
          forceUpdate: true,
          dataTypes: ['balance'],
        },
      ],
    ]);
  });

  it('does not request balances when the from account is selected', async () => {
    runHook({ from: SELECTED_ADDRESS });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(submitRequestToBackground).not.toHaveBeenCalled();
  });

  it('does not request balances for MetaMask-initiated transactions', async () => {
    runHook({ origin: 'metamask' });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(submitRequestToBackground).not.toHaveBeenCalled();
  });

  it('does not request balances when the from address is not a known account', async () => {
    runHook({ from: '0x0000000000000000000000000000000000000001' });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(submitRequestToBackground).not.toHaveBeenCalled();
  });
});
