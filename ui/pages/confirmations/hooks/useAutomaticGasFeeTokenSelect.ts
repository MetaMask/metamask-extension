import { TransactionMeta } from '@metamask/transaction-controller';
import { useCallback, useState } from 'react';

import { NATIVE_TOKEN_ADDRESS } from '../../../../shared/constants/transaction';
import { useAsyncResult } from '../../../hooks/useAsync';
import { forceUpdateMetamaskState } from '../../../store/actions';
import { updateSelectedGasFeeToken } from '../../../store/controller-actions/transaction-controller';
import { useConfirmContext } from '../context/confirm';
import { useDispatch } from '../../../store/hooks';
import { useIsGaslessSupported } from './gas/useIsGaslessSupported';
import { useHasInsufficientBalance } from './useHasInsufficientBalance';
import { useTransactionEventFragment } from './useTransactionEventFragment';
import { useIsMaxTokenFeePending } from './send/useIsMaxTokenFeePending';

export function useAutomaticGasFeeTokenSelect() {
  const dispatch = useDispatch();
  const {
    isSupported: isGaslessSupported,
    isSmartTransaction,
    pending,
  } = useIsGaslessSupported();
  const [firstCheck, setFirstCheck] = useState(true);

  const { currentConfirmation: transactionMeta } =
    useConfirmContext<TransactionMeta>();

  const { hasInsufficientBalance, isNativeBalanceKnown } =
    useHasInsufficientBalance();
  const { updateTransactionEventFragment } = useTransactionEventFragment();
  // A max token send may still reduce its amount, which changes the
  // gas fee tokens on offer, so wait for the final simulation.
  const isMaxTokenFeePending = useIsMaxTokenFeePending();

  const {
    gasFeeTokens,
    id: transactionId,
    selectedGasFeeToken,
    excludeNativeTokenForFee,
  } = transactionMeta;

  let firstGasFeeTokenAddress = gasFeeTokens?.[0]?.tokenAddress;

  if (
    (!isSmartTransaction || excludeNativeTokenForFee) &&
    firstGasFeeTokenAddress === NATIVE_TOKEN_ADDRESS
  ) {
    firstGasFeeTokenAddress = gasFeeTokens?.[1]?.tokenAddress;
  }

  const selectFirstToken = useCallback(async () => {
    await updateSelectedGasFeeToken(transactionId, firstGasFeeTokenAddress);
    await forceUpdateMetamaskState(dispatch);
  }, [dispatch, transactionId, firstGasFeeTokenAddress]);

  const isGaslessSupportedAndFinished = isGaslessSupported && !pending;

  /**
   * Selecting first gas fee token when `selectedGasFeeToken` is set but
   * actually doesn't exist in the gasFeeTokens list.
   * Since this logic is introduced with Tempo we use `excludeNativeTokenForFee`
   * (only be set for Tempo as of now) to reduce regression risks.
   */
  const hasSelectedGasFeeTokenNotInList =
    excludeNativeTokenForFee &&
    selectedGasFeeToken &&
    !gasFeeTokens?.find(
      ({ tokenAddress }) =>
        tokenAddress.toLocaleLowerCase() ===
        selectedGasFeeToken.toLocaleLowerCase(),
    );

  const shouldSelectForInsufficientNativeBalance =
    isGaslessSupportedAndFinished &&
    isNativeBalanceKnown &&
    hasInsufficientBalance &&
    !selectedGasFeeToken;

  const shouldSelect =
    Boolean(firstGasFeeTokenAddress) &&
    (shouldSelectForInsufficientNativeBalance ||
      hasSelectedGasFeeTokenNotInList);

  useAsyncResult(async () => {
    if (
      !gasFeeTokens ||
      !transactionId ||
      !firstCheck ||
      isMaxTokenFeePending
    ) {
      return;
    }

    if (shouldSelect) {
      await selectFirstToken();
      const automaticFeeTokenSelected = gasFeeTokens?.find(
        ({ tokenAddress }) => tokenAddress === firstGasFeeTokenAddress,
      )?.symbol;
      updateTransactionEventFragment(
        {
          properties: {
            ...(shouldSelectForInsufficientNativeBalance
              ? {
                  // eslint-disable-next-line @typescript-eslint/naming-convention
                  gas_insufficient_native_asset: true,
                }
              : {}),
            // eslint-disable-next-line @typescript-eslint/naming-convention
            gas_payment_token_default: true,
            // eslint-disable-next-line @typescript-eslint/naming-convention
            gas_payment_token_default_symbol: automaticFeeTokenSelected,
          },
        },
        transactionId,
      );
      setFirstCheck(false);
    }
  }, [
    shouldSelect,
    selectFirstToken,
    firstCheck,
    gasFeeTokens,
    isMaxTokenFeePending,
    transactionId,
    updateTransactionEventFragment,
    firstGasFeeTokenAddress,
    shouldSelectForInsufficientNativeBalance,
  ]);
}
