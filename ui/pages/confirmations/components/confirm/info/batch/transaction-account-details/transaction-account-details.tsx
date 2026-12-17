import React, { useCallback, useState } from 'react';
import { TransactionMeta } from '@metamask/transaction-controller';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonFilter,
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
import { RouteMessengerProvider } from '../../../../../../../contexts/route-messenger';
import { useMessenger } from '../../../../../../../hooks/useMessenger';
import { PQAlgorithmToggle } from '../../../../../../../components/app/pq-algorithm-toggle';
import { usePQAlgorithmSupport } from '../../../../../../../hooks/usePQAlgorithmSupport';
import {
  useIsDowngradeTransaction,
  useIsUpgradeTransaction,
  usePQUpgradeTransaction,
} from '../../hooks/useIsUpgradeTransaction';
import {
  PQ_CONFIRMATION_ALLOWED_CAPABILITIES,
  PQConfirmationMessenger,
} from '../../pq-messenger';
import { RecipientRow } from '../../shared/transaction-details/transaction-details';

export function TransactionAccountDetails() {
  return (
    <RouteMessengerProvider
      path="transaction-account-details"
      capabilities={PQ_CONFIRMATION_ALLOWED_CAPABILITIES}
    >
      <TransactionAccountDetailsContent />
    </RouteMessengerProvider>
  );
}

function TransactionAccountDetailsContent() {
  const t = useI18nContext();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { isUpgrade, isUpgradeOnly } = useIsUpgradeTransaction();
  const isDowngrade = useIsDowngradeTransaction();
  const { isPQDisableECDSA, isPQKeyRegistration, isPQUpgrade, pqKeyringType } =
    usePQUpgradeTransaction();
  const { chainId, nestedTransactions, txParams, id } = currentConfirmation;
  const { supported: supportedPQKeyringTypes } = usePQAlgorithmSupport(
    isPQUpgrade ? chainId : undefined,
  );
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
          keyringType={pqKeyringType ?? supportedPQKeyringTypes?.[0]}
          supportedKeyringTypes={supportedPQKeyringTypes}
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
  keyringType,
  supportedKeyringTypes,
  transactionId,
}: Readonly<{
  isDisableECDSA: boolean;
  isEnabled: boolean;
  keyringType?: string;
  supportedKeyringTypes?: string[];
  transactionId: string;
}>) {
  const t = useI18nContext();
  const messenger = useMessenger<PQConfirmationMessenger>();

  const handleToggleKey = useCallback(
    () =>
      messenger.call(
        'PQAccountService:setPQ7702KeyRegistration',
        transactionId,
        !isEnabled,
        false,
        keyringType,
      ),
    [isEnabled, keyringType, messenger, transactionId],
  );

  const handleToggleDisableECDSA = useCallback(
    () =>
      messenger.call(
        'PQAccountService:setPQ7702KeyRegistration',
        transactionId,
        true,
        !isDisableECDSA,
        keyringType,
      ),
    [isDisableECDSA, keyringType, messenger, transactionId],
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
        <>
          <PostQuantumAlgorithmToggle
            isDisableECDSA={isDisableECDSA}
            keyringType={keyringType ?? ''}
            supportedKeyringTypes={supportedKeyringTypes}
            transactionId={transactionId}
          />
          <OptionRow
            description={t('disableECDSAKeyDescription')}
            iconName={IconName.Lock}
            isSelected={isDisableECDSA}
            onToggle={handleToggleDisableECDSA}
            testId="disable-ecdsa"
            title={t('disableECDSAKeyTitle')}
          />
        </>
      )}
    </>
  );
}

function PostQuantumAlgorithmToggle({
  isDisableECDSA,
  keyringType,
  supportedKeyringTypes,
  transactionId,
}: Readonly<{
  isDisableECDSA: boolean;
  keyringType: string;
  supportedKeyringTypes?: string[];
  transactionId: string;
}>) {
  const t = useI18nContext();
  const messenger = useMessenger<PQConfirmationMessenger>();
  const [pendingKeyringType, setPendingKeyringType] = useState<string | null>(
    null,
  );

  if (pendingKeyringType !== null && pendingKeyringType === keyringType) {
    setPendingKeyringType(null);
  }

  const handleSelect = useCallback(
    async (selectedKeyringType: string) => {
      if (pendingKeyringType) {
        return;
      }

      setPendingKeyringType(selectedKeyringType);

      try {
        await messenger.call(
          'PQAccountService:setPQ7702KeyRegistration',
          transactionId,
          true,
          isDisableECDSA,
          selectedKeyringType,
        );
      } catch (error) {
        console.error(error);
        setPendingKeyringType(null);
      }
    },
    [isDisableECDSA, keyringType, messenger, pendingKeyringType, transactionId],
  );

  return (
    <Box
      data-testid="pq-algorithm-row"
      flexDirection={BoxFlexDirection.Column}
      gap={2}
      paddingLeft={2}
      paddingRight={2}
      paddingTop={2}
      paddingBottom={2}
    >
      <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
        {t('postQuantumAlgorithmTitle')}
      </Text>
      <PQAlgorithmToggle
        keyringType={keyringType}
        onSelect={handleSelect}
        pendingKeyringType={pendingKeyringType}
        supportedKeyringTypes={supportedKeyringTypes}
      />
    </Box>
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
