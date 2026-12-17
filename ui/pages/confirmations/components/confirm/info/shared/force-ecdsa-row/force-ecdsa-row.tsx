import React, { useCallback } from 'react';
import {
  isPQDelegator,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import { IconName } from '@metamask/design-system-react';
import { ConfirmInfoSection } from '../../../../../../../components/app/confirm/info/row/section';
import { useAsyncResult } from '../../../../../../../hooks/useAsync';
import { useI18nContext } from '../../../../../../../hooks/useI18nContext';
import { RouteMessengerProvider } from '../../../../../../../contexts/route-messenger';
import { useMessenger } from '../../../../../../../hooks/useMessenger';
import { getCode } from '../../../../../../../store/actions';
import { useConfirmContext } from '../../../../../context/confirm';
import { OptionRow } from '../../batch/transaction-account-details/transaction-account-details';
import {
  PQ_CONFIRMATION_ALLOWED_CAPABILITIES,
  PQConfirmationMessenger,
} from '../../pq-messenger';

const DELEGATION_PREFIXES = ['0xef0100', '0xef0101'];

/**
 * EXPERIMENTAL. Option to sign a transaction from a PQ Lean DeleGator
 * account with its original ECDSA key, rather than as a frame transaction.
 * Shows that ECDSA signing is rejected once the account disabled it.
 *
 * @returns The row, or null if the transaction would not be a frame transaction.
 */
export function ForceECDSARow() {
  return (
    <RouteMessengerProvider
      path="force-ecdsa-row"
      capabilities={PQ_CONFIRMATION_ALLOWED_CAPABILITIES}
    >
      <ForceECDSARowContent />
    </RouteMessengerProvider>
  );
}

function ForceECDSARowContent() {
  const t = useI18nContext();
  const messenger = useMessenger<PQConfirmationMessenger>();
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

    return (
      code.length === 48 &&
      DELEGATION_PREFIXES.some((prefix) => code.startsWith(prefix)) &&
      isPQDelegator(chainId, `0x${code.slice(8)}`)
    );
  }, [chainId, from, hasAuthorizationList, networkClientId]);

  const handleToggle = useCallback(
    () =>
      messenger.call('TransactionController:setECDSAForced', {
        enabled: !isECDSAForced,
        transactionId: id as string,
      }),
    [id, isECDSAForced, messenger],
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
