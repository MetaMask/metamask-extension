import { useCallback, useEffect, useRef, useState } from 'react';

import {
  isSolanaAddress,
  isBtcMainnetAddress,
  isStellarAddress,
  isTronAddress,
  isXrplAddress,
} from '../../../../../shared/lib/multichain/accounts';
import { isValidHexAddress } from '../../../../../shared/lib/hexstring-utils';
import { isResolvableName } from '../../../../helpers/utils/util';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { RecipientValidationResult } from '../../types/send';
import {
  validateBtcAddress,
  validateEvmHexAddress,
  validateSolanaAddress,
  validateStellarAddress,
  validateTronAddress,
  validateXrplAddress,
} from '../../utils/sendValidations';
import { useSendContext } from '../../context/send';
import { useSendType } from './useSendType';
import { useNameValidation } from './useNameValidation';
import { useSendAlerts } from './alerts/useSendAlerts';

const VALIDATION_DEBOUNCE_MS = 500;

export const useRecipientValidation = () => {
  const t = useI18nContext();
  const { asset, chainId, to } = useSendContext();
  const {
    isBitcoinSendType,
    isEvmSendType,
    isSolanaSendType,
    isStellarSendType,
    isTronSendType,
    isXrplSendType,
  } = useSendType();
  const { validateName } = useNameValidation();
  const [result, setResult] = useState<RecipientValidationResult>({});
  const validationRequestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const validateRecipient = useCallback(
    async (
      toAddress: string,
      signal?: AbortSignal,
    ): Promise<RecipientValidationResult> => {
      if (!toAddress || !chainId) {
        return {};
      }

      if (signal?.aborted) {
        return {};
      }

      if (isEvmSendType && isValidHexAddress(toAddress)) {
        return validateEvmHexAddress(toAddress, asset?.address);
      }

      if (isSolanaSendType && isSolanaAddress(toAddress)) {
        return validateSolanaAddress(toAddress);
      }

      if (isBitcoinSendType && isBtcMainnetAddress(toAddress)) {
        return validateBtcAddress(toAddress);
      }

      if (isTronSendType && isTronAddress(toAddress)) {
        return validateTronAddress(toAddress);
      }

      if (isStellarSendType && isStellarAddress(toAddress)) {
        return validateStellarAddress(toAddress);
      }

      if (isXrplSendType && isXrplAddress(toAddress)) {
        return validateXrplAddress(toAddress);
      }

      if (isResolvableName(toAddress)) {
        return await validateName(chainId, toAddress, signal);
      }

      return {
        error: 'invalidAddress',
      };
    },
    [
      asset,
      chainId,
      isBitcoinSendType,
      isEvmSendType,
      isSolanaSendType,
      isStellarSendType,
      isTronSendType,
      isXrplSendType,
      validateName,
    ],
  );

  useEffect(() => {
    if (!to || !chainId) {
      return undefined;
    }

    validationRequestIdRef.current += 1;
    const requestId = validationRequestIdRef.current;
    let cancelled = false;

    const timeoutId = setTimeout(() => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = new AbortController();

      validateRecipient(to, abortControllerRef.current.signal)
        .then((validationResult) => {
          if (cancelled || validationRequestIdRef.current !== requestId) {
            return;
          }

          setResult({
            ...validationResult,
            toAddressValidated: to,
          });
        })
        .catch(() => undefined);
    }, VALIDATION_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      abortControllerRef.current?.abort();
    };
  }, [to, chainId, validateRecipient]);

  const { alerts, hasUnacknowledgedAlerts, acknowledgeAlerts } =
    useSendAlerts();

  // A committed result only belongs to the input it was validated for. Once
  // `to` changes or is cleared, the stored result is stale until the next
  // validation commits, so consumers never see it.
  const isResultCurrent =
    Boolean(to && chainId) && result?.toAddressValidated === to;

  return {
    recipientConfusableCharacters: isResultCurrent
      ? result?.confusableCharacters
      : undefined,
    recipientError:
      isResultCurrent && result?.error ? t(result.error) : undefined,
    recipientResolvedLookup: isResultCurrent
      ? result?.resolvedLookup
      : undefined,
    recipientWarning:
      isResultCurrent && result?.warning ? t(result.warning) : undefined,
    resolutionProtocol: isResultCurrent ? result?.protocol : undefined,
    toAddressValidated: isResultCurrent
      ? result?.toAddressValidated
      : undefined,
    isRecipientValidationPending: Boolean(to && chainId && !isResultCurrent),
    alerts,
    hasUnacknowledgedAlerts,
    acknowledgeAlerts,
  };
};
