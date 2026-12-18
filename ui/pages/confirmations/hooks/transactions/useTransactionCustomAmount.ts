import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { debounce, type DebouncedFunc } from 'lodash';
import { BigNumber } from 'bignumber.js';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/utils';
import {
  setTransactionPayAtomic,
  setIsMaxAmount,
  setLastMoneyAccountWithdrawAmount,
} from '../../../../store/controller-actions/transaction-pay-controller';
import { upsertTransactionUIMetricsFragment } from '../../../../store/actions';
import { hasTransactionType } from '../../../../../shared/lib/transactions.utils';
import { useMoneyAccountWithdrawableFiat } from '../../../../hooks/money/useMoneyAccountWithdrawableFiat';
import {
  selectPaymentOverrideByTransactionId,
  type TransactionPayState,
} from '../../../../selectors/transactionPayController';
import { useTokenFiatRate } from '../tokens/useTokenFiatRates';
import { useConfirmContext } from '../../context/confirm';
import {
  selectRelayAtomicMaxEnabled,
  selectRelayFixedSpread,
} from '../../selectors/feature-flags';
import { isSubsidizedRoute } from '../../utils/relay-fixed-spread';
import { usePayWithNoFeeToken } from '../pay/usePayWithNoFeeToken';
import { useTransactionPayToken } from '../pay/useTransactionPayToken';
import { usePayTokenAccountBalance } from '../pay/usePayTokenAccountBalance';
import {
  useIsTransactionPayLoading,
  useTransactionPayIsMaxAmount,
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayTotals,
} from '../pay/useTransactionPayData';
import { getTokenAddress } from '../../utils/transaction-pay';
import { decodePaymentTokenAssetId } from '../../../../../shared/lib/transaction/pay-token';
import {
  MUSD_CONVERSION_DEFAULT_CHAIN_ID,
  MUSD_TOKEN_ADDRESS,
} from '../../constants/musd';
import { useAccountTokensLoading } from '../send/useAccountTokensLoading';
import { DepositPrefillStatus, useDepositPrefill } from './useDepositPrefill';
import { useTransactionAccountOverride } from './useTransactionAccountOverride';
import {
  getAmountInputType,
  useTransactionCustomAmountPercentageMetrics,
} from './useTransactionCustomAmountPercentageMetrics';
import {
  MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX,
  useSnapAmountToMax,
} from './useSnapAmountToMax';
import { useUpdateTokenAmount } from './useUpdateTokenAmount';

export const MAX_LENGTH = 28;
const DEBOUNCE_DELAY = 500;

