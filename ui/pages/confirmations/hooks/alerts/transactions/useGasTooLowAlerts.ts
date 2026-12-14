import { useMemo } from 'react';
import { MIN_GAS_LIMIT_DEC } from '../../../send-utils/send.constants';
import { hexToDecimal } from '../../../../../../shared/lib/conversion.utils';
import { Severity } from '../../../../../helpers/constants/design-system';
import { Alert } from '../../../../../ducks/confirm-alerts/confirm-alerts';
import { useI18nContext } from '../../../../../hooks/useI18nContext';
import {
  AlertActionKey,
  RowAlertKey,
} from '../../../../../components/app/confirm/info/row/constants';
import { useConfirmContext } from '../../../context/confirm';
import { TransactionMetaWithDappGasFlag } from '../../../types/gas';

export function useGasTooLowAlerts(): Alert[] {
  const t = useI18nContext();
  const { currentConfirmation } =
    useConfirmContext<TransactionMetaWithDappGasFlag>();

  const gas = currentConfirmation?.txParams?.gas;
  const isBelowMinimumGas = Boolean(
    gas && Number(hexToDecimal(gas)) < Number(MIN_GAS_LIMIT_DEC),
  );
  const isDappGasLimitTooLow = Boolean(
    currentConfirmation?.isDappGasLimitTooLow,
  );
  const gasTooLow = isBelowMinimumGas || isDappGasLimitTooLow;

  return useMemo(() => {
    if (!gasTooLow) {
      return [];
    }

    const message = isDappGasLimitTooLow
      ? t('alertMessageGasLimitTooLow')
      : t('alertMessageGasLimitBelowMinimum');

    return [
      {
        actions: [
          {
            key: AlertActionKey.ShowAdvancedGasFeeModal,
            label: t('alertActionUpdateGas'),
          },
        ],
        field: RowAlertKey.EstimatedFee,
        isBlocking: true,
        key: 'gasTooLow',
        message,
        reason: t('alertReasonGasTooLow'),
        severity: Severity.Warning,
      },
    ];
  }, [gasTooLow, isDappGasLimitTooLow, t]);
}
