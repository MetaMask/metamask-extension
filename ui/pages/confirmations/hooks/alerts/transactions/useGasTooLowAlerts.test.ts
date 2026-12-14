import { TransactionParams } from '@metamask/transaction-controller';
import { toHex } from '@metamask/controller-utils';

import {
  getMockConfirmState,
  getMockConfirmStateForTransaction,
} from '../../../../../../test/data/confirmations/helper';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../../test/data/confirmations/contract-interaction';
import { renderHookWithConfirmContextProvider } from '../../../../../../test/lib/confirmations/render-helpers';
import { Severity } from '../../../../../helpers/constants/design-system';
import {
  AlertActionKey,
  RowAlertKey,
} from '../../../../../components/app/confirm/info/row/constants';
import { MIN_GAS_LIMIT_DEC } from '../../../send-utils/send.constants';
import { Confirmation } from '../../../types/confirm';
import { TransactionMetaWithDappGasFlag } from '../../../types/gas';
import { useGasTooLowAlerts } from './useGasTooLowAlerts';

const CONFIRMATION_MOCK = genUnapprovedContractInteractionConfirmation({
  chainId: '0x5',
}) as TransactionMetaWithDappGasFlag;

function runHook(confirmation?: Confirmation | TransactionMetaWithDappGasFlag) {
  const state = confirmation
    ? getMockConfirmStateForTransaction(confirmation)
    : getMockConfirmState();
  const response = renderHookWithConfirmContextProvider(
    useGasTooLowAlerts,
    state,
  );

  return response.result.current;
}

describe('useGasTooLowAlerts', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('returns no alerts if no confirmation', () => {
    expect(runHook()).toEqual([]);
  });

  it('returns no alerts if no gas', () => {
    expect(
      runHook({
        ...CONFIRMATION_MOCK,
        txParams: { gas: undefined } as TransactionParams,
      }),
    ).toEqual([]);
  });

  it('returns no alerts at the EIP-2780 minimum gas limit', () => {
    expect(
      runHook({
        ...CONFIRMATION_MOCK,
        txParams: {
          gas: toHex(Number(MIN_GAS_LIMIT_DEC)),
        } as TransactionParams,
      }),
    ).toEqual([]);
  });

  it('returns alert if insufficient gas', () => {
    const alerts = runHook({
      ...CONFIRMATION_MOCK,
      txParams: {
        gas: toHex(Number(MIN_GAS_LIMIT_DEC) - 1),
      } as TransactionParams,
    });

    expect(alerts).toEqual([
      {
        actions: [
          {
            key: AlertActionKey.ShowAdvancedGasFeeModal,
            label: 'Update gas limit',
          },
        ],
        field: RowAlertKey.EstimatedFee,
        isBlocking: true,
        key: 'gasTooLow',
        message:
          'To continue with this transaction, you’ll need to increase the gas limit to 12000 or higher.',
        reason: 'Low gas limit',
        severity: Severity.Warning,
      },
    ]);
  });

  it('returns alert if isDappGasLimitTooLow is true', () => {
    const alerts = runHook({
      ...CONFIRMATION_MOCK,
      isDappGasLimitTooLow: true,
      txParams: {
        gas: '0x5208',
      } as TransactionParams,
    });

    expect(alerts).toEqual([
      {
        actions: [
          {
            key: AlertActionKey.ShowAdvancedGasFeeModal,
            label: 'Update gas limit',
          },
        ],
        field: RowAlertKey.EstimatedFee,
        isBlocking: true,
        key: 'gasTooLow',
        message:
          'This site is suggesting a gas limit below the estimated gas needed. Update the gas limit to avoid transaction failure.',
        reason: 'Low gas limit',
        severity: Severity.Warning,
      },
    ]);
  });

  it('returns no alerts if isDappGasLimitTooLow is falsy and gas meets minimum', () => {
    expect(
      runHook({
        ...CONFIRMATION_MOCK,
        isDappGasLimitTooLow: undefined,
        txParams: {
          gas: '0x5208',
        } as TransactionParams,
      }),
    ).toEqual([]);
  });
});