export function useTransactionCustomAmount({
  currency,
  disablePay = false,
  disableUpdate = false,
  balanceUsdOverride,
  isMaxAvailable = false,
  prefillMaxOnLoad = false,
}: {
  currency?: string;
  disablePay?: boolean;
  disableUpdate?: boolean;
  /**
   * Whether the Max shortcut is offered. When true, a typed amount equal to
   * the displayed balance is committed as Max once the input settles.
   */
  isMaxAvailable?: boolean;
  /**
   * Optional caller-provided balance (USD) used as the source for
   * `updatePendingAmountPercentage`. When provided, takes precedence over the
   * default `payToken.balanceUsd`. Lets callers like Perps Withdraw supply a
   * non-pay-token balance (e.g. Perps available balance) without coupling the
   * shared hook to those flows.
   */
  balanceUsdOverride?: number;
  /**
   * When true, the amount field is pre-filled with the max balance once it is
   * available, unless the user has already edited it.
   */
  prefillMaxOnLoad?: boolean;
} = {}) {
  const [isInputChanged, setInputChanged] = useState(false);
  const [amountHumanDebounced, setAmountHumanDebounced] = useState('0');

  const { currentConfirmation: transactionMeta, setIsAmountPending } =
    useConfirmContext<TransactionMeta>();
  const { chainId, id: transactionId } = transactionMeta ?? {};
  const trackPercentageAmount =
    useTransactionCustomAmountPercentageMetrics(transactionId);

  const isMaxAmount = useTransactionPayIsMaxAmount();
  const isQuotesLoading = useIsTransactionPayLoading();
  const isMoneyAccountDeposit = hasTransactionType(transactionMeta, [
    TransactionType.moneyAccountDeposit,
  ]);
  const isMoneyAccountWithdraw = hasTransactionType(transactionMeta, [
    TransactionType.moneyAccountWithdraw,
  ]);
  const tokenAddress = getTokenAddress(transactionMeta);
  const payTokenFiatRate = useTokenFiatRate(
    tokenAddress,
    chainId as Hex,
    currency,
  );
  const musdFiatRate =
    useTokenFiatRate(
      MUSD_TOKEN_ADDRESS,
      MUSD_CONVERSION_DEFAULT_CHAIN_ID,
      currency,
    ) ?? 1;
  // Deposit/withdraw amounts are human mUSD and the input is USD. The
  // confirmation `to` is the vault on Monad, so `payTokenFiatRate` is the
  // MON rate and inflates every non-Max amount past the pay-token balance.
  const tokenFiatRate =
    isMoneyAccountDeposit || isMoneyAccountWithdraw
      ? musdFiatRate
      : (payTokenFiatRate ?? 1);
  const hasBalanceUsdOverride = balanceUsdOverride !== undefined;
  const balanceUsd = usePayTokenBalanceUsd(balanceUsdOverride);
  // Live funding-account raw balance — payToken.balanceRaw is a controller
  // snapshot that can be 0/stale on money-account deposits (tx `from` is the
  // vault). Prefill often runs before that snapshot updates; Max later works
  // once it does. Prefer live raw so prefill matches Max.
  const { balanceRaw: livePayTokenBalanceRaw } = usePayTokenAccountBalance();

  const { payToken } = useTransactionPayToken();
  const payTokenAsset = useMemo(
    () => decodePaymentTokenAssetId(payToken),
    [payToken],
  );
  const accountOverride = useTransactionAccountOverride();
  const isAccountTokensLoading = useAccountTokensLoading();
  const { isNoFeeToken } = usePayWithNoFeeToken();
  const isNoFeePayToken = Boolean(
    payTokenAsset &&
    isNoFeeToken(payTokenAsset.address, String(payTokenAsset.chainId)),
  );

  const {
    amountRaw: transferAmountRaw,
    decimals: transferDecimals,
    isUpdating: isTokenAmountUpdating,
    updateTokenAmount: updateTokenAmountCallback,
  } = useUpdateTokenAmount({ disablePay });
  const totals = useTransactionPayTotals();

  const { isSnapToMax, resolveAmountFiat } = useSnapAmountToMax({
    balanceUsd,
    isMaxAmount,
    isMaxAvailable,
  });

  const debounceRef = useRef<DebouncedFunc<(value: string) => void> | null>(
    null,
  );
  // Quote updates recreate `updateTokenAmount`. Reading these from refs lets
  // the debounce keep a typed amount instead of cancelling it when that
  // identity changes mid-keystroke.
  const updateTokenAmountRef = useRef(updateTokenAmountCallback);
  const disablePayRef = useRef(disablePay);
  const disableUpdateRef = useRef(disableUpdate);
  const isMoneyAccountWithdrawRef = useRef(isMoneyAccountWithdraw);
  const transferAmountRawRef = useRef(transferAmountRaw);
  const transactionIdRef = useRef(transactionId);
  // Set by the latest render. Commits the settled typed amount as Max when it
  // matches the displayed balance; returns whether it did.
  const snapTypedAmountToMaxRef = useRef<() => boolean>(() => false);
  // Only amounts the user typed may snap. Percentage, prefill and restored
  // amounts are committed as they are.
  const isManualEntryRef = useRef(false);

  useEffect(() => {
    updateTokenAmountRef.current = updateTokenAmountCallback;
    disablePayRef.current = disablePay;
    disableUpdateRef.current = disableUpdate;
    isMoneyAccountWithdrawRef.current = isMoneyAccountWithdraw;
    transferAmountRawRef.current = transferAmountRaw;
    transactionIdRef.current = transactionId;
  }, [
    disablePay,
    disableUpdate,
    isMoneyAccountWithdraw,
    transactionId,
    transferAmountRaw,
    updateTokenAmountCallback,
  ]);
  const hasPrefilledMaxRef = useRef(false);
  const userEditedRef = useRef(false);
  const amountChangeTimeRef = useRef(0);
  const [quoteMetrics, setQuoteMetrics] = useState<{
    amountInputType?: string;
    isQuoteRequested: boolean;
    transactionId?: string;
  }>({ isQuoteRequested: false });
  const recordQuoteMetric = useCallback(
    (id: string | undefined, inputType?: string, requested = false) => {
      if (id) {
        setQuoteMetrics((prev) => ({
          amountInputType:
            inputType ??
            (prev.transactionId === id ? prev.amountInputType : undefined),
          isQuoteRequested:
            requested || (prev.transactionId === id && prev.isQuoteRequested),
          transactionId: id,
        }));
      }
    },
    [],
  );
  // Full-precision human amount from payToken.balanceRaw for money-account
  // deposit Max and no-fee percentage chips. Bypasses the lossy fiat
  // roundtrip (ROUND_DOWN → ÷ rate → ROUND_UP) that can request more than the
  // wallet holds. The controller's isMaxAmount path uses the same raw
  // payment-token balance for 100%.
  const depositMaxHumanRef = useRef<string | null>(null);
  // Set on the keystroke, including while Max is still armed. Cleared once
  // the committed Pay amount matches the field.
  const hasPendingEditRef = useRef(false);
  // Max held until override assets finish loading — `balanceRaw` can still be
  // the previous account's snapshot while TPC's isMaxAmount path uses live raw.
  // Records whether the hold came from prefill so applying it later keeps the
  // prefill semantics (no manual-edit guard, prefill metrics).
  const pendingDepositMaxRef = useRef<{
    inputType?: string;
    isPrefill: boolean;
  } | null>(null);
  // Mirrors `userEditedRef` for render-time use: the ref is needed to block
  // prefill synchronously, before the next render, while the state is what the
  // loading flag below can safely read. Stored as the edited transaction id so
  // a new confirmation clears it without an extra effect.
  const [editedTransactionId, setEditedTransactionId] = useState<
    string | undefined
  >(undefined);
  const hasUserEditedAmount =
    editedTransactionId !== undefined && editedTransactionId === transactionId;
  const depositPrefill = useDepositPrefill({ disable: disablePay });
  const isDepositPrefillEnabled =
    depositPrefill.status !== DepositPrefillStatus.Disabled;
  const isDepositPrefilled =
    depositPrefill.status === DepositPrefillStatus.Prefilled;
  const isDepositPrefillSkipped =
    depositPrefill.status === DepositPrefillStatus.Skipped;
  const prevDepositHasPrefilledRef = useRef(isDepositPrefilled);
  // The prefill amount is written by an effect, one commit after prefill
  // reports `hasPrefilled`. Without tracking that gap the field paints "$0"
  // between the skeleton coming down and the amount arriving.
  const [hasAppliedDepositPrefill, setHasAppliedDepositPrefill] =
    useState(false);

  // Create and update debounced function. Recreate only when the confirmation
  // changes so a pending amount is not written onto a different transaction.
  // `updateTokenAmount` identity is intentionally excluded: a quote landing
  // while the user is still inside the debounce window recreates it, and
  // cancelling here drops the typed amount so the fee rows stay pending.
  useEffect(() => {
    const debouncedFn = debounce((value: string) => {
      setAmountHumanDebounced(value);
      // Same as mobile: a zero transfer must not update tx data or request
      // quotes. TransactionPayController skips zero required amounts, but
      // writing 0 still kicks the quote pipeline. When Pay is disabled on a
      // direct ERC-20 transfer, allow clearing a non-zero calldata amount back
      // to 0 so submit disables again.
      const shouldClearDirectTransfer =
        disablePayRef.current &&
        userEditedRef.current &&
        !isMoneyAccountWithdrawRef.current &&
        transferAmountRawRef.current !== undefined &&
        transferAmountRawRef.current !== '0';

      if (
        disableUpdateRef.current ||
        (!shouldClearDirectTransfer && isZeroHumanAmount(value))
      ) {
        return;
      }

      if (snapTypedAmountToMaxRef.current()) {
        return;
      }

      updateTokenAmountRef.current(value);
      if (disablePayRef.current) {
        return;
      }
      // Emitted only after the debounce actually triggers a quote refresh
      // via updateEditableParams -> TransactionPayController:stateChange.
      const id = transactionIdRef.current;
      if (id) {
        const ms = getTimeToRequestQuoteMs(amountChangeTimeRef.current);
        /* eslint-disable @typescript-eslint/naming-convention */
        upsertTransactionUIMetricsFragment(id, {
          properties: {
            mm_pay_quote_requested: true,
            ...(ms === undefined
              ? {}
              : { mm_pay_time_to_request_quote_ms: ms }),
          },
        });
        /* eslint-enable @typescript-eslint/naming-convention */
        recordQuoteMetric(
          id,
          isManualEntryRef.current ? 'manual' : undefined,
          true,
        );
      }
    }, DEBOUNCE_DELAY);

    debounceRef.current = debouncedFn;

    return () => {
      debouncedFn.cancel();
    };
  }, [recordQuoteMetric, transactionId]);

  const primaryRequiredToken = useTransactionPayPrimaryRequiredToken();
  const isInputBased = totals?.isInputBased === true;
  // A remounted input-based confirmation must restore the source total, not
  // the post-fee target amount stored on the required token.
  const initialAmountUsd = isInputBased
    ? totals.sourceAmount.usd
    : primaryRequiredToken?.amountUsd;

  const [amountFiatState, setAmountFiat] = useState(
    new BigNumber(initialAmountUsd ?? '0')
      .round(2, BigNumber.ROUND_HALF_UP)
      .toString(10),
  );

  const amountFiat = useMemo(() => {
    // Quote target USD is the amount that will actually land after fees —
    // use it for Max display so the field matches the submitted total.
    // Money-account deposit/withdraw: keep the typed amount. Deposit Max
    // submits exact source raw; withdraw target USD is destination-received
    // value after bridge fees, not the mUSD being withdrawn.
    // For input-based quotes, the quote target is the amount received after
    // fees, not the total source amount selected by Max.
    const targetAmountUsd = totals?.targetAmount?.usd;

    if (
      !isInputBased &&
      !isMoneyAccountDeposit &&
      !isMoneyAccountWithdraw &&
      isMaxAmount &&
      targetAmountUsd &&
      targetAmountUsd !== '0'
    ) {
      return new BigNumber(targetAmountUsd)
        .round(2, BigNumber.ROUND_HALF_UP)
        .toString(10);
    }

    return amountFiatState;
  }, [
    amountFiatState,
    isInputBased,
    isMaxAmount,
    isMoneyAccountDeposit,
    isMoneyAccountWithdraw,
    totals?.targetAmount?.usd,
  ]);

  // Only the Max display above is driven by the quote, so only it goes stale
  // while a quote is in flight. The flows excluded from that branch keep the
  // committed amount, and blanking the field for them flickers the value the
  // user (or prefill) just set.
  const isQuoteDerivedAmount =
    isMaxAmount &&
    !isInputBased &&
    !isMoneyAccountDeposit &&
    !isMoneyAccountWithdraw;

  const amountHuman = useMemo(
    () =>
      getAmountHumanFromFiat(amountFiat, tokenFiatRate, hasBalanceUsdOverride),
    [amountFiat, hasBalanceUsdOverride, tokenFiatRate],
  );

  // Input-based quotes store the post-fee target on the required token. The
  // source total is the amount the field is editing. Other Pay flows commit
  // that amount onto the required token before the new quote lands.
  const committedAmountUsd = isInputBased
    ? totals?.sourceAmount?.usd
    : primaryRequiredToken?.amountUsd;

  const expectedTransferAmountRaw = useMemo(() => {
    if (!disablePay || transferDecimals === undefined) {
      return undefined;
    }

    const amount = new BigNumber(amountHuman || '0');
    if (!amount.isFinite() || amount.lt(0)) {
      return undefined;
    }

    return amount
      .times(new BigNumber(10).pow(transferDecimals))
      .round(0, BigNumber.ROUND_UP)
      .toString(10);
  }, [amountHuman, disablePay, transferDecimals]);

  useLayoutEffect(() => {
    if (disablePay && transferAmountRaw !== undefined) {
      const transferMatches =
        expectedTransferAmountRaw !== undefined &&
        transferAmountRaw === expectedTransferAmountRaw;

      if (hasPendingEditRef.current && transferMatches) {
        hasPendingEditRef.current = false;
      }

      setIsAmountPending(
        Boolean(isTokenAmountUpdating) ||
          (hasPendingEditRef.current && !transferMatches),
      );
      return;
    }

    // Compare the typed value, not `amountFiat`. Quote-derived Max keeps
    // showing the previous quote until `isMaxAmount` updates, and that
    // display still matches the committed amount.
    const amountMatches =
      committedAmountUsd !== undefined &&
      sameFiatCents(amountFiatState, committedAmountUsd);

    if (hasPendingEditRef.current && amountMatches) {
      hasPendingEditRef.current = false;
    }

    setIsAmountPending(
      hasPendingEditRef.current &&
        committedAmountUsd !== undefined &&
        !amountMatches,
    );
  }, [
    amountFiatState,
    committedAmountUsd,
    disablePay,
    expectedTransferAmountRaw,
    isTokenAmountUpdating,
    setIsAmountPending,
    transferAmountRaw,
  ]);

  useLayoutEffect(() => {
    return () => {
      setIsAmountPending(false);
    };
  }, [setIsAmountPending]);

  // Undebounced counterpart to `hasInput`. Quote-derived results (fee,
  // estimated time, total) must disappear the moment the field is cleared
  // rather than lingering for the debounce window on a stale quote, so they
  // are gated on this instead of `hasInput`.
  const hasAmount = useMemo(() => {
    const value = new BigNumber(amountFiat || '0');
    return value.isFinite() && value.gt(0);
  }, [amountFiat]);

  const relayFixedSpread = useSelector(selectRelayFixedSpread);
  const isAtomicMaxEnabled = useSelector((state) =>
    selectRelayAtomicMaxEnabled(state, transactionMeta),
  );
  // The route match only predicts the subsidy; Core verifies the returned quote
  // and re-quotes non-atomically when it is unsubsidized.
  const isAtomicMaxAllowed =
    isAtomicMaxEnabled &&
    isSubsidizedRoute(
      relayFixedSpread,
      {
        chainId: payTokenAsset?.chainId ? String(payTokenAsset.chainId) : '',
        address: payTokenAsset?.address ?? '',
      },
      { chainId: chainId ?? '', address: tokenAddress ?? '' },
    );

  const setIsMax = useCallback(
    (value: boolean, sourceBalanceRaw?: string) => {
      if (transactionId) {
        setIsMaxAmount(transactionId, value, {
          isMoneyAccountDeposit,
          sourceBalanceRaw,
          ...(isMoneyAccountDeposit
            ? {
                isAtomicMaxAllowed,
                sourceAccountAddress: accountOverride,
                sourceChainId: payTokenAsset?.chainId
                  ? String(payTokenAsset.chainId)
                  : undefined,
                sourceTokenAddress: payTokenAsset?.address,
              }
            : {}),
        });
      }
    },
    [
      accountOverride,
      payTokenAsset,
      isAtomicMaxAllowed,
      isMoneyAccountDeposit,
      transactionId,
    ],
  );

  // A live `atomicMaxEnabled` change must reach an already-armed Max, which
  // `setIsMax` alone would miss. Re-arming instead would clear the recorded Max
  // source balance, so only the hint is refreshed.
  useEffect(() => {
    if (!isMoneyAccountDeposit || !isMaxAmount || !transactionId) {
      return;
    }

    setTransactionPayAtomic(transactionId, isAtomicMaxAllowed);
  }, [isAtomicMaxAllowed, isMaxAmount, isMoneyAccountDeposit, transactionId]);

  const payTokenKey = `${payTokenAsset?.address ?? ''}:${payTokenAsset?.chainId ?? ''}:${accountOverride ?? ''}`;
  const prevPayTokenKeyRef = useRef(payTokenKey);

  // Pay-with / funding-account switches are token-specific: drop the raw Max
  // human amount and clear the edit guard so deposit prefill can re-apply the
  // new token's 50%/100%. Typed amounts only stick for the current token.
  useEffect(() => {
    // Guarded on an actual switch so a remount does not discard an armed Max,
    // and so the `isMaxAmount` dependency below cannot clear the guards.
    if (prevPayTokenKeyRef.current === payTokenKey) {
      return;
    }
    prevPayTokenKeyRef.current = payTokenKey;

    depositMaxHumanRef.current = null;
    pendingDepositMaxRef.current = null;
    isManualEntryRef.current = false;
    amountChangeTimeRef.current = 0;
    userEditedRef.current = false;
    setEditedTransactionId(undefined);
    hasPendingEditRef.current = false;
    // The flag is not derived during render. Clearing the ref alone leaves
    // the previous pending value in context.
    setIsAmountPending(false);

    // Max belongs to the token it was armed on. Left on, the controller quotes
    // the whole balance of the newly selected token while the field still
    // shows the previous token's amount. Deposit prefill re-arms it when the
    // new token is an uncapped 100% prefill.
    if (isMaxAmount) {
      setIsMax(false);
    }
  }, [isMaxAmount, payTokenKey, setIsAmountPending, setIsMax]);

  useEffect(() => {
    // Withdraw confirm reads this before the debounced calldata write.
    if (isMoneyAccountWithdraw && transactionId) {
      setLastMoneyAccountWithdrawAmount(transactionId, amountHuman);
    }

    // When isMaxAmount is true, amountHuman is driven by quote-controller updates
    // (primaryRequiredToken.amountUsd). Re-feeding it into updateTokenAmount
    // changes txParams.data, which restarts the quote cycle (infinite loop).
    // updatePendingAmountPercentage(100) already calls updateTokenAmountCallback
    // directly when MAX is first clicked.
    if (isMaxAmount) {
      return;
    }
    // Use ref directly to avoid re-running when callback is recreated.
    // Deposit Max keeps the raw-balance human amount so the fiat-derived
    // `amountHuman` cannot overwrite it after debounce.
    if (debounceRef.current) {
      debounceRef.current(depositMaxHumanRef.current ?? amountHuman);
    }
  }, [
    amountHuman,
    isMaxAmount,
    isMoneyAccountWithdraw,
    payTokenAsset?.address,
    payTokenAsset?.chainId,
    transactionId,
  ]);

  if (!isInputChanged && amountHumanDebounced !== '0') {
    setInputChanged(true);
  }

  const hasInput =
    Boolean(amountHumanDebounced?.length) && amountHumanDebounced !== '0';

  const updatePendingAmount = useCallback(
    (value: string) => {
      // Record the manual edit synchronously so prefill can't overwrite it
      // before the debounced `isInputChanged` catches up.
      userEditedRef.current = true;
      setEditedTransactionId(transactionId);

      // The input allows a comma as decimal separator, but BigNumber throws
      // on commas, so normalize it to a dot before it reaches state.
      let newAmount = value.replace(',', '.').replace(/^0+/u, '') || '0';

      if (newAmount.startsWith('.')) {
        newAmount = `0${newAmount}`;
      }

      if (newAmount.length >= MAX_LENGTH) {
        return;
      }

      if (isMaxAmount) {
        setIsMax(false);
      }

      depositMaxHumanRef.current = null;
      pendingDepositMaxRef.current = null;
      hasPendingEditRef.current = true;
      isManualEntryRef.current = true;
      amountChangeTimeRef.current = Date.now();

      if (transactionId) {
        upsertTransactionUIMetricsFragment(transactionId, {
          properties: {
            // eslint-disable-next-line @typescript-eslint/naming-convention
            mm_pay_amount_input_type: 'manual',
          },
        });
      }

      setAmountFiat(newAmount);
    },
    [isMaxAmount, setIsMax, transactionId],
  );

  const updatePendingAmountPercentage = useCallback(
    (
      percentage: number,
      {
        inputType,
        isPrefill = false,
        preserveAmountChangeTime = false,
      }: {
        /** Overrides the `mm_pay_amount_input_type` metric value. */
        inputType?: string;
        isPrefill?: boolean;
        preserveAmountChangeTime?: boolean;
      } = {},
    ) => {
      const isDepositMax = percentage === 100 && isMoneyAccountDeposit;
      isManualEntryRef.current = false;

      if (isPrefill) {
        amountChangeTimeRef.current = 0;
      } else if (
        !preserveAmountChangeTime &&
        inputType !== MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX
      ) {
        amountChangeTimeRef.current = Date.now();
      }

      // Hold Max until the override-account fetch completes, matching prefill.
      // Applying now would send a stale `balanceRaw` while TPC uses live raw.
      // Applies to every deposit pay token, not just no-fee ones: `setIsMax`
      // records the source balance for all of them, so a stale raw is wrong
      // regardless of whether the amount itself comes from the raw path.
      if (isDepositMax && isAccountTokensLoading) {
        pendingDepositMaxRef.current = { inputType, isPrefill };
        if (!isPrefill) {
          userEditedRef.current = true;
          setEditedTransactionId(transactionId);
        }
        return;
      }

      pendingDepositMaxRef.current = null;

      const balanceUsdValue = new BigNumber(String(balanceUsd ?? 0));

      if (!balanceUsdValue.isFinite() || balanceUsdValue.lte(0)) {
        return;
      }

      // A user-initiated percentage click counts as an edit so prefill won't
      // later override it.
      if (!isPrefill) {
        userEditedRef.current = true;
        setEditedTransactionId(transactionId);
      }

      const newAmountFiatValue = new BigNumber(percentage)
        .dividedBy(100)
        .times(balanceUsdValue);
      // Arm isMaxAmount on a full (100%) selection, including money-account
      // deposits, so Pay quotes the whole pay-token balance as EXACT_INPUT.
      // Typed / percentage amounts leave isMaxAmount off so Relay stays
      // atomic and quotes EXACT_OUTPUT (mobile parity).
      // Flows passing balanceUsdOverride (Perps and money-account withdraw)
      // spend an external vault balance the background cannot read, so they
      // stay off that path and keep the typed amount authoritative.
      const shouldSetMaxAmountMode =
        percentage === 100 && !hasBalanceUsdOverride;
      // Keep the displayed fiat rounded except for balanceUsdOverride Max
      // (Perps withdraw), which must preserve the full typed balance.
      const newAmountFiat = (
        hasBalanceUsdOverride && percentage === 100
          ? newAmountFiatValue
          : newAmountFiatValue.round(2, BigNumber.ROUND_DOWN)
      ).toString(10);

      // Pass the live funding-account balance whenever Max is armed. The
      // background uses it only for money-account deposits, whose controller
      // snapshot can be stale because the transaction originates from the
      // vault.
      const maxSourceBalanceRaw = getPreferredPayTokenBalanceRaw(
        livePayTokenBalanceRaw,
        payToken?.balanceRaw,
      );

      if (shouldSetMaxAmountMode) {
        // Max submits the balance quote on purpose, so a previous typed edit
        // must not keep confirm pending.
        hasPendingEditRef.current = false;
        // Hand the resolved balance over as the Max source amount: the
        // background snapshot is `0` on a money-account deposit whose funding
        // balance has not landed yet, and a late arrival never rebuilds the
        // source amount.
        setIsMax(true, maxSourceBalanceRaw);
      } else if (isMaxAmount) {
        hasPendingEditRef.current = true;
        setIsMax(false);
      } else {
        hasPendingEditRef.current = true;
      }

      // `updateTokenAmount` treats the human amount as the destination token
      // (mUSD), so the raw pay-token balance is only a valid amount for
      // no-fee (subsidised) sources, which convert 1:1. Uncapped 100% deposit
      // prefill uses the same raw path even if the no-fee flag is briefly
      // false on first paint — otherwise fiat conversion overshoots and Max
      // later works only because isNoFee is then true.
      const isRawMoneyAccountDeposit =
        isMoneyAccountDeposit &&
        (isNoFeePayToken || (isPrefill && percentage === 100));
      if (!isRawMoneyAccountDeposit) {
        depositMaxHumanRef.current = null;
      } else if (percentage === 100) {
        depositMaxHumanRef.current = getHumanAmountFromBalanceRaw(
          maxSourceBalanceRaw,
          payToken?.decimals,
        );
      } else {
        depositMaxHumanRef.current = getHumanAmountFromBalanceRawPercentage(
          maxSourceBalanceRaw,
          payToken?.decimals,
          percentage,
        );
      }

      setAmountFiat(newAmountFiat);

      const newAmountHuman =
        depositMaxHumanRef.current ??
        getAmountHumanFromFiat(
          newAmountFiat,
          tokenFiatRate,
          hasBalanceUsdOverride,
        );

      // Percentage / prefill updates apply immediately, so drop any pending
      // debounced typing update that would otherwise overwrite them.
      debounceRef.current?.cancel();
      setAmountHumanDebounced(newAmountHuman);
      if (!disableUpdate && !isZeroHumanAmount(newAmountHuman)) {
        const req = {
          amountFiat: newAmountFiat,
          inputType,
          isPrefill,
          percentage,
          timeToRequestQuoteMs: getTimeToRequestQuoteMs(
            amountChangeTimeRef.current,
          ),
        };
        trackPercentageAmount(req);
        recordQuoteMetric(transactionId, getAmountInputType(req), true);
        updateTokenAmountCallback(newAmountHuman);
      }
    },
    [
      balanceUsd,
      disableUpdate,
      hasBalanceUsdOverride,
      isAccountTokensLoading,
      isMaxAmount,
      isMoneyAccountDeposit,
      isNoFeePayToken,
      livePayTokenBalanceRaw,
      payToken?.balanceRaw,
      payToken?.decimals,
      recordQuoteMetric,
      setIsMax,
      tokenFiatRate,
      trackPercentageAmount,
      transactionId,
      updateTokenAmountCallback,
    ],
  );

  useEffect(() => {
    snapTypedAmountToMaxRef.current = () => {
      if (!isManualEntryRef.current || !isSnapToMax(amountFiatState)) {
        return false;
      }

      updatePendingAmountPercentage(100, {
        inputType: MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX,
      });
      return true;
    };
  }, [amountFiatState, isSnapToMax, updatePendingAmountPercentage]);

  // Reset the prefill guards when the confirmation changes so a new
  // transaction in the same UI instance can prefill again.
  useEffect(() => {
    hasPrefilledMaxRef.current = false;
    userEditedRef.current = false;
    pendingDepositMaxRef.current = null;
    isManualEntryRef.current = false;
    amountChangeTimeRef.current = 0;
  }, [transactionId]);

  // Apply a Max (clicked or prefilled) that was held while override assets
  // were still loading.
  useEffect(() => {
    const pendingDepositMax = pendingDepositMaxRef.current;

    if (isAccountTokensLoading || !pendingDepositMax) {
      return;
    }
    pendingDepositMaxRef.current = null;
    updatePendingAmountPercentage(100, {
      inputType: pendingDepositMax.inputType,
      isPrefill: pendingDepositMax.isPrefill,
      preserveAmountChangeTime: true,
    });

    if (pendingDepositMax.isPrefill) {
      // The prefilled amount is only now in the field, so the amount skeleton
      // it was held behind can come down.
      setHasAppliedDepositPrefill(true);
    }
  }, [isAccountTokensLoading, updatePendingAmountPercentage]);

  const applyDepositPrefillAmount = useCallback(
    (fiatAmount: string) => {
      const balanceUsdValue = new BigNumber(String(balanceUsd ?? 0));
      const prefillFiat = new BigNumber(fiatAmount);
      isManualEntryRef.current = false;

      if (!balanceUsdValue.isFinite() || !prefillFiat.isFinite()) {
        return;
      }

      // $0 pay token: show 0.0 so the field is usable. Do not request a quote.
      if (balanceUsdValue.lte(0)) {
        if (isMaxAmount) {
          setIsMax(false);
        }
        depositMaxHumanRef.current = null;
        hasPendingEditRef.current = true;
        setAmountFiat(fiatAmount);
        debounceRef.current?.cancel();
        setAmountHumanDebounced('0');
        return;
      }

      // Limit-capped / literal prefills are not a true Max. Uncapped 100%
      // prefills go through `updatePendingAmountPercentage` instead.
      if (isMaxAmount) {
        setIsMax(false);
      }

      depositMaxHumanRef.current = null;
      hasPendingEditRef.current = true;

      setAmountFiat(fiatAmount);

      const newAmountHuman = getAmountHumanFromFiat(
        fiatAmount,
        tokenFiatRate,
        hasBalanceUsdOverride,
      );

      debounceRef.current?.cancel();
      setAmountHumanDebounced(newAmountHuman);
      if (disableUpdate || isZeroHumanAmount(newAmountHuman)) {
        return;
      }

      const req = {
        amountFiat: fiatAmount,
        isPrefill: true,
        timeToRequestQuoteMs: getTimeToRequestQuoteMs(
          amountChangeTimeRef.current,
        ),
      };
      trackPercentageAmount(req);
      recordQuoteMetric(transactionId, getAmountInputType(req), true);

      updateTokenAmountCallback(newAmountHuman);
    },
    [
      balanceUsd,
      disableUpdate,
      hasBalanceUsdOverride,
      isMaxAmount,
      recordQuoteMetric,
      setIsMax,
      tokenFiatRate,
      trackPercentageAmount,
      transactionId,
      updateTokenAmountCallback,
    ],
  );

  // Money-account deposit prefill (feature-flagged). Re-applies when the pay
  // token or funding account changes (edit guard cleared above). Only
  // `hasPrefilled` is a dependency (matches mobile): balance updates on the
  // same token must not overwrite a committed prefill.
  useEffect(() => {
    if (!isDepositPrefillEnabled) {
      prevDepositHasPrefilledRef.current = isDepositPrefilled;
      return;
    }

    // Skip if the user has manually typed — a transient hasPrefilled toggle
    // (from tokenKey changes) must not overwrite their input.
    if (userEditedRef.current) {
      prevDepositHasPrefilledRef.current = isDepositPrefilled;
      // Nothing left to apply — the manual input owns the field.
      setHasAppliedDepositPrefill(true);
      return;
    }

    if (isDepositPrefilled) {
      // Uncapped 100% (stablecoin) submits exact balanceRaw as requiredAssets
      // and arms isMaxAmount like pressing Max. The fiat literal path can
      // ROUND_UP past available balance and yield "No quotes".
      // A 100% prefill from the snapshot balance stays a fiat amount: the
      // snapshot can belong to another account, so it must not arm Max.
      const { percentage, isLimitCapped, isUncappedMaxPrefill } =
        depositPrefill;
      const isPercentagePrefill =
        percentage !== undefined &&
        !isLimitCapped &&
        (percentage < 100 || isUncappedMaxPrefill);

      if (isPercentagePrefill) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- apply deposit prefill when hasPrefilled commits
        updatePendingAmountPercentage(percentage, { isPrefill: true });
      } else {
        applyDepositPrefillAmount(depositPrefill.prefillAmount ?? '0');
      }

      // A Max held for the funding-account fetch has not written the amount
      // yet — keep the skeleton up so the field does not show $0 until the
      // effect above applies it.
      setHasAppliedDepositPrefill(pendingDepositMaxRef.current === null);
    } else {
      if (prevDepositHasPrefilledRef.current) {
        setAmountFiat('0.0');
      }
      setHasAppliedDepositPrefill(false);
    }

    prevDepositHasPrefilledRef.current = isDepositPrefilled;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see comment above
  }, [isDepositPrefilled, isDepositPrefillEnabled]);

  // Pre-fill the max amount once the balance is known, unless the user has
  // already edited the field. `userEditedRef` is used instead of
  // `isInputChanged` because the latter also flips from debounced sync of
  // existing required-token USD, which would wrongly block prefill.
  // Skipped when deposit prefill handles money-account deposits.
  useEffect(() => {
    if (
      isDepositPrefillEnabled ||
      !prefillMaxOnLoad ||
      hasPrefilledMaxRef.current ||
      userEditedRef.current ||
      !(balanceUsd > 0)
    ) {
      return;
    }
    hasPrefilledMaxRef.current = true;
    updatePendingAmountPercentage(100, { isPrefill: true });
  }, [
    balanceUsd,
    prefillMaxOnLoad,
    isDepositPrefillEnabled,
    updatePendingAmountPercentage,
  ]);

  return {
    amountFiat,
    amountHuman,
    amountHumanDebounced,
    amountInputType:
      quoteMetrics.transactionId === transactionId
        ? quoteMetrics.amountInputType
        : undefined,
    hasAmount,
    hasInput,
    isDepositPrefillEnabled,
    // Hide the skeleton after a manual edit on the *current* token. A pay
    // token / funding account change clears the edit guard so loading (and
    // the new prefill) can show again. A committed prefill that has not been
    // written to the field yet still counts as loading. A skipped prefill can
    // never commit, so it settles immediately to $0 instead of loading.
    isDepositPrefillLoading:
      isDepositPrefillEnabled &&
      !isDepositPrefillSkipped &&
      (!isDepositPrefilled || !hasAppliedDepositPrefill) &&
      !hasUserEditedAmount,
    isDepositPrefilled: isDepositPrefillEnabled && isDepositPrefilled,
    isDepositPrefillSkipped: isDepositPrefillEnabled && isDepositPrefillSkipped,
    isInputChanged,
    isQuoteDerivedAmountLoading: isQuoteDerivedAmount && isQuotesLoading,
    isQuoteRequested:
      Boolean(transactionId) &&
      quoteMetrics.transactionId === transactionId &&
      quoteMetrics.isQuoteRequested,
    resolveAmountFiat,
    updatePendingAmount,
    updatePendingAmountPercentage,
  };
}

