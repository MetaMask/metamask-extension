import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import React, { useMemo } from 'react';
import { Hex } from '@metamask/byte-utils';

import { RowAlertKey } from '../../../../../components/app/confirm/info/row/constants';
import { Alert } from '../../../../../ducks/confirm-alerts/confirm-alerts';
import { Severity } from '../../../../../helpers/constants/design-system';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { useConfirmContext } from '../../../context/confirm';
import { useIsUpgradeTransaction } from '../../../components/confirm/info/hooks/useIsUpgradeTransaction';
import { AlertsName } from '../constants';
import { NonContractAddressAlertMessage } from './NonContractAddressAlertMessage';
import { useContractCode } from './useContractCode';

export function useNonContractAddressAlerts(): Alert[] {
  const t = useI18nContext();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { isUpgrade } = useIsUpgradeTransaction();
  const { pending, value } = useContractCode(
    currentConfirmation?.txParams?.to as Hex,
    currentConfirmation?.networkClientId as string,
  );

  const isSendingHexData =
    currentConfirmation?.txParams?.data !== undefined &&
    currentConfirmation?.txParams?.data !== '0x';

  const isReadContractFailure = value?.contractCode === null;

  const isInteractingWithNonContractAddress =
    !pending && !isReadContractFailure && value?.isContractAddress === false;

  const isContractDeploymentTx =
    currentConfirmation?.type === TransactionType.deployContract;

  const isSendingHexDataWhileInteractingWithNonContractAddress =
    isSendingHexData &&
    isInteractingWithNonContractAddress &&
    !isContractDeploymentTx;

  return useMemo(() => {
    if (!isSendingHexDataWhileInteractingWithNonContractAddress || isUpgrade) {
      return [];
    }

    return [
      {
        field: RowAlertKey.InteractingWith,
        isBlocking: false,
        key: AlertsName.HexDataWhileInteractingWithNonContractAddress,
        reason: t('nonContractAddressAlertTitle'),
        content: <NonContractAddressAlertMessage />,
        severity: Severity.Warning,
      },
    ];
  }, [isSendingHexDataWhileInteractingWithNonContractAddress, isUpgrade, t]);
}
