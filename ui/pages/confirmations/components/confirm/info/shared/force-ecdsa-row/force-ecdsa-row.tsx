import React, { useCallback } from 'react';
import {
  isPQ7702AdoptedCode,
  isPQ7702Delegator,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import { IconName } from '@metamask/design-system-react';
import { ConfirmInfoSection } from '../../../../../../../components/app/confirm/info/row/section';
import { useAsyncResult } from '../../../../../../../hooks/useAsync';
import { useI18nContext } from '../../../../../../../hooks/useI18nContext';
import { getCode, setECDSAForced } from '../../../../../../../store/actions';
import { useConfirmContext } from '../../../../../context/confirm';
import { OptionRow } from '../../batch/transaction-account-details/transaction-account-details';

const DELEGATION_PREFIXES = ['0xef0100', '0xef0101'];

/**
 * EXPERIMENTAL. Option to sign a transaction from a PQ EIP-7702 upgraded
 * account with its original ECDSA key, rather than as a frame transaction.
 * Shows that ECDSA signing is rejected once the account disabled it.
 *
 * @returns The row, or null if the transaction would not be a frame transaction.
 */
export function ForceECDSARow() {
  const t = useI18nContext();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { chainId, id, isECDSAForced, networkClientId, txParams } =
    currentConfirmation ?? {};
  const from = txParams?.from as Hex | undefined;
  const hasAuthorizationList = Boolean(txParams?.authorizationList?.length);

  const { value: isPQAccount } = useAsyncResult(async () => {
    if (!chainId || !from || !networkClientId || hasAuthorizationList) {
      return false;
    }

    const code = ((await getCode(from, networkClientId)) ?? '').toLowerCase();

    if (code.length === 48) {
      return (
        DELEGATION_PREFIXES.some((prefix) => code.startsWith(prefix)) &&
        isPQ7702Delegator(chainId, `0x${code.slice(8)}`)
      );
    }

    // Accounts that disabled ECDSA adopted the DeleGator's code.
    return await isPQ7702AdoptedCode({
      chainId,
      code: code as Hex,
      getCode: async (address) =>
        ((await getCode(address, networkClientId)) ?? '0x') as Hex,
    });
  }, [chainId, from, hasAuthorizationList, networkClientId]);

  const handleToggle = useCallback(
    () => setECDSAForced(id as string, !isECDSAForced),
    [id, isECDSAForced],
  );

  if (!isPQAccount) {
    return null;
  }

  return (
    <ConfirmInfoSection>
      <OptionRow
        description={t('forceECDSADescription')}
        iconName={IconName.Key}
        isSelected={Boolean(isECDSAForced)}
        onToggle={handleToggle}
        testId="force-ecdsa"
        title={t('forceECDSATitle')}
      />
    </ConfirmInfoSection>
  );
}
