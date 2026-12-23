import {
  BatchTransactionParams,
  SimulationTokenBalanceChange,
  SimulationTokenStandard,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex, add0x } from '@metamask/byte-utils';
import { useMemo } from 'react';

import { useDeepMemo } from '../../../../hooks/useDeepMemo';
import { useConfirmContext } from '../../../../context/confirm';
import { useAsyncResult } from '../../../../../../hooks/useAsync';
import { getTokenStandardAndDetailsByChain } from '../../../../../../store/actions';
import { parseApprovalTransactionData } from '../../../../../../../shared/lib/transaction.utils';
import { useBalanceChanges } from '../../../simulation-details/useBalanceChanges';
import { BalanceChange } from '../../../simulation-details/types';
import { isSpendingCapUnlimited } from '../approve/hooks/use-approve-token-simulation';

type ApprovalSimulationBalanceChange = SimulationTokenBalanceChange & {
  isAll: boolean;
  isUnlimited: boolean;
  nestedTransactionIndex: number;
};

export type ApprovalBalanceChange = BalanceChange & {
  nestedTransactionIndex: number;
};

export function useBatchApproveBalanceChanges() {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { chainId, nestedTransactions } = currentConfirmation ?? {};

  const { value: simulationBalanceChanges, pending: pendingSimulationChanges } =
    useBatchApproveSimulationBalanceChanges({
      chainId,
      nestedTransactions,
    });

  const { value: balanceChanges, pending: pendingBalanceChanges } =
    useBalanceChanges({
      chainId,
      simulationData: {
        tokenBalanceChanges: simulationBalanceChanges ?? [],
      },
    });

  const finalBalanceChanges = useMemo(
    () =>
      (balanceChanges ?? []).map<ApprovalBalanceChange>((change, index) => {
        const simulation = simulationBalanceChanges?.[index];

        return {
          ...change,
          isApproval: true,
          isAllApproval: simulation?.isAll ?? false,
          isUnlimitedApproval: simulation?.isUnlimited ?? false,
          nestedTransactionIndex: simulation?.nestedTransactionIndex ?? -1,
        };
      }),
    [balanceChanges, simulationBalanceChanges],
  );

  const pending = pendingSimulationChanges || pendingBalanceChanges;

  return { pending, value: finalBalanceChanges };
}

function useBatchApproveSimulationBalanceChanges({
  chainId,
  nestedTransactions,
}: {
  chainId?: Hex;
  nestedTransactions?: BatchTransactionParams[];
}) {
  const stableNestedTransactions = useDeepMemo(
    () => nestedTransactions,
    [nestedTransactions],
  );

  return useAsyncResult(
    async () =>
      buildSimulationTokenBalanceChanges({
        chainId,
        nestedTransactions: stableNestedTransactions,
      }),
    [chainId, stableNestedTransactions],
  );
}

async function buildSimulationTokenBalanceChanges({
  chainId,
  nestedTransactions,
}: {
  chainId?: Hex;
  nestedTransactions?: BatchTransactionParams[];
}): Promise<ApprovalSimulationBalanceChange[]> {
  const balanceChanges: ApprovalSimulationBalanceChange[] = [];

  if (!nestedTransactions) {
    return balanceChanges;
  }

  for (let i = 0; i < nestedTransactions.length; i++) {
    const transaction = nestedTransactions[i];
    const { data, to } = transaction;

    if (!data || !to) {
      continue;
    }

    const parseResult = parseApprovalTransactionData(data);

    if (!parseResult) {
      continue;
    }

    const {
      amountOrTokenId,
      isApproveAll: isAll,
      tokenAddress: token,
    } = parseResult;

    const tokenAddress = token ?? to;
    const tokenData = await getTokenStandardAndDetailsByChain(
      tokenAddress,
      undefined,
      undefined,
      chainId,
    );

    if (!tokenData?.standard) {
      continue;
    }

    const standard =
      tokenData?.standard?.toLowerCase() as SimulationTokenStandard;

    const isNFT = standard !== SimulationTokenStandard.erc20;
    const amountOrTokenIdHex = add0x(amountOrTokenId?.toString(16) ?? '0x0');

    const difference =
      isNFT || amountOrTokenId === undefined ? '0x1' : amountOrTokenIdHex;

    const tokenId = isNFT && amountOrTokenId ? amountOrTokenIdHex : undefined;

    const isUnlimited =
      !isNFT &&
      isSpendingCapUnlimited(
        amountOrTokenId?.toNumber() ?? 0,
        Number(tokenData?.decimals ?? 0),
      );

    const balanceChange: ApprovalSimulationBalanceChange = {
      address: tokenAddress,
      difference,
      id: tokenId,
      isAll: isAll ?? false,
      isDecrease: true,
      isUnlimited,
      newBalance: '0x0',
      nestedTransactionIndex: i,
      previousBalance: '0x0',
      standard,
    };

    balanceChanges.push(balanceChange);
  }

  return balanceChanges;
}
