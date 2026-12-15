import { useEffect, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';

import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { AppReviewBlocker } from '@metamask-previews/app-review-controller';
import { NETWORK_TO_NAME_MAP } from '../../../../../shared/constants/network';
import {
  BlockaidResultType,
  FALSE_POSITIVE_REPORT_BASE_URL,
  SECURITY_PROVIDER_UTM_SOURCE,
} from '../../../../../shared/constants/security-provider';
import { Alert } from '../../../../ducks/confirm-alerts/confirm-alerts';
import ZENDESK_URLS from '../../../../helpers/constants/zendesk-url';
import { useAppReview } from '../../../../hooks/useAppReview';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { SIGNATURE_TRANSACTION_TYPES } from '../../utils';
import { isCorrectDeveloperTransactionType } from '../../../../../shared/lib/confirmation.utils';
import {
  SecurityAlertResponse,
  SignatureRequestType,
} from '../../types/confirm';
import { useConfirmContext } from '../../context/confirm';
import useCurrentSignatureSecurityAlertResponse from '../useCurrentSignatureSecurityAlertResponse';
import { useSendingAssetsFiatTotal } from './useSendingAssetsFiatTotal';
import { normalizeProviderAlert } from './utils';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const zlib = require('zlib');

export const ALERT_RESULT_TYPES = [
  BlockaidResultType.Malicious,
  BlockaidResultType.Warning,
  BlockaidResultType.Errored,
] as BlockaidResultType[];

type SecurityAlertResponsesState = {
  metamask: {
    signatureSecurityAlertResponses: Record<string, SecurityAlertResponse>;
    transactions: TransactionMeta[];
  };
};

const useBlockaidAlerts = (): Alert[] => {
  const t = useI18nContext();
  const { currentConfirmation } = useConfirmContext();
  const sendingFiatTotal = useSendingAssetsFiatTotal();
  const { recordBlocker } = useAppReview();
  const recordedSecurityAlertIdRef = useRef<string | null>(null);

  const securityAlertId = (
    currentConfirmation?.securityAlertResponse as SecurityAlertResponse
  )?.securityAlertId as string;

  const transactionType = currentConfirmation?.type as TransactionType;

  const signatureSecurityAlertResponse =
    useCurrentSignatureSecurityAlertResponse();

  const transactionSecurityAlertResponse = useSelector(
    (state: SecurityAlertResponsesState) =>
      state.metamask.transactions.find(
        (transaction) =>
          // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31973
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (transaction.securityAlertResponse as any)?.securityAlertId ===
          securityAlertId,
      )?.securityAlertResponse,
  );

  const securityAlertResponse =
    signatureSecurityAlertResponse || transactionSecurityAlertResponse;

  const isTransactionTypeSupported =
    isCorrectDeveloperTransactionType(transactionType) ||
    SIGNATURE_TRANSACTION_TYPES.includes(transactionType);

  const shouldShowAlert = ALERT_RESULT_TYPES.includes(
    securityAlertResponse?.result_type as BlockaidResultType,
  );

  useEffect(() => {
    if (
      !isTransactionTypeSupported ||
      !shouldShowAlert ||
      !securityAlertId ||
      recordedSecurityAlertIdRef.current === securityAlertId
    ) {
      return;
    }

    recordedSecurityAlertIdRef.current = securityAlertId;
    recordBlocker(AppReviewBlocker.SecurityAlert).catch(() => undefined);
  }, [
    isTransactionTypeSupported,
    recordBlocker,
    securityAlertId,
    shouldShowAlert,
  ]);

  let stringifiedJSONData: string | undefined;

  if (securityAlertResponse && currentConfirmation) {
    const {
      block,
      features,
      reason,
      result_type: resultType,
    } = securityAlertResponse as SecurityAlertResponse;
    const { chainId, msgParams, origin, type, txParams } =
      currentConfirmation as SignatureRequestType & TransactionMeta;

    const isFailedResultType = resultType === BlockaidResultType.Errored;

    const reportData = {
      blockNumber: block,
      chain: (NETWORK_TO_NAME_MAP as Record<string, string>)[chainId],
      classification: isFailedResultType ? 'error' : reason,
      domain: origin ?? msgParams?.origin ?? origin,
      jsonRpcMethod: type,
      jsonRpcParams: JSON.stringify(txParams ?? msgParams),
      resultType: isFailedResultType ? BlockaidResultType.Errored : resultType,
      reproduce: JSON.stringify(features),
    };

    stringifiedJSONData = JSON.stringify(reportData);
  }

  return useMemo<Alert[]>(() => {
    if (
      !isTransactionTypeSupported ||
      !shouldShowAlert ||
      !securityAlertResponse
    ) {
      return [];
    }

    let reportUrl: string = ZENDESK_URLS.SUPPORT_URL;
    if (stringifiedJSONData) {
      const encodedData =
        zlib?.gzipSync?.(stringifiedJSONData) ?? stringifiedJSONData;

      reportUrl = `${FALSE_POSITIVE_REPORT_BASE_URL}?data=${encodeURIComponent(
        encodedData.toString('base64'),
      )}&utm_source=${SECURITY_PROVIDER_UTM_SOURCE}`;
    }

    return [
      normalizeProviderAlert(
        securityAlertResponse,
        t,
        reportUrl,
        sendingFiatTotal,
      ),
    ];
  }, [
    isTransactionTypeSupported,
    shouldShowAlert,
    securityAlertResponse,
    stringifiedJSONData,
    sendingFiatTotal,
    t,
  ]);
};

export default useBlockaidAlerts;