function usePayTokenBalanceUsd(balanceUsdOverride?: number) {
  const { currentConfirmation: transactionMeta } =
    useConfirmContext<TransactionMeta>();
  const transactionId = transactionMeta?.id ?? '';
  const paymentOverride = useSelector((state: TransactionPayState) =>
    selectPaymentOverrideByTransactionId(state, transactionId),
  );
  const isMoneyPaymentOverride =
    paymentOverride === PaymentOverride.MoneyAccount;
  const { withdrawableFiatRaw } = useMoneyAccountWithdrawableFiat(
    isMoneyPaymentOverride,
  );
  const { balanceUsd } = usePayTokenAccountBalance();

  if (balanceUsdOverride !== undefined) {
    return balanceUsdOverride;
  }

  if (isMoneyPaymentOverride) {
    if (!withdrawableFiatRaw) {
      return 0;
    }
    // ROUND_DOWN to cents before Max/percentage math so we never set an
    // amount above the spendable withdrawable balance after display rounding.
    // `round(dp, rm)`, not `decimalPlaces`: this repo pins `bignumber.js@4`
    // where `decimalPlaces` is a getter that returns the place *count*.
    return new BigNumber(withdrawableFiatRaw)
      .round(2, BigNumber.ROUND_DOWN)
      .toNumber();
  }

  return new BigNumber(balanceUsd ?? 0).toNumber();
}

