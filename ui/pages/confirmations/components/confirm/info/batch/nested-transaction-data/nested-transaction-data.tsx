import React from 'react';
import { BigNumber } from 'bignumber.js';
import { Hex } from '@metamask/byte-utils';
import {
  BatchTransactionParams,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { useConfirmContext } from '../../../../../context/confirm';
import { Box } from '../../../../../../../components/component-library';
import { ConfirmInfoSection } from '../../../../../../../components/app/confirm/info/row/section';
import { ConfirmInfoExpandableRow } from '../../../../../../../components/app/confirm/info/row/expandable-row';
import { RecipientRow } from '../../shared/transaction-details/transaction-details';
import { TransactionData } from '../../shared/transaction-data/transaction-data';
import {
  ConfirmInfoRow,
  ConfirmInfoRowText,
} from '../../../../../../../components/app/confirm/info/row';
import { ConfirmInfoRowCurrency } from '../../../../../../../components/app/confirm/info/row/currency';
import { useI18nContext } from '../../../../../../../hooks/useI18nContext';
import { useDappSwapContext } from '../../../../../context/dapp-swap';
import { useNestedTransactionLabels } from '../../hooks/useNestedTransactionLabels';
import { useApprovalResets } from '../../../../../hooks/useApprovalResets';
import { ApprovalResetRow } from '../approval-reset-row';

export function NestedTransactionData() {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { chainId, nestedTransactions } = currentConfirmation ?? {};
  const { isQuotedSwapDisplayedInInfo } = useDappSwapContext();
  const { isApplied, resets } = useApprovalResets();

  if (!nestedTransactions?.length || isQuotedSwapDisplayedInInfo) {
    return null;
  }

  return (
    <Box data-testid="batch-txs">
      {nestedTransactions.map((nestedTransaction, index) => (
        <NestedTransaction
          key={index}
          index={index}
          nestedTransaction={nestedTransaction}
          chainId={chainId}
        />
      ))}
      {isApplied &&
        resets.map((reset) => (
          <ApprovalResetRow
            key={`${reset.nestedTransactionIndex}-${reset.kind}-${reset.tokenAddress}-${reset.spender}`}
            chainId={chainId}
            reset={reset}
          />
        ))}
    </Box>
  );
}

// TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
// eslint-disable-next-line @typescript-eslint/naming-convention
function NestedTransaction({
  index,
  nestedTransaction,
  chainId,
}: {
  index: number;
  nestedTransaction: BatchTransactionParams;
  chainId: string;
}) {
  const t = useI18nContext();
  const { data, to, value } = nestedTransaction;

  const label = useNestedTransactionLabels({
    nestedTransactions: [nestedTransaction],
    useIndex: index,
  })[0];

  return (
    <ConfirmInfoSection>
      <ConfirmInfoExpandableRow
        label={label}
        content={
          <>
            {to && (
              <RecipientRow recipient={to} nestedTransactionIndex={index} />
            )}
            {hasNativeValue(value) && (
              <ConfirmInfoRow label={t('amount')}>
                <ConfirmInfoRowCurrency value={value} chainId={chainId} />
              </ConfirmInfoRow>
            )}
            {data && to && (
              <TransactionData
                data={data}
                to={to}
                noPadding
                nestedTransactionIndex={index}
              />
            )}
          </>
        }
      >
        <ConfirmInfoRowText text="" />
      </ConfirmInfoExpandableRow>
    </ConfirmInfoSection>
  );
}

function hasNativeValue(value?: Hex): value is Hex {
  if (!value) {
    return false;
  }

  try {
    return !new BigNumber(value).isZero();
  } catch {
    // Values such as `0x` can't be parsed and carry no native amount.
    return false;
  }
}
