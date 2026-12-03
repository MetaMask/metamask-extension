import { type TransactionMeta } from '@metamask/transaction-controller';
import { useState, useCallback } from 'react';

import { getErrorMessage } from '../../../../shared/lib/error';
import { isInE2eTest } from '../../../../shared/lib/environment';
import { isEmptyHexString } from '../../../../shared/lib/hexstring-utils';
import {
  isHardwareWalletError,
  isUserRejectedHardwareWalletError,
  useHardwareWalletActions,
  useHardwareWalletConfig,
  useHardwareWalletError,
} from '../../../contexts/hardware-wallets';

type CancelSpeedupErrorState = {
  message: string;
  isCancel: boolean;
};

/**
 * Manages the submit-with-error-handling for the cancel/speed-up flow.
 *
 * Encapsulates error state, the async submit logic (device preflight, close
 * modal, await the thunk, surface failures), and the error-clearing callback
 * so consuming components only deal with plain values and simple callbacks.
 *
 * @param onClose - Callback that closes the cancel/speed-up modal.
 * @param transaction - Transaction being cancelled or sped up.
 */
export function useCancelSpeedupActions(
  onClose: () => void,
  transaction: TransactionMeta,
) {
  const [error, setError] = useState<CancelSpeedupErrorState | null>(null);
  const { isHardwareWalletAccount } = useHardwareWalletConfig();
  const { ensureDeviceReadyOrError } = useHardwareWalletActions();
  const { showErrorModal } = useHardwareWalletError();
  const inE2e = isInE2eTest();

  const clearError = useCallback(() => setError(null), []);

  const submitTransaction = useCallback(
    async (action: () => unknown, isCancel: boolean) => {
      setError(null);

      // The replacement tx is signed right away in the background. The home
      // route doesn't auto-show hardware errors, so surface preflight failures.
      if (!inE2e && isHardwareWalletAccount) {
        // A speed-up re-signs the calldata; a cancel drops it.
        const hasCalldata = !isEmptyHexString(
          transaction.txParams?.data ?? '0x',
        );
        const deviceError = await ensureDeviceReadyOrError({
          requireBlindSigning: !isCancel && hasCalldata,
        });
        if (deviceError) {
          showErrorModal(deviceError);
          return;
        }
      }

      onClose();
      try {
        await Promise.resolve(action());
      } catch (err) {
        // Rejections stay on the generic toast: the error modal ignores them.
        if (
          isHardwareWalletError(err) &&
          !isUserRejectedHardwareWalletError(err)
        ) {
          showErrorModal(err);
          return;
        }
        setError({ message: getErrorMessage(err), isCancel });
      }
    },
    [
      ensureDeviceReadyOrError,
      inE2e,
      isHardwareWalletAccount,
      onClose,
      showErrorModal,
      transaction.txParams?.data,
    ],
  );

  return { error, clearError, submitTransaction };
}
