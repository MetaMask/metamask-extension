import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { encodeEvmAssetId } from '../../../../../shared/lib/transaction/pay-token';
import { selectPrimaryMoneyAccount } from '../../../../selectors/money-account';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/money/money-account-feature-flags';
import { updateTransactionPaymentToken } from '../../../../store/controller-actions/transaction-pay-controller';
import { getMoneyAccountPayToken } from '../../utils/money-account-pay-token';
import { applyMoneyAccountOverride } from '../../utils/transaction-pay';
import { useTransactionMetadataRequestOptional } from '../transactions/useTransactionMetadataRequest';
import { useIsMoneyAccountFlagDefault } from './useIsMoneyAccountFlagDefault';
import { useIsMoneyAccountPerpsNavigation } from './useIsMoneyAccountPerpsNavigation';

/**
 * Applies the Money Account payment override when either:
 * - `defaultPaySelectedSection` selects it for this confirmation type, or
 * - the confirmation was opened with `payWithOption=money_account`
 * (Money Account → Perps / Predict) and that route is flag-enabled.
 *
 * Runs once per transaction id so later user picks (crypto, other assets)
 * are not overwritten.
 *
 * @param options - Options.
 * @param options.disable - When true, applies no Money Account default, for a
 * confirmation that Money Account cannot fund.
 */
export function useDefaultPaySelectedSection({
  disable = false,
}: { disable?: boolean } = {}): void {
  const transactionMeta = useTransactionMetadataRequestOptional();
  const moneyAccount = useSelector(selectPrimaryMoneyAccount);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const isDefaultMoneyAccount = useIsMoneyAccountFlagDefault();
  const isMoneyAccountNavigation = useIsMoneyAccountPerpsNavigation();
  const appliedRef = useRef<string | undefined>(undefined);
  const transactionId = transactionMeta?.id;

  useEffect(() => {
    if (
      disable ||
      (!isDefaultMoneyAccount && !isMoneyAccountNavigation) ||
      !transactionId ||
      appliedRef.current === transactionId
    ) {
      return;
    }

    appliedRef.current = transactionId;

    applyMoneyAccountOverride(
      transactionId,
      moneyAccount?.address,
      transactionMeta,
    );

    if (isDefaultMoneyAccount) {
      const moneyAccountPayToken = getMoneyAccountPayToken(vaultConfig);

      updateTransactionPaymentToken({
        transactionId,
        assetId: encodeEvmAssetId(moneyAccountPayToken),
      }).catch((error) => {
        console.error('Failed to set the Money Account pay token', error);
      });
    }
  }, [
    disable,
    isDefaultMoneyAccount,
    isMoneyAccountNavigation,
    moneyAccount?.address,
    transactionId,
    transactionMeta,
    vaultConfig,
  ]);
}
