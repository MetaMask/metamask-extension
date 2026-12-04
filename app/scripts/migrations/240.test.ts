import { it as jestIt } from '@jest/globals';
import { cloneDeep } from 'lodash';
import { captureException } from '../../../shared/lib/sentry';
import { migrate, version } from './240';

jest.mock('../../../shared/lib/sentry', () => ({
  captureException: jest.fn(),
}));

const mockedCaptureException = jest.mocked(captureException);

type VersionedData = {
  meta: { version: number };
  data: Record<string, unknown>;
};

const createState = (data: Record<string, unknown>): VersionedData => ({
  meta: { version: version - 1 },
  data,
});

const validTransaction = { id: 'valid', chainId: '0x1', status: 'confirmed' };
const legacyTransactionWithTxParamsChainId = {
  id: 'legacy-with-tx-params-chain-id',
  metamaskNetworkId: '1',
  status: 'failed',
  txParams: { chainId: '0x1' },
};
const legacyTransactionWithoutChainId = {
  id: 'legacy-without-chain-id',
  metamaskNetworkId: '1',
  status: 'dropped',
  txParams: {},
};

describe(`migration #${version}`, () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  jestIt('updates the version metadata', async () => {
    const state = createState({});

    await migrate(state, new Set());

    expect(state.meta.version).toBe(version);
  });

  jestIt('removes transactions without a hex top-level chainId', async () => {
    const state = createState({
      TransactionController: {
        transactions: [
          legacyTransactionWithTxParamsChainId,
          validTransaction,
          legacyTransactionWithoutChainId,
        ],
        otherProperty: 'preserved',
      },
      OtherController: { preserved: true },
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(state.data).toStrictEqual({
      TransactionController: {
        transactions: [validTransaction],
        otherProperty: 'preserved',
      },
      OtherController: { preserved: true },
    });
    expect(changedKeys).toStrictEqual(new Set(['TransactionController']));
  });

  jestIt('removes transactions whose chainId is not a hex string', async () => {
    const state = createState({
      TransactionController: {
        transactions: [
          { id: 'decimal', chainId: '1' },
          { id: 'number', chainId: 1 },
          { id: 'null', chainId: null },
          'not-an-object',
          validTransaction,
        ],
      },
    });
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(state.data.TransactionController).toStrictEqual({
      transactions: [validTransaction],
    });
    expect(changedKeys).toStrictEqual(new Set(['TransactionController']));
  });

  jestIt(
    'does not change state when every transaction has a hex chainId',
    async () => {
      const state = createState({
        TransactionController: { transactions: [validTransaction] },
      });
      const originalData = cloneDeep(state.data);
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(state.data).toStrictEqual(originalData);
      expect(changedKeys.size).toBe(0);
    },
  );

  jestIt.each([
    ['TransactionController is missing', {}],
    ['transactions is missing', { TransactionController: {} }],
    [
      'transactions is not an array',
      { TransactionController: { transactions: {} } },
    ],
  ])('does nothing when %s', async (_description, data) => {
    const state = createState(data);
    const originalData = cloneDeep(state.data);
    const changedKeys = new Set<string>();

    await migrate(state, changedKeys);

    expect(state.data).toStrictEqual(originalData);
    expect(changedKeys.size).toBe(0);
    expect(mockedCaptureException).not.toHaveBeenCalled();
  });

  jestIt(
    'reports to Sentry when TransactionController is not an object',
    async () => {
      const state = createState({ TransactionController: 'invalid' });
      const changedKeys = new Set<string>();

      await migrate(state, changedKeys);

      expect(state.data).toStrictEqual({ TransactionController: 'invalid' });
      expect(changedKeys.size).toBe(0);
      expect(mockedCaptureException).toHaveBeenCalledWith(
        new Error(
          `Migration ${version}: Invalid TransactionController state: 'string'`,
        ),
      );
    },
  );
});
