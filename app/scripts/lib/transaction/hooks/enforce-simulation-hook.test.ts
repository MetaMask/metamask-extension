import {
  TransactionContainerType,
  TransactionMeta,
  TransactionStatus,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import {
  MOCK_ANY_NAMESPACE,
  Messenger,
  MockAnyNamespace,
} from '@metamask/messenger';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import { applyTransactionContainers } from '../containers/util';
import { EnforceSimulationHook } from './enforce-simulation-hook';

jest.mock('../containers/util');

const BALANCE_CHANGE_MOCK = {
  difference: '0x1' as Hex,
  isDecrease: true,
  previousBalance: '0x1' as Hex,
  newBalance: '0x0' as Hex,
};

const TRANSACTION_META_MOCK: TransactionMeta = {
  chainId: '0x1',
  delegationAddress: '0x234567890abcdef1234567890abcdef12345678',
  id: '123-456',
  networkClientId: 'mainnet',
  origin: 'test.com',
  simulationData: {
    nativeBalanceChange: BALANCE_CHANGE_MOCK,
    tokenBalanceChanges: [],
  },
  status: TransactionStatus.unapproved,
  time: 123,
  txParams: {
    from: '0x01234567890abcdef1234567890abcdef1234567',
    to: '0x1234567890abcdef1234567890abcdef12345678',
  },
  txParamsOriginal: {
    from: '0x01234567890abcdef1234567890abcdef1234567',
    to: '0x1234567890abcdef1234567890abcdef12345678',
  },
};

describe('EnforceSimulationHook', () => {
  let messenger: TransactionControllerInitMessenger;
  const canEnforceMock = jest.fn();

  const applyTransactionContainersMock = jest.mocked(
    applyTransactionContainers,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    canEnforceMock.mockReturnValue(true);

    applyTransactionContainersMock.mockResolvedValue({
      updateTransaction: jest.fn(),
    });

    const baseMessenger = new Messenger<MockAnyNamespace, never, never>({
      namespace: MOCK_ANY_NAMESPACE,
    });

    messenger = new Messenger<
      'TransactionControllerInitMessenger',
      never,
      never,
      typeof baseMessenger
    >({
      namespace: 'TransactionControllerInitMessenger',
      parent: baseMessenger,
    });
  });

  it('applies containers with isApproved at beforeSign', async () => {
    const updateTransactionMock = jest.fn();

    applyTransactionContainersMock.mockResolvedValue({
      enforcedSimulationsSlippage: 2.5,
      updateTransaction: updateTransactionMock,
    });

    const hook = new EnforceSimulationHook({
      messenger,
      canEnforce: canEnforceMock,
    }).getBeforeSignHook();

    const { updateTransaction } =
      (await hook({
        transactionMeta: {
          ...TRANSACTION_META_MOCK,
          containerTypes: [TransactionContainerType.EnforcedSimulations],
        },
      })) ?? {};

    expect(updateTransaction).toBe(updateTransactionMock);

    expect(applyTransactionContainersMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isApproved: true,
      }),
    );
  });

  describe('fails closed if enforced simulations is enabled and', () => {
    it('transaction is no longer enforceable', async () => {
      canEnforceMock.mockReturnValue(false);

      const hook = new EnforceSimulationHook({
        messenger,
        canEnforce: canEnforceMock,
      }).getBeforeSignHook();

      await expect(
        hook({
          transactionMeta: {
            ...TRANSACTION_META_MOCK,
            containerTypes: [TransactionContainerType.EnforcedSimulations],
          },
        }),
      ).rejects.toThrow('Transaction is not eligible for enforced simulations');

      expect(applyTransactionContainersMock).not.toHaveBeenCalled();
    });

    it('original transaction parameters are missing', async () => {
      const hook = new EnforceSimulationHook({
        messenger,
        canEnforce: canEnforceMock,
      }).getBeforeSignHook();

      await expect(
        hook({
          transactionMeta: {
            ...TRANSACTION_META_MOCK,
            containerTypes: [TransactionContainerType.EnforcedSimulations],
            txParamsOriginal: undefined,
          },
        }),
      ).rejects.toThrow('Original transaction parameters not found');

      expect(applyTransactionContainersMock).not.toHaveBeenCalled();
    });
  });

  describe('does nothing if', () => {
    it('no container types set', async () => {
      canEnforceMock.mockReturnValue(false);

      const hook = new EnforceSimulationHook({
        messenger,
        canEnforce: canEnforceMock,
      }).getBeforeSignHook();

      const result = await hook({
        transactionMeta: TRANSACTION_META_MOCK,
      });

      expect(canEnforceMock).not.toHaveBeenCalled();
      expect(applyTransactionContainersMock).not.toHaveBeenCalled();
      expect(result).toEqual({});
    });

    it('container types exist but enforced simulations not included', async () => {
      canEnforceMock.mockReturnValue(false);

      const hook = new EnforceSimulationHook({
        messenger,
        canEnforce: canEnforceMock,
      }).getBeforeSignHook();

      const result = await hook({
        transactionMeta: {
          ...TRANSACTION_META_MOCK,
          containerTypes: [],
        },
      });

      expect(canEnforceMock).not.toHaveBeenCalled();
      expect(applyTransactionContainersMock).not.toHaveBeenCalled();
      expect(result).toEqual({});
    });
  });
});
