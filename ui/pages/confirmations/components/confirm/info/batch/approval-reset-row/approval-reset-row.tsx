import React from 'react';
import { ApprovalReset } from '../../../../../../../../shared/lib/transaction/revoke-approvals';
import { ConfirmInfoSection } from '../../../../../../../components/app/confirm/info/row/section';
import { ConfirmInfoExpandableRow } from '../../../../../../../components/app/confirm/info/row/expandable-row';
import {
  ConfirmInfoRow,
  ConfirmInfoRowAddress,
  ConfirmInfoRowText,
} from '../../../../../../../components/app/confirm/info/row';
import { useI18nContext } from '../../../../../../../hooks/useI18nContext';
import { useAsyncResult } from '../../../../../../../hooks/useAsync';
import { getTokenStandardAndDetailsByChain } from '../../../../../../../store/actions';
import { hexToDecimal } from '../../../../../../../../shared/lib/conversion.utils';

export function ApprovalResetRow({
  chainId,
  reset,
}: Readonly<{
  chainId: string;
  reset: ApprovalReset;
}>) {
  const t = useI18nContext();

  const { value: symbol } = useAsyncResult(
    async () =>
      (
        await getTokenStandardAndDetailsByChain(
          reset.tokenAddress,
          undefined,
          undefined,
          chainId,
        )
      )?.symbol,
    [reset.tokenAddress, chainId],
  );

  const amount =
    reset.kind === 'approvalForAll'
      ? t('approvalResetAll')
      : `0${symbol ? ` ${symbol}` : ''}`;

  return (
    <ConfirmInfoSection>
      <ConfirmInfoExpandableRow
        data-testid="approval-reset-row"
        label={t('approvalResetTitle', [symbol ?? ''])}
        content={
          <>
            <ConfirmInfoRow label={t('spender')}>
              <ConfirmInfoRowAddress
                address={reset.spender}
                chainId={chainId}
              />
            </ConfirmInfoRow>
            {reset.kind === 'erc721' && reset.tokenId ? (
              <ConfirmInfoRow label={t('tokenId')}>
                <ConfirmInfoRowText text={hexToDecimal(reset.tokenId)} />
              </ConfirmInfoRow>
            ) : (
              <ConfirmInfoRow label={t('amount')}>
                <ConfirmInfoRowText text={amount} />
              </ConfirmInfoRow>
            )}
          </>
        }
      >
        <ConfirmInfoRowText text="" />
      </ConfirmInfoExpandableRow>
    </ConfirmInfoSection>
  );
}
