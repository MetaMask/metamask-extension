import { useMemo } from 'react';
import { NameType } from '@metamask/name-controller';
import { TransactionMeta } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';

import { useI18nContext } from '../../../../hooks/useI18nContext';
import { useConfirmContext } from '../../context/confirm';
import {
  isEip712PrimaryTypeField,
  isSignatureTransactionType,
  parseSanitizeTypedDataMessage,
} from '../../utils';
import { SignatureRequestType } from '../../types/confirm';
import {
  parseApprovalTransactionData,
  parseTypedDataMessage,
  resolveApprovalTokenContractAddress,
} from '../../../../../shared/lib/transaction.utils';
import { PRIMARY_TYPES_PERMIT } from '../../../../../shared/constants/signatures';
import { Alert } from '../../../../ducks/confirm-alerts/confirm-alerts';
import { RowAlertKey } from '../../../../components/app/confirm/info/row/constants';
import { useTrustSignals } from '../../../../hooks/useTrustSignals';
import { DAI_CONTRACT_ADDRESS } from '../../components/confirm/info/shared/constants';
import { useAsyncResult } from '../../../../hooks/useAsync';
import { getTokenStandardAndDetailsByChain } from '../../../../store/actions';
import { TokenStandard } from '../../../../../shared/constants/transaction';
import {
  buildTrustSignalAlerts,
  buildTrustSignalRequests,
  TrustSignalAlertTarget,
} from './utils';

function isZeroAmount(amount: string | number | undefined): boolean {
  return amount === '0' || amount === 0;
}

enum AlertSkipReason {
  None = 'none',
  ZeroValue = 'zero-value',
  ZeroValueUnlessNFT = 'zero-value-unless-nft',
}

function getAlertSkipReason(
  currentConfirmation: TransactionMeta | SignatureRequestType | undefined,
): AlertSkipReason {
  if (!currentConfirmation) {
    return AlertSkipReason.None;
  }

  // Approval transactions
  const transactionMeta = currentConfirmation as TransactionMeta;
  const txData = transactionMeta.txParams?.data;

  if (txData) {
    const approvalData = parseApprovalTransactionData(txData as `0x${string}`);
    if (approvalData?.isRevokeAll) {
      return AlertSkipReason.ZeroValue;
    }
    if (approvalData?.amountOrTokenId?.isZero()) {
      return AlertSkipReason.ZeroValueUnlessNFT;
    }
    return AlertSkipReason.None;
  }

  // Permit signatures
  if (
    !isSignatureTransactionType(currentConfirmation) ||
    currentConfirmation.type !== 'eth_signTypedData'
  ) {
    return AlertSkipReason.None;
  }

  const signatureRequest = currentConfirmation as SignatureRequestType;
  const msgData = signatureRequest.msgParams?.data as string;
  if (!msgData) {
    return AlertSkipReason.None;
  }

  const { primaryType } = parseTypedDataMessage(msgData);
  const isPermit = PRIMARY_TYPES_PERMIT.some((type) => type === primaryType);
  if (!isPermit) {
    return AlertSkipReason.None;
  }

  const { message, domain, types } = parseSanitizeTypedDataMessage(msgData);
  const isDaiPermit =
    isEip712PrimaryTypeField(types, primaryType, 'allowed', 'bool') &&
    isEip712PrimaryTypeField(
      types,
      'EIP712Domain',
      'verifyingContract',
      'address',
    ) &&
    typeof domain.verifyingContract === 'string' &&
    domain.verifyingContract.toLowerCase() ===
      DAI_CONTRACT_ADDRESS.toLowerCase();
  const hasErc2612Value = isEip712PrimaryTypeField(
    types,
    primaryType,
    'value',
    'uint256',
  );

  const isZeroValuePermit = isDaiPermit
    ? message.allowed === false // DAI uses `allowed` boolean
    : hasErc2612Value && isZeroAmount(message.value); // Standard EIP-2612 uses `value`

  return isZeroValuePermit ? AlertSkipReason.ZeroValue : AlertSkipReason.None;
}

/**
 * Hook to generate alerts for spender addresses in approval transactions and permit signatures.
 * Supports both warning and malicious states using the trust signals system.
 * Skips alerts for zero-value operations (revocations or zero-amount permits) since they pose no risk.
 *
 * @returns Array of alerts for spender addresses
 */
