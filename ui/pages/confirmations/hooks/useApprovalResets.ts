import { useEffect, useMemo, useState } from 'react';
import {
  TransactionContainerType,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import {
  ApprovalReset,
  getApprovalResets,
} from '../../../../shared/lib/transaction/revoke-approvals';
import { useConfirmContext } from '../context/confirm';
import { getTokenStandardAndDetailsByChain } from '../../../store/actions';
import { useDeepMemo } from './useDeepMemo';

const EMPTY_RESETS: ApprovalReset[] = [];

type ResetsRequest = {
  chainId?: Hex;
  nestedTransactions?: TransactionMeta['nestedTransactions'];
  simulationData?: TransactionMeta['simulationData'];
};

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

  const request = useMemo<ResetsRequest>(
    () => ({
      chainId,
      nestedTransactions: stableNestedTransactions,
      simulationData: stableSimulationData,
    }),
    [chainId, stableNestedTransactions, stableSimulationData],
  );

  const [result, setResult] = useState<{
    request: ResetsRequest;
    resets: ApprovalReset[];
  }>();

  // Only look up when the revoke is applied, so other confirmations get no
  // extra state update.
  useEffect(() => {
    if (!isRevokeApplied) {
      return undefined;
    }

    let cancelled = false;

    getApprovalResets({
      nestedTransactions: request.nestedTransactions ?? [],
      simulationData: request.simulationData,
      getTokenStandard: async (address: Hex) =>
        (
          await getTokenStandardAndDetailsByChain(
            address,
            undefined,
            undefined,
            request.chainId,
          )
        )?.standard,
    })
      .catch(() => EMPTY_RESETS)
      .then((resets) => {
        if (!cancelled) {
          setResult({ request, resets });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isRevokeApplied, request]);

  return useMemo(() => {
    if (!isRevokeApplied) {
      return { isApplied: false, resets: EMPTY_RESETS, pending: false };
    }

    if (result?.request !== request) {
      return { isApplied: false, resets: EMPTY_RESETS, pending: true };
    }

    return {
      isApplied: result.resets.length > 0,
      resets: result.resets,
      pending: false,
    };
  }, [isRevokeApplied, request, result]);
}
