import { useMemo } from 'react';
import {
  TransactionContainerType,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import {
  ApprovalReset,
  getApprovalResets,
} from '../../../../shared/lib/transaction/revoke-approvals';
import { useConfirmContext } from '../context/confirm';
import { useAsyncResult } from '../../../hooks/useAsync';
import { getTokenStandardAndDetailsByChain } from '../../../store/actions';
import { useDeepMemo } from './useDeepMemo';

const EMPTY_RESETS: ApprovalReset[] = [];

export function useApprovalResets(): {
  isApplied: boolean;
  resets: ApprovalReset[];
  pending: boolean;
} {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { chainId, containerTypes, nestedTransactions, simulationData } =
    currentConfirmation ?? {};

  const isRevokeApplied = Boolean(
    containerTypes?.includes(TransactionContainerType.RevokeApproval) &&
    containerTypes.includes(TransactionContainerType.EnforcedSimulations),
  );

  const stableNestedTransactions = useDeepMemo(
    () => nestedTransactions,
    [nestedTransactions],
  );

  const stableSimulationData = useDeepMemo(
    () => simulationData,
    [simulationData],
  );

  const { value, pending } = useAsyncResult(async () => {
    if (!isRevokeApplied) {
      return EMPTY_RESETS;
    }

    return await getApprovalResets({
      nestedTransactions: stableNestedTransactions ?? [],
      simulationData: stableSimulationData,
      getTokenStandard: async (address: Hex) =>
        (
          await getTokenStandardAndDetailsByChain(
            address,
            undefined,
            undefined,
            chainId,
          )
        )?.standard,
    });
  }, [
    chainId,
    isRevokeApplied,
    stableNestedTransactions,
    stableSimulationData,
  ]);

  return useMemo(() => {
    if (!isRevokeApplied) {
      return { isApplied: false, resets: EMPTY_RESETS, pending: false };
    }

    const resets = value ?? EMPTY_RESETS;

    return {
      isApplied: resets.length > 0,
      resets,
      pending: pending ?? false,
    };
  }, [isRevokeApplied, pending, value]);
}