export function useSpenderAlerts(): Alert[] {
  const t = useI18nContext();
  const { currentConfirmation } = useConfirmContext();

  const { alertSkipReason, tokenAddressOverride } = useMemo(() => {
    const reason = getAlertSkipReason(currentConfirmation);

    if (reason === AlertSkipReason.ZeroValueUnlessNFT && currentConfirmation) {
      const transactionMeta = currentConfirmation as TransactionMeta;
      const txData = transactionMeta.txParams?.data;
      if (txData) {
        const approvalData = parseApprovalTransactionData(
          txData as `0x${string}`,
        );
        if (approvalData?.tokenAddress) {
          return {
            alertSkipReason: reason,
            tokenAddressOverride: approvalData.tokenAddress,
          };
        }
      }
    }

    return { alertSkipReason: reason, tokenAddressOverride: undefined };
  }, [currentConfirmation]);

  const transactionMeta = currentConfirmation as TransactionMeta;
  const { value: txToTokenDetails, pending: isTxToTokenDetailsPending } =
    useAsyncResult(async () => {
      if (tokenAddressOverride || !transactionMeta?.txParams) {
        return null;
      }
      return await getTokenStandardAndDetailsByChain(
        resolveApprovalTokenContractAddress(transactionMeta) as string,
        transactionMeta.txParams.from as string,
        undefined,
        transactionMeta.chainId as string,
      );
    }, [tokenAddressOverride, transactionMeta]);
  const { value: tokenDetails, pending: isTokenDetailsPending } =
    useAsyncResult(async () => {
      if (!tokenAddressOverride) {
        return null;
      }
      return await getTokenStandardAndDetailsByChain(
        tokenAddressOverride,
        transactionMeta?.txParams?.from as string,
        undefined,
        transactionMeta?.chainId as string,
      );
    }, [
      tokenAddressOverride,
      transactionMeta?.txParams?.from,
      transactionMeta?.chainId,
    ]);

  const isSafeToSkipAlert = useMemo(() => {
    if (alertSkipReason === AlertSkipReason.ZeroValue) {
      return true;
    }
    if (alertSkipReason === AlertSkipReason.ZeroValueUnlessNFT) {
      if (tokenAddressOverride) {
        const isNFT = tokenDetails?.standard !== TokenStandard.ERC20;
        return !isTokenDetailsPending && !isNFT;
      }
      return (
        !isTxToTokenDetailsPending &&
        txToTokenDetails?.standard === TokenStandard.ERC20
      );
    }
    return false;
  }, [
    alertSkipReason,
    tokenAddressOverride,
    tokenDetails,
    isTokenDetailsPending,
    txToTokenDetails,
    isTxToTokenDetailsPending,
  ]);

  const spenderAddresses = useMemo(() => {
    if (!currentConfirmation) {
      return [];
    }

    const addresses: TrustSignalAlertTarget[] = [];

    // Handle approval transactions
    const txMeta = currentConfirmation as TransactionMeta;
    const txData = txMeta.txParams?.data;

    if (txData) {
      const approvalData = parseApprovalTransactionData(
        txData as `0x${string}`,
      );
      if (approvalData?.spender) {
        addresses.push({ address: approvalData.spender });
      }
    }

    txMeta?.nestedTransactions?.forEach((nested, index) => {
      if (nested.data) {
        const nestedApprovalData = parseApprovalTransactionData(
          nested.data as `0x${string}`,
        );
        if (nestedApprovalData?.spender) {
          addresses.push({
            address: nestedApprovalData.spender,
            nestedTransactionIndex: index,
          });
        }
      }
    });

    // Handle permit signatures
    if (
      isSignatureTransactionType(currentConfirmation) &&
      currentConfirmation.type === 'eth_signTypedData'
    ) {
      const signatureRequest = currentConfirmation as SignatureRequestType;
      const msgData = signatureRequest.msgParams?.data as string;

      if (msgData) {
        const { primaryType } = parseTypedDataMessage(msgData);

        if (PRIMARY_TYPES_PERMIT.some((type) => type === primaryType)) {
          const { message, types } = parseSanitizeTypedDataMessage(msgData);
          if (
            isEip712PrimaryTypeField(
              types,
              primaryType,
              'spender',
              'address',
            ) &&
            message.spender
          ) {
            addresses.push({ address: message.spender });
          }
        }
      }
    }

    return addresses;
  }, [currentConfirmation]);

  const trustSignalsRequests = useMemo(() => {
    return buildTrustSignalRequests(
      spenderAddresses,
      currentConfirmation?.chainId as Hex | undefined,
    );
  }, [spenderAddresses, currentConfirmation?.chainId]);

  const trustSignals = useTrustSignals(trustSignalsRequests);

  return useMemo(() => {
    if (spenderAddresses.length === 0 || isSafeToSkipAlert) {
      return [];
    }

    return buildTrustSignalAlerts({
      targets: spenderAddresses,
      trustSignals,
      field: RowAlertKey.Spender,
      keyPrefix: 'spenderTrustSignal',
      t,
    });
  }, [spenderAddresses, isSafeToSkipAlert, trustSignals, t]);
}