function getPreferredPayTokenBalanceRaw(
  liveBalanceRaw?: string,
  snapshotBalanceRaw?: string,
): string | undefined {
  const live =
    liveBalanceRaw && !new BigNumber(liveBalanceRaw).isZero()
      ? new BigNumber(liveBalanceRaw)
      : null;
  const snapshot =
    snapshotBalanceRaw && !new BigNumber(snapshotBalanceRaw).isZero()
      ? new BigNumber(snapshotBalanceRaw)
      : null;

  // When both are known, use the smaller so the submitted Max/prefill amount
  // never exceeds the TPC payment-token snapshot (isMax source) or the live
  // wallet balance — mismatch here is a common first-open "No quotes".
  if (live && snapshot) {
    return BigNumber.min(live, snapshot).toFixed(0);
  }
  if (live) {
    return live.toFixed(0);
  }
  if (snapshot) {
    return snapshot.toFixed(0);
  }
  return undefined;
}

function getHumanAmountFromBalanceRaw(
  balanceRaw?: string,
  decimals?: number,
): string | null {
  if (!balanceRaw || new BigNumber(balanceRaw).isZero()) {
    return null;
  }

  const humanAmount = new BigNumber(balanceRaw).dividedBy(
    new BigNumber(10).pow(decimals ?? 6),
  );

  if (!humanAmount.isFinite() || humanAmount.lte(0)) {
    return null;
  }

  return humanAmount.toString(10);
}

