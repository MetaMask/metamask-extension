/* eslint-disable @typescript-eslint/naming-convention */
import {
  TransactionContainerType,
  TransactionControllerEstimateGasAction,
  TransactionControllerGetStateAction,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { AssetsContractControllerGetTokenStandardAndDetailsAction } from '@metamask/assets-controllers';
import { cloneDeep } from 'lodash';
import {
  MOCK_ANY_NAMESPACE,
  Messenger,
  MockAnyNamespace,
} from '@metamask/messenger';
import { RemoteFeatureFlagControllerGetStateAction } from '@metamask/remote-feature-flag-controller';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import { applyTransactionContainers } from './util';
import { enforceSimulations } from './enforced-simulations';

jest.mock('./enforced-simulations');

const TRANSACTION_ID_MOCK = '123-456';
const ESTIMATE_GAS_MOCK = '0x456' as const;
const NEW_DATA_MOCK = '0x789' as const;

const TRANSACTION_META_MOCK = {
  id: TRANSACTION_ID_MOCK,
  txParams: {},
} as TransactionMeta;

describe('Container Utils', () => {
  const enforceSimulationsMock = jest.mocked(enforceSimulations);
  const estimateGasMock = jest.fn();
  const getTransactionControllerStateMock = jest.fn();
  let messenger: TransactionControllerInitMessenger;

  beforeEach(() => {
    jest.resetAllMocks();

    estimateGasMock.mockResolvedValue({
      gas: ESTIMATE_GAS_MOCK,
      simulationFails: undefined,
    });

    const baseMessenger = new Messenger<
      MockAnyNamespace,
      | TransactionControllerEstimateGasAction
      | TransactionControllerGetStateAction,
      never
    >({
      namespace: MOCK_ANY_NAMESPACE,
    });

    baseMessenger.registerActionHandler(
      'TransactionController:estimateGas',
      estimateGasMock,
    );

    baseMessenger.registerActionHandler(
      'TransactionController:getState',
      getTransactionControllerStateMock,
    );

    messenger = new Messenger<
      'TransactionControllerInitMessenger',
      | TransactionControllerEstimateGasAction
      | TransactionControllerGetStateAction,
      never,
      typeof baseMessenger
    >({
      namespace: 'TransactionControllerInitMessenger',
      parent: baseMessenger,
    });
    baseMessenger.delegate({
      messenger,
      actions: [
        'TransactionController:estimateGas',
        'TransactionController:getState',
      ],
    });

    enforceSimulationsMock.mockResolvedValue({
      slippage: 10,
      updateTransaction: (tx) => {
        tx.txParams.data = NEW_DATA_MOCK;
      },
    });

    getTransactionControllerStateMock.mockReturnValue({
      transactions: [],
    });
  });

  describe('applyTransactionContainers', () => {
    it('enforces simulations if container type includes EnforcedSimulations', async () => {
      const { updateTransaction } = await applyTransactionContainers({
        isApproved: true,
        messenger,
        transactionMeta: TRANSACTION_META_MOCK,
        types: [TransactionContainerType.EnforcedSimulations],
      });

      const transactionToUpdate = cloneDeep(TRANSACTION_META_MOCK);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.txParams.data).toBe(NEW_DATA_MOCK);
    });

    it('updates gas from a successful preview estimate', async () => {
      const { updateTransaction } = await applyTransactionContainers({
        isApproved: false,
        messenger,
        transactionMeta: TRANSACTION_META_MOCK,
        types: [TransactionContainerType.EnforcedSimulations],
      });

      const transactionToUpdate = cloneDeep(TRANSACTION_META_MOCK);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.txParams.gas).toBe(ESTIMATE_GAS_MOCK);
      expect(estimateGasMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: NEW_DATA_MOCK }),
        undefined,
        { ignoreDelegationSignatures: true },
      );
    });

    it('rejects preview when the estimate uses a failure fallback', async () => {
      estimateGasMock.mockResolvedValue({
        gas: '0x29b92700',
        simulationFails: {
          reason: 'No simulated gas returned',
          debug: { blockGasLimit: '0x77359400' },
        },
      });

      const transactionMeta = {
        ...TRANSACTION_META_MOCK,
        txParams: { gas: '0x29b92700' },
        txParamsOriginal: { gas: '0x554af' },
      } as TransactionMeta;

      await expect(
        applyTransactionContainers({
          isApproved: false,
          messenger,
          transactionMeta,
          types: [TransactionContainerType.EnforcedSimulations],
        }),
      ).rejects.toThrow(
        'Failed to estimate gas for transaction containers: No simulated gas returned',
      );
    });

    it('re-estimates gas with the real signature when approved', async () => {
      const transactionMeta = {
        ...TRANSACTION_META_MOCK,
        txParams: { gas: '0x123', gasLimit: '0x123' },
      } as TransactionMeta;

      const { updateTransaction } = await applyTransactionContainers({
        isApproved: true,
        messenger,
        transactionMeta,
        types: [TransactionContainerType.EnforcedSimulations],
      });

      const transactionToUpdate = cloneDeep(transactionMeta);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.txParams.gas).toBe(ESTIMATE_GAS_MOCK);
      expect(transactionToUpdate.txParams.gasLimit).toBe(ESTIMATE_GAS_MOCK);
      expect(estimateGasMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: NEW_DATA_MOCK }),
        undefined,
      );
      expect(estimateGasMock.mock.calls[0][0]).not.toHaveProperty('gas');
      expect(estimateGasMock.mock.calls[0][0]).not.toHaveProperty('gasLimit');
    });

    it('preserves the original gas when the real-signature estimate fails', async () => {
      estimateGasMock.mockResolvedValue({
        gas: '0x29b92700',
        simulationFails: {
          reason: 'Failed to estimate signed wrapped transaction',
          debug: { blockGasLimit: '0x77359400' },
        },
      });

      const { updateTransaction } = await applyTransactionContainers({
        isApproved: true,
        messenger,
        transactionMeta: TRANSACTION_META_MOCK,
        types: [TransactionContainerType.EnforcedSimulations],
      });

      const transactionToUpdate = cloneDeep(TRANSACTION_META_MOCK);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.containerTypes).toStrictEqual([
        TransactionContainerType.EnforcedSimulations,
      ]);
    });

    it('preserves the original gas without re-estimating if no containers are applied', async () => {
      const transactionMeta = {
        ...TRANSACTION_META_MOCK,
        txParams: { gas: '0x5208' },
      } as TransactionMeta;

      const { updateTransaction } = await applyTransactionContainers({
        isApproved: false,
        messenger,
        transactionMeta,
        types: [],
      });

      const transactionToUpdate = cloneDeep(transactionMeta);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.txParams.gas).toBe('0x5208');
      expect(estimateGasMock).not.toHaveBeenCalled();
      expect(enforceSimulationsMock).not.toHaveBeenCalled();
    });

    it('restores the original parameters and gas when containers are removed', async () => {
      const transactionMeta = {
        ...TRANSACTION_META_MOCK,
        containerTypes: [TransactionContainerType.EnforcedSimulations],
        txParams: {
          data: NEW_DATA_MOCK,
          gas: '0x30000',
          to: '0xdelegationManager',
          value: '0x0',
        },
        txParamsOriginal: {
          data: '0xabc',
          gas: '0x20000',
          to: '0xdapp',
          value: '0x1',
        },
      } as TransactionMeta;

      const { updateTransaction } = await applyTransactionContainers({
        isApproved: false,
        messenger,
        transactionMeta,
        types: [],
      });

      const transactionToUpdate = cloneDeep(transactionMeta);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.containerTypes).toStrictEqual([]);
      expect(transactionToUpdate.txParams).toStrictEqual(
        expect.objectContaining({
          data: '0xabc',
          gas: '0x20000',
          to: '0xdapp',
          value: '0x1',
        }),
      );
      expect(estimateGasMock).not.toHaveBeenCalled();
    });

    it('preserves the original gas and gas limit if approved without containers', async () => {
      const transactionMeta = {
        ...TRANSACTION_META_MOCK,
        txParams: { gas: '0x5208', gasLimit: '0x5208' },
      } as TransactionMeta;

      const { updateTransaction } = await applyTransactionContainers({
        isApproved: true,
        messenger,
        transactionMeta,
        types: [],
      });

      const transactionToUpdate = cloneDeep(transactionMeta);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.txParams.gas).toBe('0x5208');
      expect(transactionToUpdate.txParams.gasLimit).toBe('0x5208');
      expect(estimateGasMock).not.toHaveBeenCalled();
    });

    it('updates container types', async () => {
      const { updateTransaction } = await applyTransactionContainers({
        isApproved: false,
        messenger,
        transactionMeta: TRANSACTION_META_MOCK,
        types: [TransactionContainerType.EnforcedSimulations],
      });

      const transactionToUpdate = cloneDeep(TRANSACTION_META_MOCK);
      updateTransaction(transactionToUpdate);

      expect(transactionToUpdate.containerTypes).toStrictEqual([
        TransactionContainerType.EnforcedSimulations,
      ]);
    });

    describe('with RevokeApproval', () => {
      const APPROVE_TOKEN_MOCK = '0x1111111111111111111111111111111111111111';
      const APPROVE_SPENDER_MOCK = '0x3333333333333333333333333333333333333333';
      const REVOKE_TRANSACTION_META_MOCK = {
        ...TRANSACTION_META_MOCK,
        networkClientId: 'mainnet',
        nestedTransactions: [
          {
            data: `0x095ea7b3${APPROVE_SPENDER_MOCK.slice(2).padStart(64, '0')}${'0'.repeat(63)}1`,
            to: APPROVE_TOKEN_MOCK,
          },
        ],
        simulationData: {
          tokenBalanceChanges: [
            {
              address: APPROVE_TOKEN_MOCK,
              difference: '0x1',
              isDecrease: true,
              newBalance: '0x0',
              previousBalance: '0x1',
              standard: 'erc20',
            },
          ],
        },
      } as unknown as TransactionMeta;

      let revokeMessenger: TransactionControllerInitMessenger;
      let flagStateMock: jest.Mock;
      let getTokenStandardAndDetailsMock: jest.Mock;

      afterEach(() => {
        delete process.env.REVOKE_APPROVALS;
      });

      beforeEach(() => {
        process.env.REVOKE_APPROVALS = 'true';
        flagStateMock = jest.fn().mockReturnValue({
          remoteFeatureFlags: {
            confirmations_revoke_approvals: { enabled: true },
          },
        });
        getTokenStandardAndDetailsMock = jest
          .fn()
          .mockResolvedValue({ standard: 'ERC20' });

        const rootMessenger = new Messenger<
          MockAnyNamespace,
          | TransactionControllerEstimateGasAction
          | TransactionControllerGetStateAction
          | AssetsContractControllerGetTokenStandardAndDetailsAction
          | RemoteFeatureFlagControllerGetStateAction,
          never
        >({
          namespace: MOCK_ANY_NAMESPACE,
        });

        rootMessenger.registerActionHandler(
          'TransactionController:estimateGas',
          estimateGasMock,
        );
        rootMessenger.registerActionHandler(
          'RemoteFeatureFlagController:getState',
          flagStateMock,
        );
        rootMessenger.registerActionHandler(
          'AssetsContractController:getTokenStandardAndDetails',
          getTokenStandardAndDetailsMock,
        );

        revokeMessenger = new Messenger<
          'TransactionControllerInitMessenger',
          | TransactionControllerEstimateGasAction
          | AssetsContractControllerGetTokenStandardAndDetailsAction
          | RemoteFeatureFlagControllerGetStateAction,
          never,
          typeof rootMessenger
        >({
          namespace: 'TransactionControllerInitMessenger',
          parent: rootMessenger,
        }) as unknown as TransactionControllerInitMessenger;
        rootMessenger.delegate({
          messenger: revokeMessenger,
          actions: [
            'AssetsContractController:getTokenStandardAndDetails',
            'RemoteFeatureFlagController:getState',
            'TransactionController:estimateGas',
          ],
        });
      });

      it('applies resets before enforcing simulations, after the original calls', async () => {
        await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: REVOKE_TRANSACTION_META_MOCK,
          types: [
            TransactionContainerType.RevokeApproval,
            TransactionContainerType.EnforcedSimulations,
          ],
        });

        const enforcedMetadata = enforceSimulationsMock.mock.calls[0][0]
          .transactionMeta as TransactionMeta;
        expect(enforcedMetadata.nestedTransactions).toStrictEqual([
          REVOKE_TRANSACTION_META_MOCK.nestedTransactions?.[0],
          {
            data: expect.stringMatching(/^0x095ea7b3/u),
            to: APPROVE_TOKEN_MOCK,
            value: '0x0',
          },
        ]);
        expect(enforcedMetadata.nestedTransactions?.[1].data).toMatch(
          /0{64}$/u,
        );
      });

      it('applies RevokeApproval even when listed after EnforcedSimulations', async () => {
        await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: REVOKE_TRANSACTION_META_MOCK,
          types: [
            TransactionContainerType.EnforcedSimulations,
            TransactionContainerType.RevokeApproval,
          ],
        });

        const enforcedMetadata = enforceSimulationsMock.mock.calls[0][0]
          .transactionMeta as TransactionMeta;
        expect(enforcedMetadata.nestedTransactions).toHaveLength(2);
      });

      it('does not write the resets back to the stored transaction', async () => {
        const storedMeta = cloneDeep(REVOKE_TRANSACTION_META_MOCK);

        const { updateTransaction } = await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: storedMeta,
          types: [
            TransactionContainerType.RevokeApproval,
            TransactionContainerType.EnforcedSimulations,
          ],
        });

        updateTransaction(storedMeta);

        expect(storedMeta.nestedTransactions).toHaveLength(1);
      });

      it('skips RevokeApproval without EnforcedSimulations', async () => {
        const { updateTransaction } = await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: REVOKE_TRANSACTION_META_MOCK,
          types: [TransactionContainerType.RevokeApproval],
        });

        const transactionToUpdate = cloneDeep(REVOKE_TRANSACTION_META_MOCK);
        updateTransaction(transactionToUpdate);

        expect(enforceSimulationsMock).not.toHaveBeenCalled();
        expect(getTokenStandardAndDetailsMock).not.toHaveBeenCalled();
        expect(transactionToUpdate.nestedTransactions).toHaveLength(1);
        expect(transactionToUpdate.containerTypes).toStrictEqual([
          TransactionContainerType.RevokeApproval,
        ]);
      });

      it('returns the number of resets applied', async () => {
        const result = await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: REVOKE_TRANSACTION_META_MOCK,
          types: [
            TransactionContainerType.RevokeApproval,
            TransactionContainerType.EnforcedSimulations,
          ],
        });

        expect(result.revokeApprovalCount).toBe(1);
      });

      it('returns no revoke count when RevokeApproval is skipped', async () => {
        const result = await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: REVOKE_TRANSACTION_META_MOCK,
          types: [TransactionContainerType.RevokeApproval],
        });

        expect(result.revokeApprovalCount).toBeUndefined();
      });

      it('returns a zero revoke count when the flag is disabled', async () => {
        flagStateMock.mockReturnValue({
          remoteFeatureFlags: {
            confirmations_revoke_approvals: { enabled: false },
          },
        });

        const result = await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: REVOKE_TRANSACTION_META_MOCK,
          types: [
            TransactionContainerType.RevokeApproval,
            TransactionContainerType.EnforcedSimulations,
          ],
        });

        expect(result.revokeApprovalCount).toBe(0);
      });

      it('does not add resets when the flag is disabled', async () => {
        flagStateMock.mockReturnValue({
          remoteFeatureFlags: {
            confirmations_revoke_approvals: { enabled: false },
          },
        });

        await applyTransactionContainers({
          isApproved: false,
          messenger: revokeMessenger,
          transactionMeta: REVOKE_TRANSACTION_META_MOCK,
          types: [
            TransactionContainerType.RevokeApproval,
            TransactionContainerType.EnforcedSimulations,
          ],
        });

        const enforcedMetadata = enforceSimulationsMock.mock.calls[0][0]
          .transactionMeta as TransactionMeta;
        expect(enforcedMetadata.nestedTransactions).toHaveLength(1);
        expect(getTokenStandardAndDetailsMock).not.toHaveBeenCalled();
      });
    });
  });
});
