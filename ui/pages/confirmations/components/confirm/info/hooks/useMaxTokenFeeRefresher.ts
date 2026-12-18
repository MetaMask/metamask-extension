import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import {
  type GasFeeToken,
  type SimulationData,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import { BigNumber } from 'bignumber.js';
import { parseStandardTokenTransactionData } from '../../../../../../../shared/lib/transaction.utils';
import { generateERC20TransferData } from '../../../../send-utils/send.utils';
import { getAutomaticGasFeeTokenAddress } from '../../../../utils/gas-fee-token';
import {
  forceUpdateMetamaskState,
  updateEditableParams,
} from '../../../../../../store/actions';
import {
  getGasFeeTokens,
  updateSelectedGasFeeToken,
} from '../../../../../../store/controller-actions/transaction-controller';
import { getUseTransactionSimulations } from '../../../../../../selectors';
import { useConfirmContext } from '../../../../context/confirm';
import { useDispatch } from '../../../../../../store/hooks';
import { useHasInsufficientBalance } from '../../../../hooks/useHasInsufficientBalance';
import { useIsGaslessSupported } from '../../../../hooks/gas/useIsGaslessSupported';
import { useIsMaxTokenFeePending } from '../../../../hooks/send/useIsMaxTokenFeePending';

// Share of the balance used for the fee probe. Small enough that the
// transfer leaves room for the fee, so Sentinel returns the fee token.
const PROBE_FRACTION = 0.1;

// Headroom on the fee, since it can move between estimate and publish.
const GAS_FEE_TOKEN_BUFFER = 1.1;

// Stop hiding the amount if the adjustment never settles.
const SETTLE_TIMEOUT_MS = 15_000;

/**
 * Reduces a max ERC-20 send by the gas fee when the user pays gas in that same
 * token. At Max the transfer spends the whole balance, so Sentinel offers no
 * fee option in that token and the user cannot select it. A probe transfer of
 * a small share of the balance gives the fee, then the amount becomes
 * `currentAmount - fee * buffer`.
 *
 * Progress is kept in `ConfirmContext` so it survives remounts of the info
 * section. The confirmation hides the amount until this hook marks the
 * transaction as settled (see `useIsMaxTokenFeePending`): either no adjustment
 * is needed, or the reduced amount has been resimulated and the token
 * selected as the gas fee token.
 */
export function useMaxTokenFeeRefresher() {
  const dispatch = useDispatch();
  const {
    currentConfirmation: transactionMeta,
    maxTokenFee,
    setMaxTokenFeeAdjustment,
    setMaxTokenFeeSettled,
  } = useConfirmContext<TransactionMeta>();
  const adjustment = maxTokenFee?.adjustment;
  const isPending = useIsMaxTokenFeePending();
  const { hasInsufficientBalance, isNativeBalanceKnown } =
    useHasInsufficientBalance();
  const {
    isSupported: isGaslessSupported,
    isSmartTransaction,
    pending: isGaslessPending,
  } = useIsGaslessSupported();
  const isSimulationEnabled = useSelector(getUseTransactionSimulations);
  const probeStartedRef = useRef<string>();
  // Read by the async probe so a timeout that settles first stops it.
  const isPendingRef = useRef(isPending);
  const feeTokenSelectStartedRef = useRef<string>();

  const {
    chainId,
    excludeNativeTokenForFee,
    gasFeeTokens,
    id: transactionId,
    isGasFeeSponsored,
    selectedGasFeeToken,
    simulationData,
    simulationFails,
    txParams,
  } = transactionMeta ?? {};
  const { data, from, gas, gasPrice, maxFeePerGas, to, value } = txParams ?? {};
  const isGasEstimated = Boolean(gas && (maxFeePerGas || gasPrice));
  const simulationKey = getSimulationKey(gasFeeTokens, simulationData);

  useEffect(() => {
    isPendingRef.current = isPending;
  }, [isPending]);

  useEffect(() => {
    if (!isPending || !transactionId) {
      return undefined;
    }

    const timeout = setTimeout(() => {
      setMaxTokenFeeSettled(transactionId);
    }, SETTLE_TIMEOUT_MS);

    return () => clearTimeout(timeout);
  }, [isPending, setMaxTokenFeeSettled, transactionId]);

  useEffect(() => {
    if (!isPending || !transactionId) {
      return;
    }

    const settle = () => setMaxTokenFeeSettled(transactionId);

    if (adjustment) {
      // Wait for the reduced amount to reach state, then for its resimulation.
      if (data !== adjustment.data) {
        return;
      }

      if (simulationFails) {
        settle();
        return;
      }

      // Fields cleared while the resimulation runs also change the key, so
      // wait for both results before treating it as finished.
      const isResimulated =
        Boolean(gasFeeTokens) &&
        Boolean(simulationData) &&
        simulationKey !== adjustment.simulationKey;

      if (!isResimulated) {
        return;
      }

      // Select the token as the fee token before settling, so the network
      // fee row shows its final value instead of switching after reveal.
      const isTokenOffered = gasFeeTokens?.some(
        (token) => token.tokenAddress.toLowerCase() === to?.toLowerCase(),
      );
      const isTokenSelected =
        selectedGasFeeToken?.toLowerCase() === to?.toLowerCase();

      if (!to || !isTokenOffered || isTokenSelected) {
        settle();
        return;
      }

      if (feeTokenSelectStartedRef.current !== transactionId) {
        feeTokenSelectStartedRef.current = transactionId;

        updateSelectedGasFeeToken(transactionId, to as Hex)
          .then(() => forceUpdateMetamaskState(dispatch))
          .catch(settle);
      }

      return;
    }

    if (probeStartedRef.current === transactionId) {
      return;
    }

    if (!isSimulationEnabled || isGasFeeSponsored) {
      settle();
      return;
    }

    const isSimulationPending = !gasFeeTokens && !simulationFails;

    if (
      isSimulationPending ||
      isGaslessPending ||
      !isGasEstimated ||
      !isNativeBalanceKnown
    ) {
      return;
    }

    if (
      simulationFails ||
      !isGaslessSupported ||
      !hasInsufficientBalance ||
      !data ||
      !from ||
      !to ||
      !chainId ||
      // Another token (or the sent one) can already pay gas at the full
      // amount, so keep the full amount and let it be selected as before.
      getAutomaticGasFeeTokenAddress({
        gasFeeTokens,
        isSmartTransaction,
        excludeNativeTokenForFee,
      })
    ) {
      settle();
      return;
    }

    const parsed = parseStandardTokenTransactionData(data);
    const recipient = parsed?.args?._to as string | undefined;
    const rawAmount = parsed?.args?._value;

    if (!recipient || rawAmount === undefined) {
      settle();
      return;
    }

    const currentAmount = new BigNumber(rawAmount.toString());
    const probeAmount = currentAmount
      .times(PROBE_FRACTION)
      .round(0, BigNumber.ROUND_FLOOR);

    if (!probeAmount.greaterThan(0)) {
      settle();
      return;
    }

    probeStartedRef.current = transactionId;

    const refresh = async () => {
      const probeData = transferData(to, recipient, probeAmount);

      const probeGasFeeTokens = await getGasFeeTokens({
        chainId,
        data: probeData,
        from: from as Hex,
        to: to as Hex,
        value: (value as Hex | undefined) ?? '0x0',
      });

      if (!isPendingRef.current) {
        return;
      }

      const feeToken = probeGasFeeTokens?.find(
        (token) => token.tokenAddress.toLowerCase() === to.toLowerCase(),
      );

      if (!feeToken?.amount) {
        settle();
        return;
      }

      const fee = new BigNumber(feeToken.amount)
        .times(GAS_FEE_TOKEN_BUFFER)
        .round(0, BigNumber.ROUND_UP);
      const newAmount = currentAmount.minus(fee).round(0, BigNumber.ROUND_DOWN);

      if (!newAmount.greaterThan(0) || newAmount.eq(currentAmount)) {
        settle();
        return;
      }

      const newData = transferData(to, recipient, newAmount);

      setMaxTokenFeeAdjustment(transactionId, {
        data: newData,
        simulationKey,
      });

      await dispatch(
        updateEditableParams(transactionId, {
          data: newData,
          updateType: false,
        }),
      );
    };

    refresh().catch(settle);
  }, [
    adjustment,
    chainId,
    data,
    dispatch,
    excludeNativeTokenForFee,
    from,
    gasFeeTokens,
    hasInsufficientBalance,
    isGasEstimated,
    isGasFeeSponsored,
    isGaslessPending,
    isGaslessSupported,
    isNativeBalanceKnown,
    isPending,
    isSimulationEnabled,
    isSmartTransaction,
    selectedGasFeeToken,
    setMaxTokenFeeAdjustment,
    setMaxTokenFeeSettled,
    simulationData,
    simulationFails,
    simulationKey,
    to,
    transactionId,
    value,
  ]);
}

function transferData(
  tokenAddress: string,
  recipient: string,
  amount: BigNumber,
) {
  return generateERC20TransferData({
    toAddress: recipient,
    amount: amount.toString(16),
    sendToken: { address: tokenAddress },
  }) as Hex;
}

function getSimulationKey(
  gasFeeTokens?: GasFeeToken[],
  simulationData?: SimulationData,
): string {
  return JSON.stringify([
    gasFeeTokens?.map(({ tokenAddress, amount }) => [tokenAddress, amount]),
    simulationData?.tokenBalanceChanges?.map(({ address, difference }) => [
      address,
      difference,
    ]),
  ]);
}
