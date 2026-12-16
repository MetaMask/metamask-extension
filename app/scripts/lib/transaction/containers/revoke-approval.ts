import { TransactionMeta } from '@metamask/transaction-controller';
import { createProjectLogger } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import {
  ApprovalReset,
  getApprovalResets,
  getIsRevokeApprovalsAllowedForOrigin,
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

  if (
    !getIsRevokeApprovalsAllowedForOrigin(
      remoteFeatureFlagState,
      transactionMeta.origin,
    )
  ) {
    log('Skipping - ignored origin', { origin: transactionMeta.origin });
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
