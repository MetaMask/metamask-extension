import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Hex } from '@metamask/utils';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';
import { Interface } from '@ethersproject/abi';
import { useConfirmContext } from '../../context/confirm';
import { parseStandardTokenTransactionData } from '../../../../../shared/lib/transaction.utils';
import {
  getMoneyAccountFlow,
  MoneyAccountFlow,
} from '../../../../../shared/lib/money/money-account-flow';
import { getTokenTransferData } from '../../utils/transaction-pay';
import { updateEditableParams } from '../../../../store/actions';
import { updateAtomicBatchData } from '../../../../store/controller-actions/transaction-controller';
import {
  updateMoneyAccountDepositAmount,
  updateMoneyAccountWithdrawAmount,
} from '../../../../store/controller-actions/transaction-pay-controller';
import { useTransactionPayPrimaryRequiredToken } from '../pay/useTransactionPayData';
import { useGetTokenStandardAndDetails } from '../useGetTokenStandardAndDetails';
import { useDispatch } from '../../../../store/hooks';
import { useTransactionAccountOverride } from './useTransactionAccountOverride';

const ERC20_ABI = ['function transfer(address to, uint256 amount)'];
let erc20Interface: Interface | null = null;

function getErc20Interface(): Interface {
  if (!erc20Interface) {
    erc20Interface = new Interface(ERC20_ABI);
  }
  return erc20Interface;
}

function calcTokenValue(value: string, decimals: number): BigNumber {
  const multiplier = new BigNumber(10).pow(decimals);
  return new BigNumber(String(value)).times(multiplier);
}

type PendingAmountUpdate = {
  transactionId: string;
  fromAmountRaw: string;
};

export function useUpdateTokenAmount({
  disablePay = false,
}: {
  disablePay?: boolean;
} = {}): {
  amountRaw?: string;
  decimals?: number;
  isUpdating: boolean;
  updateTokenAmount: (amountHuman: string) => void;
} {
  const dispatch = useDispatch();
  const { currentConfirmation: transactionMeta } =
    useConfirmContext<TransactionMeta>();

  const transactionId = transactionMeta?.id ?? '';
  const [pendingUpdate, setPendingUpdate] =
    useState<PendingAmountUpdate | null>(null);

  const {
    data,
    to,
    index: nestedCallIndex,
  } = useMemo(
    () =>
      getTokenTransferData(transactionMeta) ?? {
        data: undefined,
        to: undefined,
        index: undefined,
      },
    [transactionMeta],
  );

  const primaryRequiredToken = useTransactionPayPrimaryRequiredToken();
  const accountOverride = useTransactionAccountOverride();
  const shouldLookupTokenDecimals =
    disablePay &&
    Boolean(data && to) &&
    primaryRequiredToken?.decimals === undefined;
  const tokenDetails = useGetTokenStandardAndDetails(
    shouldLookupTokenDecimals ? to : undefined,
    shouldLookupTokenDecimals ? transactionMeta?.chainId : undefined,
  );
  const tokenDetailsDecimals =
    tokenDetails && 'decimalsNumber' in tokenDetails
      ? tokenDetails.decimalsNumber
      : undefined;

  const decimals = primaryRequiredToken?.decimals ?? tokenDetailsDecimals;
  const deferredUpdateRef = useRef<{
    amountHuman: string;
    transactionId: string;
  } | null>(null);

  const amountRaw = useMemo(() => {
    if (!data) {
      return '0';
    }
    const transactionData = parseStandardTokenTransactionData(data);
    const value = transactionData?.args?._value;
    if (!value) {
      return '0';
    }
    return new BigNumber(value.toString()).toString(10);
  }, [data]);

  const isUpdating =
    pendingUpdate !== null &&
    pendingUpdate.transactionId === transactionId &&
    amountRaw === pendingUpdate.fromAmountRaw;

  const moneyAccountFlow = useMemo(
    () => getMoneyAccountFlow(transactionMeta),
    [transactionMeta],
  );

  const updateTokenAmount = useCallback(
    (amountHuman: string) => {
      // Money deposits are a placeholder approve + deposit batch with no
      // transfer calldata to parse. The background commit re-encodes both
      // calls and writes requiredAssets so TransactionPayController can
      // fetch quotes. Without this, typed amounts stay in local UI state.
      if (moneyAccountFlow === MoneyAccountFlow.Deposit) {
        updateMoneyAccountDepositAmount(transactionId, amountHuman).catch(
          (error) => {
            console.error(
              'Failed to update money account deposit amount',
              error,
            );
          },
        );
        return;
      }

      // Placeholder withdraw + transfer batch has no calldata to parse. The
      // background commit re-encodes both calls (vault rate + recipient).
      // Confirm patches the returned hexes onto the approval clone.
      if (moneyAccountFlow === MoneyAccountFlow.Withdraw) {
        updateMoneyAccountWithdrawAmount(
          transactionId,
          amountHuman,
          accountOverride,
        ).catch((error) => {
          console.error(
            'Failed to update money account withdrawal amount',
            error,
          );
        });
        return;
      }

      if (!data || !to) {
        return;
      }

      if (decimals === undefined) {
        if (disablePay) {
          deferredUpdateRef.current = { amountHuman, transactionId };
        }
        return;
      }

      deferredUpdateRef.current = null;

      const newAmountRaw = calcTokenValue(amountHuman, decimals).round(
        0,
        BigNumber.ROUND_UP,
      );

      if (newAmountRaw.eq(amountRaw)) {
        return;
      }

      const transactionData = parseStandardTokenTransactionData(data);
      const recipient = transactionData?.args?._to as string;

      const newData = getErc20Interface().encodeFunctionData('transfer', [
        recipient,
        `0x${newAmountRaw.toString(16)}`,
      ]) as Hex;

      setPendingUpdate({ transactionId, fromAmountRaw: amountRaw });

      if (nestedCallIndex !== undefined) {
        updateAtomicBatchData({
          transactionId,
          transactionIndex: nestedCallIndex,
          transactionData: newData,
        }).catch((error) => {
          console.error(
            'Failed to update token amount in nested transaction',
            error,
          );
        });

        return;
      }

      dispatch(
        updateEditableParams(transactionId, {
          data: newData,
          updateType: false,
        }),
      );
    },
    [
      accountOverride,
      amountRaw,
      data,
      decimals,
      disablePay,
      dispatch,
      moneyAccountFlow,
      nestedCallIndex,
      to,
      transactionId,
    ],
  );

  useEffect(() => {
    const deferred = deferredUpdateRef.current;
    if (!disablePay || !deferred || decimals === undefined) {
      return;
    }

    deferredUpdateRef.current = null;
    if (deferred.transactionId === transactionId) {
      updateTokenAmount(deferred.amountHuman);
    }
  }, [decimals, disablePay, transactionId, updateTokenAmount]);

  return {
    amountRaw: data && to ? amountRaw : undefined,
    decimals,
    isUpdating,
    updateTokenAmount,
  };
}
