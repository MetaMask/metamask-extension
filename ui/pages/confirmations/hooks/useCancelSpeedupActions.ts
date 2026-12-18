import { type TransactionMeta } from '@metamask/transaction-controller';
import { useState, useCallback, useEffect, useRef } from 'react';

import { getErrorMessage } from '../../../../shared/lib/error';
import { isInE2eTest } from '../../../../shared/lib/environment';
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
 * @param isModalOpen - Whether the modal is still open. Dismissing it during
 * the device preflight abandons the submit.
 */
export function useCancelSpeedupActions(
  onClose: () => void,
  transaction: TransactionMeta,
  isModalOpen = true,
) {
  const [error, setError] = useState<CancelSpeedupErrorState | null>(null);
  const submissionGenerationRef = useRef(0);
  useEffect(() => {
    submissionGenerationRef.current += 1;
    return () => {
      submissionGenerationRef.current += 1;
    };
  }, [isModalOpen, transaction.id]);

  const { isHardwareWalletAccount } = useHardwareWalletConfig();
  const { ensureDeviceReadyOrError } = useHardwareWalletActions();
  const { showErrorModal } = useHardwareWalletError();
  const inE2e = isInE2eTest();

  const clearError = useCallback(() => setError(null), []);

  const submitTransaction = useCallback(
    async (action: () => unknown, isCancel: boolean) => {
      setError(null);
      submissionGenerationRef.current += 1;
      const generation = submissionGenerationRef.current;

      // A speed-up re-signs the calldata; a cancel drops it. Any bytes count:
      // zero-filled calldata still needs blind signing on a Ledger.
      const data = transaction.txParams?.data;
      const hasCalldata = Boolean(data) && data !== '0x';
      const ensureDeviceReadyOptions = {
        requireBlindSigning: !isCancel && hasCalldata,
      };

      // The replacement tx is signed right away in the background. The home
      // route doesn't auto-show hardware errors, so surface preflight failures.
      if (!inE2e && isHardwareWalletAccount) {
        const deviceError = await ensureDeviceReadyOrError(
          ensureDeviceReadyOptions,
        );
        if (submissionGenerationRef.current !== generation) {
          return;
        }
        if (deviceError) {
          showErrorModal(deviceError, { ensureDeviceReadyOptions });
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
          showErrorModal(err, { ensureDeviceReadyOptions });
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
