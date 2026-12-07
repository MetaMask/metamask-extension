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
  const { isPQDisableECDSA, isPQKeyRegistration, isPQUpgrade } =
    usePQUpgradeTransaction();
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
            text={getSwitchingToText(t, isPQKeyRegistration, isPQDisableECDSA)}
            data-testid="tx-account-type-switching-to"
          />
        </ConfirmInfoAlertRow>
      )}
      {isUpgradeOnly && isPQUpgrade && (
        <PostQuantumRows
          isDisableECDSA={isPQDisableECDSA}
          isEnabled={isPQKeyRegistration}
          transactionId={id}
        />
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

function PostQuantumRows({
  isDisableECDSA,
  isEnabled,
  transactionId,
}: Readonly<{
  isDisableECDSA: boolean;
  isEnabled: boolean;
  transactionId: string;
}>) {
  const t = useI18nContext();

  const handleToggleKey = useCallback(
    () => setPQ7702KeyRegistration(transactionId, !isEnabled),
    [isEnabled, transactionId],
  );

  const handleToggleDisableECDSA = useCallback(
    () => setPQ7702KeyRegistration(transactionId, true, !isDisableECDSA),
    [isDisableECDSA, transactionId],
  );

  return (
    <>
      <OptionRow
        description={t('postQuantumSigningDescription')}
        iconName={IconName.SecurityKey}
        isSelected={isEnabled}
        onToggle={handleToggleKey}
        testId="post-quantum"
        title={t('postQuantumSigningTitle')}
      />
      {isEnabled && (
        <OptionRow
          description={t('disableECDSAKeyDescription')}
          iconName={IconName.Lock}
          isSelected={isDisableECDSA}
          onToggle={handleToggleDisableECDSA}
          testId="disable-ecdsa"
          title={t('disableECDSAKeyTitle')}
        />
      )}
    </>
  );
}

export function OptionRow({
  description,
  iconName,
  isSelected,
  onToggle,
  testId,
  title,
}: Readonly<{
  description: string;
  iconName: IconName;
  isSelected: boolean;
  onToggle: () => Promise<unknown>;
  testId: string;
  title: string;
}>) {
  const [pendingSelected, setPendingSelected] = useState<boolean | null>(null);

  if (pendingSelected !== null && isSelected === pendingSelected) {
    setPendingSelected(null);
  }

  const handleToggle = useCallback(async () => {
    setPendingSelected(!isSelected);

    try {
      await onToggle();
    } catch (error) {
      console.error(error);
      setPendingSelected(null);
    }
  }, [isSelected, onToggle]);

  return (
    <Box
      data-testid={`${testId}-row`}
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
            name={iconName}
            size={IconSize.Sm}
            color={IconColor.IconDefault}
          />
          <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
            {title}
          </Text>
        </Box>
        {pendingSelected === null ? (
          <Checkbox
            id={`${testId}-toggle`}
            data-testid={`${testId}-toggle`}
            isSelected={isSelected}
            onChange={() => handleToggle()}
            inputProps={{ 'data-testid': `${testId}-toggle-input` }}
          />
        ) : (
          <Icon
            name={IconName.Loading}
            size={IconSize.Md}
            color={IconColor.IconAlternative}
            className="animate-spin"
            data-testid={`${testId}-loading`}
          />
        )}
      </Box>
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {description}
      </Text>
    </Box>
  );
}

function getSwitchingToText(
  t: ReturnType<typeof useI18nContext>,
  isPQKeyRegistration: boolean,
  isPQDisableECDSA: boolean,
): string {
  if (isPQDisableECDSA) {
    return t('confirmAccountTypeSmartContractPostQuantumOnly');
  }

  return isPQKeyRegistration
    ? t('confirmAccountTypeSmartContractPostQuantum')
    : t('confirmAccountTypeSmartContract');
}