/**
 * Exact human amount for a percentage of a raw token balance.
 * Rounds the raw portion down so the request never exceeds `balanceRaw`.
 *
 * @param balanceRaw - Token balance in base units.
 * @param decimals - Token decimals (defaults to 6 for mUSD).
 * @param percentage - Percent of balance to take (0-100).
 * @returns Human amount string, or null when the balance is unusable.
 */
function getHumanAmountFromBalanceRawPercentage(
  balanceRaw: string | undefined,
  decimals: number | undefined,
  percentage: number,
): string | null {
  if (!balanceRaw || new BigNumber(balanceRaw).isZero() || percentage <= 0) {
    return null;
  }

  const tokenDecimals = decimals ?? 6;
  const rawPortion = new BigNumber(balanceRaw)
    .times(percentage)
    .dividedBy(100)
    .round(0, BigNumber.ROUND_DOWN);

  if (rawPortion.lte(0)) {
    return null;
  }

  return rawPortion
    .dividedBy(new BigNumber(10).pow(tokenDecimals))
    .toString(10);
}

function sameFiatCents(left: string, right: string): boolean {
  const leftAmount = new BigNumber(left || '0');
  const rightAmount = new BigNumber(right || '0');
  if (!leftAmount.isFinite() || !rightAmount.isFinite()) {
    return false;
  }

  return leftAmount
    .round(2, BigNumber.ROUND_HALF_UP)
    .eq(rightAmount.round(2, BigNumber.ROUND_HALF_UP));
}

function isZeroHumanAmount(value: string): boolean {
  const amount = new BigNumber(value || 0);
  return !amount.isFinite() || amount.lte(0);
}

function getAmountHumanFromFiat(
  amountFiat: string,
  tokenFiatRate: number,
  skipFiatRateConversion: boolean,
) {
  const amountFiatValue = new BigNumber(amountFiat || '0');

  if (skipFiatRateConversion) {
    return amountFiatValue.toString(10);
  }

  return amountFiatValue.dividedBy(String(tokenFiatRate)).toString(10);
}

function getTimeToRequestQuoteMs(startMs: number): number | undefined {
  return startMs > 0 ? Math.round(Date.now() - startMs) : undefined;
}
