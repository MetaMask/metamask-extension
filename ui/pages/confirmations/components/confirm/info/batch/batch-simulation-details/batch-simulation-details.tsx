import React, { useCallback, useMemo, useState } from 'react';
import {
  TransactionContainerType,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import {
  SimulationDetails,
  StaticRow,
} from '../../../../simulation-details/simulation-details';
import {
  ApprovalBalanceChange,
  useBatchApproveBalanceChanges,
} from '../../hooks/useBatchApproveBalanceChanges';
import { useConfirmContext } from '../../../../../context/confirm';
import { EditSpendingCapModal } from '../../approve/edit-spending-cap-modal/edit-spending-cap-modal';
import { TokenStandard } from '../../../../../../../../shared/constants/transaction';
import { useI18nContext } from '../../../../../../../hooks/useI18nContext';
import { updateAtomicBatchData } from '../../../../../../../store/controller-actions/transaction-controller';
import { useIsUpgradeTransaction } from '../../hooks/useIsUpgradeTransaction';
import { useApprovalResets } from '../../../../../hooks/useApprovalResets';

export function BatchSimulationDetails() {
  const t = useI18nContext();
  const { isUpgradeOnly } = useIsUpgradeTransaction();

  const { currentConfirmation: transactionMeta } =
    useConfirmContext<TransactionMeta>();

  const { id, nestedTransactions } = transactionMeta;

  const { value: allApproveBalanceChanges, pending: approvePending } =
    useBatchApproveBalanceChanges() ?? {};

  const {
    isApplied: isRevokeApplied,
    resets,
    pending: resetsPending,
  } = useApprovalResets();

  const approveBalanceChanges = useMemo(() => {
    if (!isRevokeApplied) {
      return allApproveBalanceChanges;
    }

    const resetIndexes = new Set(resets.map((r) => r.nestedTransactionIndex));

    return allApproveBalanceChanges?.filter(
      (change) => !resetIndexes.has(change.nestedTransactionIndex),
    );
  }, [allApproveBalanceChanges, isRevokeApplied, resets]);

  const [isEditApproveModalOpen, setIsEditApproveModalOpen] = useState(false);

  const [nestedTransactionIndexToEdit, setNestedTransactionIndexToEdit] =
    useState<number | undefined>();

  const handleEdit = useCallback((balanceChange: ApprovalBalanceChange) => {
    setNestedTransactionIndexToEdit(balanceChange.nestedTransactionIndex);
    setIsEditApproveModalOpen(true);
  }, []);

  const handleEditSubmit = useCallback(
    async (data: Hex) => {
      if (nestedTransactionIndexToEdit === undefined) {
        return;
      }

      await updateAtomicBatchData({
        transactionId: id,
        transactionData: data,
        transactionIndex: nestedTransactionIndexToEdit,
      });
    },
    [id, nestedTransactionIndexToEdit],
  );

  const approveRows: StaticRow[] = useMemo(() => {
    const finalBalanceChanges = approveBalanceChanges?.map((change) => ({
      ...change,
      onEdit:
        change.asset.standard === TokenStandard.ERC20
          ? () => handleEdit(change)
          : undefined,
    }));

    if (!finalBalanceChanges?.length) {
      return [];
    }

    return [
      {
        label: t('confirmSimulationApprove'),
        balanceChanges: finalBalanceChanges,
      },
    ];
  }, [approveBalanceChanges, handleEdit, t]);

  if (
    transactionMeta?.type === TransactionType.revokeDelegation ||
    isUpgradeOnly ||
    !transactionMeta?.txParams
  ) {
    return null;
  }

  const nestedTransactionToEdit =
    nestedTransactionIndexToEdit === undefined
      ? undefined
      : nestedTransactions?.[nestedTransactionIndexToEdit];
  const isEnforcedSimulationsEnabled = transactionMeta.containerTypes?.includes(
    TransactionContainerType.EnforcedSimulations,
  );

  return (
    <>
      {!approvePending && !resetsPending && (
        <>
          {isEditApproveModalOpen && (
            <EditSpendingCapModal
              data={nestedTransactionToEdit?.data}
              isOpenEditSpendingCapModal={true}
              onSubmit={handleEditSubmit}
              setIsOpenEditSpendingCapModal={setIsEditApproveModalOpen}
              to={nestedTransactionToEdit?.to}
            />
          )}
          <SimulationDetails
            transaction={transactionMeta}
            staticRows={approveRows}
            isTransactionsRedesign
            sectionMarginBottom={isEnforcedSimulationsEnabled ? 2 : undefined}
            enableMetrics
          />
        </>
      )}
    </>
  );
}
