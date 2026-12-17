import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/utils';
import {
  getTransactionType,
  hasTransactionType,
  isPostQuoteWithdrawTransaction,
} from '../../../../../shared/lib/transactions.utils';
import { getMoneyAccountTransactionType } from '../../utils/confirm';
import { Asset } from '../../types/send';
import { useConfirmContext } from '../../context/confirm';
import {
  selectMinimumRequiredTokenBalance,
  selectPreferredPayTokens,
  selectRelayFixedSpread,
  type PreferredPayToken,
} from '../../selectors/feature-flags';
import { type RelayFixedSpreadConfig } from '../../utils/relay-fixed-spread';
import {
  selectPaymentOverrideByTransactionId,
  type TransactionPayState,
} from '../../../../selectors/transactionPayController';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/money/money-account-feature-flags';
import {
  getMoneyAccountPayToken,
  type MoneyAccountPayToken,
} from '../../utils/money-account-pay-token';
import { useIsHardwareWalletAccount } from '../../../../hooks/useIsHardwareWalletAccount';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { useTransactionPayingAccount } from '../transactions/useTransactionPayingAccount';
import { encodeEvmAssetId } from '../../../../../shared/lib/transaction/pay-token';
import { useImportPayToken } from './useImportPayToken';
import { useIsPayHardwareBlocked } from './useIsPayHardwareBlocked';
import { useAutomaticMoneyAccountPayToken } from './useAutomaticMoneyAccountPayToken';
import { useIsMoneyAccountFlagDefault } from './useIsMoneyAccountFlagDefault';
import { useTransactionPayToken } from './useTransactionPayToken';
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import { useTransactionPayAvailableTokens } from './useTransactionPayAvailableTokens';
import type { SetPayTokenRequest } from './types';
import { usePostQuoteWithdrawTokenFilter } from './useWithdrawTokenFilter';
import { isNoFeePayToken } from './usePayWithNoFeeToken';

/** How long to wait for funding tokens after an account switch before settling. */
export const ACCOUNT_RESELECT_EMPTY_TIMEOUT_MS = 2000;

