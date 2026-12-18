import { useCallback, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import type { Hex } from '@metamask/byte-utils';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';
import { Interface } from '@ethersproject/abi';
import { useConfirmContext } from '../../context/confirm';
import { toAssetId } from '../../../../../shared/lib/asset-utils';
import { parseStandardTokenTransactionData } from '../../../../../shared/lib/transaction.utils';
import {
  getMoneyAccountFlow,
  MoneyAccountFlow,
} from '../../../../../shared/lib/money/money-account-flow';
import { getAssetsInfo } from '../../../../selectors/assets';
import { getTokenTransferData } from '../../utils/transaction-pay';
import { updateEditableParams } from '../../../../store/actions';
import { updateAtomicBatchData } from '../../../../store/controller-actions/transaction-controller';
import {
  updateMoneyAccountDepositAmount,
  updateMoneyAccountWithdrawAmount,
} from '../../../../store/controller-actions/transaction-pay-controller';
import { useTransactionPayPrimaryRequiredToken } from '../pay/useTransactionPayData';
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

type AssetsInfoState = Parameters<typeof getAssetsInfo>[0];

function useDecimals(
  to: string | undefined,
  chainId: Hex | undefined,
): number | undefined {
  const primaryRequiredToken = useTransactionPayPrimaryRequiredToken();
  const assetId = useMemo(
    () => (to && chainId ? toAssetId(to, chainId) : undefined),
    [to, chainId],
  );
  const assetInfoDecimals = useSelector((state: AssetsInfoState) =>
    assetId ? getAssetsInfo(state)[assetId]?.decimals : undefined,
  );

  return primaryRequiredToken?.decimals ?? assetInfoDecimals;
}

export function useUpdateTokenAmount(): {
  amountRaw?: string;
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

  const accountOverride = useTransactionAccountOverride();
  const decimals = useDecimals(to, transactionMeta?.chainId);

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

      if (!data || !to || decimals === undefined) {
        return;
      }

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
      dispatch,
      moneyAccountFlow,
      nestedCallIndex,
      to,
      transactionId,
    ],
  );

  return {
    amountRaw: data && to ? amountRaw : undefined,
    isUpdating,
    updateTokenAmount,
  };
}
