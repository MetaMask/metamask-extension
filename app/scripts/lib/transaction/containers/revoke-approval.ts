import { TransactionMeta } from '@metamask/transaction-controller';
import { createProjectLogger, Hex } from '@metamask/utils';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import {
  ApprovalReset,
  getApprovalResets,
  getIsRevokeApprovalsEnabled,
} from '../../../../../shared/lib/transaction/revoke-approvals';

const log = createProjectLogger('revoke-approval');

export async function revokeApprovals({
  messenger,
  transactionMeta,
}: {
  messenger: TransactionControllerInitMessenger;
  transactionMeta: TransactionMeta;
}): Promise<{
  resets: ApprovalReset[];
  updateTransaction: (transaction: TransactionMeta) => void;
}> {
  const remoteFeatureFlagState = messenger.call(
    'RemoteFeatureFlagController:getState',
  );

  if (!getIsRevokeApprovalsEnabled(remoteFeatureFlagState)) {
    log('Skipping - feature flag disabled');
    return { resets: [], updateTransaction: () => undefined };
  }

  if (!isRevokeApprovalAllowed(transactionMeta)) {
    log('Skipping - not allowed for transaction');
    return { resets: [], updateTransaction: () => undefined };
  }

  const resets = await getApprovalResets({
    nestedTransactions: transactionMeta.nestedTransactions ?? [],
    simulationData: transactionMeta.simulationData,
    getTokenStandard: async (address: Hex) =>
      (
        await messenger.call(
          'AssetsContractController:getTokenStandardAndDetails',
          address,
          undefined,
          undefined,
          transactionMeta.networkClientId,
        )
      ).standard,
  });

  log('Built approval resets', { count: resets.length });

  return {
    resets,
    updateTransaction: (transaction: TransactionMeta) => {
      transaction.nestedTransactions = [
        ...(transaction.nestedTransactions ?? []),
        ...resets.map(({ data, to }) => ({ data, to, value: '0x0' as Hex })),
      ];
    },
  };
}

/**
 * Whether approvals may be revoked for the transaction.
 *
 * Every transaction is allowed for now. Some dapps legitimately keep an
 * approval after spending part of it, so this is where a dapp allowlist or a
 * trust signal check will go once one is chosen.
 *
 * @param _transactionMeta - The transaction metadata.
 * @returns Whether approvals may be revoked.
 */
function isRevokeApprovalAllowed(_transactionMeta: TransactionMeta): boolean {
  return true;
}