export function useAutomaticTransactionPayToken({
  disable = false,
  disableMoneyAccount = false,
  preferredToken,
}: {
  disable?: boolean;
  /**
   * When true, Money Account is never selected or waited for, for a
   * confirmation that Money Account cannot fund.
   */
  disableMoneyAccount?: boolean;
  preferredToken?: SetPayTokenRequest;
} = {}) {
  // Per-id guard: don't re-dispatch on revisit, do dispatch for new tx.
  const isUpdated = useRef<string | undefined>(undefined);
  const { payToken, setPayToken } = useTransactionPayToken();
  const requiredTokens = useTransactionPayRequiredTokens();
  const availableTokens = useTransactionPayAvailableTokens();
  const accountOverride = useTransactionAccountOverride();
  const minimumRequiredTokenBalance = useSelector(
    selectMinimumRequiredTokenBalance,
  );
  const relayFixedSpread = useSelector(selectRelayFixedSpread);

  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const transactionId = currentConfirmation?.id;
  const isMoneyAccountFlagDefault = useIsMoneyAccountFlagDefault();
  const isDefaultMoneyAccount =
    !disableMoneyAccount && isMoneyAccountFlagDefault;
  const paymentOverride = useSelector((state: TransactionPayState) =>
    selectPaymentOverrideByTransactionId(state, transactionId ?? ''),
  );
  const isMoneyPaymentOverride =
    !disableMoneyAccount && paymentOverride === PaymentOverride.MoneyAccount;
  const isMoneyAccountDeposit = hasTransactionType(currentConfirmation, [
    TransactionType.moneyAccountDeposit,
  ]);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const moneyAccountPayToken = useMemo(
    () => getMoneyAccountPayToken(vaultConfig),
    [vaultConfig],
  );
  // Batch txs use top-level type `batch`. Prefer the money-account nested type
  // when present — deposits are `[approve, deposit]`, so plain
  // `getTransactionType` would resolve them to `tokenMethodApprove`.
  const transactionType =
    getMoneyAccountTransactionType(currentConfirmation) ??
    getTransactionType(currentConfirmation);
  const from = currentConfirmation?.txParams?.from;
  const isPostQuoteWithdraw =
    isPostQuoteWithdrawTransaction(currentConfirmation);
  const {
    filterTokens: postQuoteWithdrawTokenFilter,
    isFilterApplied: isPostQuoteWithdrawTokenFilterApplied,
    isTokenAllowed: isPostQuoteWithdrawTokenAllowed,
  } = usePostQuoteWithdrawTokenFilter();

  const preferredTokensFromFlags = useSelector((state) =>
    selectPreferredPayTokens(state, transactionType),
  );

  const tokens = useMemo(
    () =>
      isPostQuoteWithdrawTokenFilterApplied
        ? postQuoteWithdrawTokenFilter(availableTokens)
        : availableTokens,
    [
      availableTokens,
      isPostQuoteWithdrawTokenFilterApplied,
      postQuoteWithdrawTokenFilter,
    ],
  );

  const tokensWithBalance = useMemo(
    () => tokens.filter((t) => !t.disabled),
    [tokens],
  );

  const {
    isPending: isMoneyAccountPayPending,
    shouldSelect: shouldSelectMoneyAccount,
  } = useAutomaticMoneyAccountPayToken({
    availableTokens: tokensWithBalance,
    disable: disable || disableMoneyAccount,
    payTokenSelected: Boolean(payToken),
  });

  const [emptyAccountReselectTimedOut, setEmptyAccountReselectTimedOut] =
    useState(false);

  const payingAccount = useTransactionPayingAccount();
  const isHardwareWallet = useIsHardwareWalletAccount(payingAccount);
  const isPayHardwareBlocked = useIsPayHardwareBlocked();

  const targetToken = useMemo(
    () => requiredTokens.find((token) => !token.allowUnderMinimum),
    [requiredTokens],
  );

  const isPreferredTokenAvailable = useMemo(
    () =>
      preferredToken !== undefined &&
      tokens.some(
        (token) =>
          token.address?.toLowerCase() ===
            preferredToken.address.toLowerCase() &&
          String(token.chainId)?.toLowerCase() ===
            preferredToken.chainId.toLowerCase(),
      ),
    [preferredToken, tokens],
  );

  // Post-quote destinations typically have $0 in-wallet, so they never enter
  // the user's funding tokens. Import the preferred destination so its
  // metadata (symbol / decimals) is available to the confirmation.
  useImportPayToken({
    address: preferredToken?.address,
    chainId: preferredToken?.chainId,
    enabled: !disable && isPostQuoteWithdraw && !isPreferredTokenAvailable,
  });

  const automaticToken = useMemo(
    () =>
      getBestToken({
        isHardwareWallet,
        isMoneyAccountDeposit,
        isMoneyPaymentOverride,
        isPayHardwareBlocked,
        isPostQuoteWithdraw,
        isPostQuoteWithdrawTokenFilterApplied,
        isPostQuoteWithdrawTokenAllowed,
        minimumRequiredTokenBalance,
        moneyAccountPayToken,
        preferredToken,
        preferredTokensFromFlags,
        relayFixedSpread,
        targetToken,
        tokens: tokensWithBalance,
      }),
    [
      isHardwareWallet,
      isMoneyAccountDeposit,
      isMoneyPaymentOverride,
      isPayHardwareBlocked,
      isPostQuoteWithdraw,
      isPostQuoteWithdrawTokenFilterApplied,
      isPostQuoteWithdrawTokenAllowed,
      minimumRequiredTokenBalance,
      moneyAccountPayToken,
      preferredToken,
      preferredTokensFromFlags,
      relayFixedSpread,
      targetToken,
      tokensWithBalance,
    ],
  );

  useEffect(() => {
    // Deposits auto-select a funding token immediately. Withdraws wait on
    // post-quote destination enrichment, so they do not race the money-account
    // override. Skip crypto auto-select when the flag defaults to Money Account.
    if (
      disable ||
      payToken ||
      !transactionId ||
      isUpdated.current === transactionId ||
      isDefaultMoneyAccount
    ) {
      return;
    }

    // Money Account owns the default when it is the better funding source.
    // Selecting a token first latches payToken, so the balance default never
    // runs. Wait while its balance is still loading.
    if (isMoneyAccountPayPending || shouldSelectMoneyAccount) {
      if (shouldSelectMoneyAccount) {
        isUpdated.current = transactionId;
      }
      return;
    }

    if (!automaticToken) {
      return;
    }

    const matchingToken = tokens.find(
      (token) =>
        token.address?.toLowerCase() === automaticToken.address.toLowerCase() &&
        String(token.chainId)?.toLowerCase() ===
          automaticToken.chainId.toLowerCase(),
    );

    const isPreferredAutomatic =
      preferredToken !== undefined &&
      preferredToken.address.toLowerCase() ===
        automaticToken.address.toLowerCase() &&
      preferredToken.chainId.toLowerCase() ===
        automaticToken.chainId.toLowerCase();

    // Post-quote destinations typically have $0 in-wallet, so they never
    // enter `availableTokens`. Wait for allowlist enrichment unless this is
    // the caller-provided preferred token, which we can select immediately —
    // `useImportPayToken` imports it with its resolved metadata.
    if (isPostQuoteWithdraw && !matchingToken && !isPreferredAutomatic) {
      return;
    }

    isUpdated.current = transactionId;
    setPayToken({ assetId: encodeEvmAssetId(automaticToken) }).catch(
      (error) => {
        console.error('Failed to set automatic pay token', error);
        if (isUpdated.current === transactionId) {
          isUpdated.current = undefined;
        }
      },
    );
  }, [
    automaticToken,
    disable,
    isDefaultMoneyAccount,
    isMoneyAccountPayPending,
    isPostQuoteWithdraw,
    payToken,
    preferredToken,
    setPayToken,
    shouldSelectMoneyAccount,
    tokens,
    transactionId,
  ]);

  // Re-select the pay token whenever the signer address (`from`) or the
  // account selected in the From account row (`accountOverride`) changes.
  // `accountOverride` switches money-account deposit to a different funding
  // account without touching `txParams.from`.
  const prevAccountKeyRef = useRef(`${from ?? ''}:${accountOverride ?? ''}`);
  const pendingAccountReselectRef = useRef(false);

  useEffect(() => {
    const accountKey = `${from ?? ''}:${accountOverride ?? ''}`;
    if (disable || !from || isPostQuoteWithdraw || isDefaultMoneyAccount) {
      return;
    }

    if (prevAccountKeyRef.current !== accountKey) {
      prevAccountKeyRef.current = accountKey;
      pendingAccountReselectRef.current = true;
      setEmptyAccountReselectTimedOut(false);
    }

    if (!pendingAccountReselectRef.current) {
      return;
    }

    // Wait for the new account's funding tokens before selecting. Tokens can
    // arrive after the account override, and selecting too early leaves the
    // Pay-with row empty or briefly wrong. If tokens never arrive (truly empty
    // account), settle after timeout without a destination-token fallback.
    if (tokensWithBalance.length === 0 && !emptyAccountReselectTimedOut) {
      return;
    }

    // Initial selection already yielded to Money Account. Once a pay token
    // exists, an account change still needs a token for the new account.
    if (!payToken && (isMoneyAccountPayPending || shouldSelectMoneyAccount)) {
      return;
    }

    if (!automaticToken) {
      // Keep pending after the empty-account timeout. Funding tokens can still
      // arrive later; clearing pending here would leave payToken unset forever
      // (initial selection is already gated by isUpdated for this tx).
      return;
    }

    setPayToken({ assetId: encodeEvmAssetId(automaticToken) });
    pendingAccountReselectRef.current = false;
  }, [
    accountOverride,
    automaticToken,
    disable,
    emptyAccountReselectTimedOut,
    from,
    isDefaultMoneyAccount,
    isMoneyAccountPayPending,
    isPostQuoteWithdraw,
    payToken,
    setPayToken,
    shouldSelectMoneyAccount,
    tokensWithBalance.length,
  ]);

  // Prevent pendingAccountReselectRef from sticking forever when the new
  // account has no funding tokens.
  useEffect(() => {
    if (
      disable ||
      !from ||
      isPostQuoteWithdraw ||
      !pendingAccountReselectRef.current ||
      tokensWithBalance.length > 0 ||
      emptyAccountReselectTimedOut
    ) {
      return;
    }

    const timeoutId = setTimeout(() => {
      setEmptyAccountReselectTimedOut(true);
    }, ACCOUNT_RESELECT_EMPTY_TIMEOUT_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
    accountOverride,
    disable,
    emptyAccountReselectTimedOut,
    from,
    isPostQuoteWithdraw,
    tokensWithBalance.length,
  ]);

  const prevIsMoneyPaymentOverrideRef = useRef(false);
  useEffect(() => {
    // Only handle the transition *into* Money Account funding. Reselect the
    // vault pay token (typically Monad mUSD) because a manually chosen token
    // would otherwise remain selected after the override flips on.
    const prev = prevIsMoneyPaymentOverrideRef.current;
    prevIsMoneyPaymentOverrideRef.current = Boolean(isMoneyPaymentOverride);

    if (
      disable ||
      !from ||
      isMoneyPaymentOverride !== true ||
      isMoneyPaymentOverride === prev
    ) {
      return;
    }

    if (automaticToken) {
      setPayToken({ assetId: encodeEvmAssetId(automaticToken) }).catch(
        (error) => {
          console.error('Failed to set automatic pay token', error);
        },
      );
    }
  }, [automaticToken, disable, from, isMoneyPaymentOverride, setPayToken]);
}

function getBestToken({
  isHardwareWallet,
  isMoneyAccountDeposit,
  isMoneyPaymentOverride,
  isPayHardwareBlocked,
  isPostQuoteWithdraw,
  isPostQuoteWithdrawTokenFilterApplied,
  isPostQuoteWithdrawTokenAllowed,
  minimumRequiredTokenBalance,
  moneyAccountPayToken,
  preferredToken,
  preferredTokensFromFlags,
  relayFixedSpread,
  targetToken,
  tokens,
}: {
  isHardwareWallet: boolean;
  isMoneyAccountDeposit: boolean;
  isMoneyPaymentOverride: boolean;
  isPayHardwareBlocked: boolean;
  isPostQuoteWithdraw: boolean;
  isPostQuoteWithdrawTokenFilterApplied: boolean;
  isPostQuoteWithdrawTokenAllowed: (
    chainId: string,
    address: string,
  ) => boolean;
  minimumRequiredTokenBalance: number;
  moneyAccountPayToken: MoneyAccountPayToken;
  preferredToken?: SetPayTokenRequest;
  preferredTokensFromFlags: PreferredPayToken[];
  relayFixedSpread: RelayFixedSpreadConfig;
  targetToken?: { address: Hex; chainId: Hex };
  tokens: Asset[];
}): { address: Hex; chainId: Hex } | undefined {
  const targetTokenFallback = targetToken
    ? {
        address: targetToken.address,
        chainId: targetToken.chainId,
      }
    : undefined;

  if (isHardwareWallet && isPayHardwareBlocked) {
    return targetTokenFallback;
  }

  if (isMoneyPaymentOverride) {
    return moneyAccountPayToken;
  }

  // Exclude zero-balance EOA tokens from every money-account deposit selection
  // path. `minimumRequiredTokenBalance` defaults to 0, so a $0 preferred /
  // no-fee row (for example Monad mUSD) would otherwise outrank a funded token
  // and the deposit would open on a token that can never fund it. If none are
  // funded, leave the pay token unresolved so the deposit prefill lifecycle can
  // settle as skipped instead of holding the amount skeleton up forever.
  const fundedTokens = isMoneyAccountDeposit
    ? tokens.filter((token) => (token.fiat?.balance ?? 0) > 0)
    : tokens;
  const gasFundedChainIds = new Set(
    tokens
      .filter(
        (token) =>
          token.isNative &&
          token.chainId &&
          hasPositiveRawBalance(token.rawBalance),
      )
      .map((token) => String(token.chainId).toLowerCase()),
  );
  const hardwareGasEligibleTokens =
    isHardwareWallet && isMoneyAccountDeposit
      ? fundedTokens.filter(
          (token) =>
            token.isNative ||
            gasFundedChainIds.has(String(token.chainId).toLowerCase()),
        )
      : fundedTokens;
  const selectableTokens = hardwareGasEligibleTokens.length
    ? hardwareGasEligibleTokens
    : fundedTokens;

  // Without a post-quote withdraw allowlist, `preferredToken` is the
  // destination: honor it even if the user has no wallet balance of it.
  if (isPostQuoteWithdraw && preferredToken) {
    if (!isPostQuoteWithdrawTokenFilterApplied) {
      return preferredToken;
    }

    if (
      isPostQuoteWithdrawTokenAllowed(
        preferredToken.chainId,
        preferredToken.address,
      )
    ) {
      return preferredToken;
    }
  } else if (preferredToken) {
    const preferredTokenAvailable = selectableTokens.some(
      (token) =>
        token.address?.toLowerCase() === preferredToken.address.toLowerCase() &&
        String(token.chainId)?.toLowerCase() ===
          preferredToken.chainId.toLowerCase(),
    );

    if (preferredTokenAvailable) {
      return preferredToken;
    }
  }

  const preferredFromFlags = getPreferredToken({
    isPostQuoteWithdraw,
    minimumRequiredTokenBalance,
    preferredTokensFromFlags,
    tokens: selectableTokens,
  });
  if (preferredFromFlags) {
    return preferredFromFlags;
  }

  if (isPostQuoteWithdrawTokenFilterApplied && tokens.length === 0) {
    return undefined;
  }

  // Same as mobile / Pay-with picker: prefer a no-fee source (subsidized
  // route or same-token Monad mUSD) that meets the fiat minimum before
  // falling through to the first funding token. Hardware payers get no
  // no-fee routes, so there is nothing to prefer.
  if (selectableTokens.length && !isPostQuoteWithdraw && !isHardwareWallet) {
    const noFeeCandidates = selectableTokens
      .filter((token) => {
        if (!token.chainId || !token.address) {
          return false;
        }
        if ((token.fiat?.balance ?? 0) < minimumRequiredTokenBalance) {
          return false;
        }
        return isNoFeePayToken(
          relayFixedSpread,
          token.address,
          String(token.chainId),
        );
      })
      .sort((a, b) => (b.fiat?.balance ?? 0) - (a.fiat?.balance ?? 0));

    if (noFeeCandidates.length) {
      return {
        address: noFeeCandidates[0].address as Hex,
        chainId: noFeeCandidates[0].chainId as Hex,
      };
    }
  }

  if (selectableTokens.length) {
    return {
      address: selectableTokens[0].address as Hex,
      chainId: selectableTokens[0].chainId as Hex,
    };
  }

  // Non-post-quote-withdraw flows (money-account deposit, perps deposit,
  // etc.): do not fall back to the required destination token when the
  // account has no funding balance. Leaving payToken unset empties the
  // selector. The blocking account-no-funds alert is money-account-deposit
  // only; other deposit types rely on the empty/skeleton pay-with UI.
  // Post-quote withdraws still use the destination token as a known-safe
  // default.
  if (isPostQuoteWithdraw) {
    return targetTokenFallback;
  }

  return undefined;
}

function hasPositiveRawBalance(rawBalance: Hex | undefined): boolean {
  return Boolean(rawBalance && BigInt(rawBalance) > 0n);
}

function getPreferredToken({
  isPostQuoteWithdraw,
  minimumRequiredTokenBalance,
  preferredTokensFromFlags,
  tokens,
}: {
  isPostQuoteWithdraw: boolean;
  minimumRequiredTokenBalance: number;
  preferredTokensFromFlags: PreferredPayToken[];
  tokens: Asset[];
}): { address: Hex; chainId: Hex } | undefined {
  if (!preferredTokensFromFlags.length) {
    return undefined;
  }

  const candidates = preferredTokensFromFlags.reduce<Asset[]>(
    (result, preferred) => {
      const matchingToken = tokens.find(
        (token) =>
          token.address?.toLowerCase() === preferred.address.toLowerCase() &&
          String(token.chainId)?.toLowerCase() ===
            preferred.chainId.toLowerCase(),
      );

      if (matchingToken) {
        result.push(matchingToken);
      }

      return result;
    },
    [],
  );

  // Post-quote withdraws: first held preferred token (no fiat floor).
  if (isPostQuoteWithdraw && candidates.length) {
    return {
      address: candidates[0].address as Hex,
      chainId: candidates[0].chainId as Hex,
    };
  }

  const eligible = candidates
    .filter(
      (token) => (token.fiat?.balance ?? 0) >= minimumRequiredTokenBalance,
    )
    .sort((a, b) => (b.fiat?.balance ?? 0) - (a.fiat?.balance ?? 0));

  if (!eligible.length) {
    return undefined;
  }

  return {
    address: eligible[0].address as Hex,
    chainId: eligible[0].chainId as Hex,
  };
}
