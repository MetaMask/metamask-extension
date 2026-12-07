import React, { useCallback, useState } from 'react';
import { TransactionMeta } from '@metamask/transaction-controller';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Checkbox,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';

import { isBatchTransaction } from '../../../../../../../../shared/lib/transactions.utils';
import {
  ConfirmInfoRow,
  ConfirmInfoRowAddress,
  ConfirmInfoRowText,
} from '../../../../../../../components/app/confirm/info/row';
import { ConfirmInfoSection } from '../../../../../../../components/app/confirm/info/row/section';
import { useI18nContext } from '../../../../../../../hooks/useI18nContext';
import { useConfirmContext } from '../../../../../context/confirm';
import { ConfirmInfoAlertRow } from '../../../../../../../components/app/confirm/info/row/alert-row/alert-row';
import { RowAlertKey } from '../../../../../../../components/app/confirm/info/row/constants';
import { setPQ7702KeyRegistration } from '../../../../../../../store/actions';
import {
  useIsDowngradeTransaction,
  useIsUpgradeTransaction,
  usePQUpgradeTransaction,
} from '../../hooks/useIsUpgradeTransaction';
import { RecipientRow } from '../../shared/transaction-details/transaction-details';

export function TransactionAccountDetails() {
  const t = useI18nContext();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { isUpgrade, isUpgradeOnly } = useIsUpgradeTransaction();
  const isDowngrade = useIsDowngradeTransaction();
  const { isPQKeyRegistration, isPQUpgrade } = usePQUpgradeTransaction();
  const { chainId, nestedTransactions, txParams, id } = currentConfirmation;
  const { from } = txParams;
  const isBatch = isBatchTransaction(nestedTransactions);

  if (!isUpgrade && !isDowngrade) {
    return null;
  }

  return (
    <ConfirmInfoSection>
      {(isUpgradeOnly || isDowngrade) && (
        <ConfirmInfoRow label={t('account')}>
          <ConfirmInfoRowAddress chainId={chainId} address={from} />
        </ConfirmInfoRow>
      )}
      {isUpgradeOnly && (
        <ConfirmInfoAlertRow
          alertKey={RowAlertKey.AccountTypeUpgrade}
          label={t('confirmInfoAccountNow')}
          ownerId={id}
        >
          <ConfirmInfoRowText
            text={t('confirmAccountTypeStandard')}
            data-testid="tx-type"
          />
        </ConfirmInfoAlertRow>
      )}
      {isUpgrade && (
        <ConfirmInfoAlertRow
          alertKey={isUpgradeOnly ? '' : RowAlertKey.AccountTypeUpgrade}
          label={t('confirmInfoSwitchingTo')}
          ownerId={isUpgradeOnly ? '' : id}
        >
          <ConfirmInfoRowText
            text={
              isPQKeyRegistration
                ? t('confirmAccountTypeSmartContractPostQuantum')
                : t('confirmAccountTypeSmartContract')
            }
            data-testid="tx-account-type-switching-to"
          />
        </ConfirmInfoAlertRow>
      )}
      {isUpgradeOnly && isPQUpgrade && (
        <PostQuantumRow isEnabled={isPQKeyRegistration} transactionId={id} />
      )}
      {isDowngrade && (
        <>
          <ConfirmInfoRow label={t('confirmInfoAccountNow')}>
            <ConfirmInfoRowText text={t('confirmAccountTypeSmartContract')} />
          </ConfirmInfoRow>
          <ConfirmInfoRow label={t('confirmInfoSwitchingTo')}>
            <ConfirmInfoRowText text={t('confirmAccountTypeStandard')} />
          </ConfirmInfoRow>
        </>
      )}
      {(isBatch || isUpgrade) && <RecipientRow />}
    </ConfirmInfoSection>
  );
}

function PostQuantumRow({
  isEnabled,
  transactionId,
}: Readonly<{ isEnabled: boolean; transactionId: string }>) {
  const t = useI18nContext();
  const [pendingEnabled, setPendingEnabled] = useState<boolean | null>(null);

  if (pendingEnabled !== null && isEnabled === pendingEnabled) {
    setPendingEnabled(null);
  }

  const handleToggle = useCallback(async () => {
    setPendingEnabled(!isEnabled);

    try {
      await setPQ7702KeyRegistration(transactionId, !isEnabled);
    } catch (error) {
      console.error(error);
      setPendingEnabled(null);
    }
  }, [isEnabled, transactionId]);

  return (
    <Box
      data-testid="post-quantum-row"
      flexDirection={BoxFlexDirection.Column}
      gap={1}
      paddingLeft={2}
      paddingRight={2}
      paddingTop={2}
      paddingBottom={2}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        justifyContent={BoxJustifyContent.Between}
        alignItems={BoxAlignItems.Center}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={1}
        >
          <Icon
            name={IconName.SecurityKey}
            size={IconSize.Sm}
            color={IconColor.IconDefault}
          />
          <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
            {t('postQuantumSigningTitle')}
          </Text>
        </Box>
        {pendingEnabled === null ? (
          <Checkbox
            id="post-quantum-toggle"
            data-testid="post-quantum-toggle"
            isSelected={isEnabled}
            onChange={() => handleToggle()}
            inputProps={{ 'data-testid': 'post-quantum-toggle-input' }}
          />
        ) : (
          <Icon
            name={IconName.Loading}
            size={IconSize.Md}
            color={IconColor.IconAlternative}
            className="animate-spin"
            data-testid="post-quantum-loading"
          />
        )}
      </Box>
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {t('postQuantumSigningDescription')}
      </Text>
    </Box>
  );
}
