import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import {
  useNavigate,
  useLocation,
  useSearchParams,
  type NavigateFunction,
} from 'react-router-dom';
import { ApprovalType } from '@metamask/controller-utils';
import { ApprovalRequest } from '@metamask/approval-controller';
import { isStrictHexString } from '@metamask/byte-utils';
import { Json } from '@metamask/type-utils';

import { TEMPLATED_CONFIRMATION_APPROVAL_TYPES } from '../confirmation/templates/approval-types';
import {
  CONFIRM_ADD_SUGGESTED_NFT_ROUTE,
  CONFIRM_ADD_SUGGESTED_TOKEN_ROUTE,
  CONFIRM_TRANSACTION_ROUTE,
  CONFIRMATION_V_NEXT_ROUTE,
  CONNECT_ROUTE,
  DECRYPT_MESSAGE_REQUEST_PATH,
  DEFAULT_ROUTE,
  ENCRYPTION_PUBLIC_KEY_REQUEST_PATH,
  PREVIOUS_ROUTE,
  SIGNATURE_REQUEST_PATH,
} from '../../../helpers/constants/routes';
import { isSignatureTransactionType } from '../utils';
import {
  getApprovalFlows,
  selectPendingApprovalsForNavigation,
} from '../../../selectors';
import { sanitizeRedirectUrl } from '../../../../shared/lib/safe-redirect';
import type { SetPayTokenRequest } from './pay/types';

export enum ConfirmationLoader {
  Default = 'default',
  CustomAmount = 'customAmount',
  Send = 'send',
}

/**
 * Pre-selected payment method for a confirmation, passed as a query param.
 * Mirrors mobile `PayWithOption` so Money Account → Perps (and similar)
 * entry points can lock the source of funds without showing the token picker.
 */
export enum PayWithOption {
  MoneyAccount = 'money_account',
}

/**
 * How to leave a confirmation.
 *
 * `pop` is for confirmations opened with a history push (`navigateToTransaction`).
 * Back must pop that entry. Replacing it with `goBackTo` leaves two copies of
 * the page underneath, so the next in-app back press appears to do nothing.
 * Flows that open the confirmation with `replace` (Perps deposit, mUSD
 * conversion) omit this and put `goBackTo` back with replace.
 */
export enum ConfirmationGoBackAction {
  Pop = 'pop',
}

/**
 * Query params scoped to a single confirmation entry point. They must not
 * survive navigation to another pending confirmation via `getConfirmationRoute`.
 */
const FLOW_SCOPED_SEARCH_PARAMS = [
  'goToAfterSubmit',
  'payWithOption',
  'preferredPaymentTokenAddress',
  'preferredPaymentTokenChainId',
] as const;

export function sanitizeConfirmationSearchParams(
  queryString: string = '',
): string {
  if (!queryString.length) {
    return '';
  }

  const normalizedQuery = queryString.startsWith('?')
    ? queryString.slice(1)
    : queryString;

  if (!normalizedQuery.length) {
    return '';
  }

  const params = new URLSearchParams(normalizedQuery);
  FLOW_SCOPED_SEARCH_PARAMS.forEach((param) => params.delete(param));

  const sanitized = params.toString();
  return sanitized.length ? `?${sanitized}` : '';
}

const CONNECT_APPROVAL_TYPES = [
  ApprovalType.WalletRequestPermissions,
  'wallet_installSnap',
  'wallet_updateSnap',
  'wallet_installSnapResult',
];

export type ConfirmationNavigationOptions = {
  loader?: ConfirmationLoader;
  goBackTo?: string;
  /**
   * Set when the confirmation was pushed onto history. Back then pops that
   * entry instead of replacing it with `goBackTo`.
   */
  goBackAction?: ConfirmationGoBackAction;
  /**
   * In-app route to show on exit after a submit or removal. Back still uses
   * `goBackTo`, as does the fallback when omitted.
   */
  goToAfterSubmit?: string;
  payWithOption?: PayWithOption;
  /**
   * Token the confirmation should select as the source of funds.
   */
  preferredPaymentToken?: SetPayTokenRequest;
  /**
   * Replace the current history entry instead of pushing. Back then replaces
   * the confirmation with `goBackTo` rather than popping to the current page.
   */
  replace?: boolean;
};

/**
 * Leave a confirmation without duplicating the page it was opened from.
 *
 * A pushed confirmation (Money deposit / withdraw) sits on top of `goBackTo`.
 * Replacing the confirmation entry with that same URL leaves two identical
 * history entries, so the next `navigate(-1)` stays on the same screen.
 * Popping removes the confirmation and reveals the original entry.
 *
 * A confirmation opened with `replace` (Perps deposit, mUSD conversion) has
 * no copy of `goBackTo` underneath, so back puts that route back with replace.
 * The first history entry (`location.key === 'default'`) also replaces, so a
 * notification window does not call `history.back()` out of the extension.
 *
 * `goToAfterSubmit` is an explicit destination, so it always replaces the
 * current entry and takes priority over popping.
 *
 * @param navigate - React Router navigate.
 * @param options - Captured return route, how the confirmation was opened, and the current history key.
 * @param options.goBackTo - In-app route to show when there is nothing to pop.
 * @param options.goBackAction - `pop` when the confirmation was pushed.
 * @param options.goToAfterSubmit - In-app route to show after a submit or removal, instead of going back.
 * @param options.locationKey - React Router location key. `'default'` is the first entry.
 */
export function navigateConfirmationExit(
  navigate: NavigateFunction,
  {
    goBackTo,
    goBackAction,
    goToAfterSubmit,
    locationKey,
  }: {
    goBackTo?: string;
    goBackAction?: ConfirmationGoBackAction;
    goToAfterSubmit?: string;
    locationKey: string;
  },
): void {
  if (goToAfterSubmit) {
    navigate(goToAfterSubmit, { replace: true });
    return;
  }

  if (
    goBackAction === ConfirmationGoBackAction.Pop &&
    locationKey !== 'default'
  ) {
    navigate(PREVIOUS_ROUTE);
    return;
  }

  navigate(goBackTo ?? DEFAULT_ROUTE, { replace: true });
}

export function useConfirmationNavigation() {
  const confirmations = useSelector(selectPendingApprovalsForNavigation);
  const approvalFlows = useSelector(getApprovalFlows);
  const navigate = useNavigate();
  const { search: queryString } = useLocation();
  const count = confirmations.length;

  const getIndex = useCallback(
    (confirmationId?: string) => {
      if (!confirmationId) {
        return 0;
      }

      return confirmations.findIndex(({ id }) => id === confirmationId);
    },
    [confirmations],
  );

  const navigateToId = useCallback(
    (confirmationId?: string) => {
      const url = getConfirmationRoute(
        confirmationId,
        confirmations,
        Boolean(approvalFlows?.length),
        queryString,
      );

      if (url) {
        navigate(url, { replace: true });
      }
    },
    [approvalFlows?.length, confirmations, navigate, queryString],
  );

  const navigateToIndex = useCallback(
    (index: number) => {
      const nextConfirmation = confirmations[index];
      navigateToId(nextConfirmation?.id);
    },
    [confirmations, navigateToId],
  );

  const navigateNext = useCallback(
    (confirmationId: string) => {
      const pendingConfirmations = confirmations.filter(
        (confirmation) => confirmation.id !== confirmationId,
      );
      if (pendingConfirmations.length >= 1) {
        const index = getIndex(pendingConfirmations[0].id);
        navigateToIndex(index);
      }
    },
    [confirmations, getIndex, navigateToIndex],
  );

  const navigateToTransaction = useCallback(
    (transactionId: string, options: ConfirmationNavigationOptions = {}) => {
      const params = new URLSearchParams();

      if (options.loader && options.loader !== ConfirmationLoader.Default) {
        params.set('loader', options.loader);
      }

      if (options.goBackTo) {
        params.set('goBackTo', options.goBackTo);
      }

      if (options.goToAfterSubmit) {
        params.set('goToAfterSubmit', options.goToAfterSubmit);
      }

      if (options.payWithOption) {
        params.set('payWithOption', options.payWithOption);
      }

      if (options.preferredPaymentToken) {
        params.set(
          'preferredPaymentTokenAddress',
          options.preferredPaymentToken.address,
        );
        params.set(
          'preferredPaymentTokenChainId',
          options.preferredPaymentToken.chainId,
        );
      }

      const pathname = `${CONFIRM_TRANSACTION_ROUTE}/${transactionId}`;

      if (options.replace) {
        navigate({ pathname, search: params.toString() }, { replace: true });
        return;
      }

      // A pushed confirmation must pop on back, or `goBackTo` is written on
      // top of the page that is already the previous entry.
      params.set('goBackAction', ConfirmationGoBackAction.Pop);

      navigate({ pathname, search: params.toString() });
    },
    [navigate],
  );

  return {
    confirmations,
    count,
    getIndex,
    navigateNext,
    navigateToId,
    navigateToIndex,
    navigateToTransaction,
  };
}

export function getConfirmationRoute(
  confirmationId: string | undefined,
  confirmations: ApprovalRequest<Record<string, Json>>[],
  hasApprovalFlows: boolean,
  queryString: string = '',
) {
  const hasNoConfirmations = confirmations?.length <= 0 || !confirmationId;

  if (hasApprovalFlows && hasNoConfirmations) {
    return CONFIRMATION_V_NEXT_ROUTE;
  }

  if (hasNoConfirmations) {
    return '';
  }

  const nextConfirmation = confirmations.find(
    (confirmation) => confirmation.id === confirmationId,
  );

  if (!nextConfirmation) {
    return '';
  }

  const type = nextConfirmation.type as ApprovalType;

  if (
    TEMPLATED_CONFIRMATION_APPROVAL_TYPES.find(
      (approvalType) => approvalType === type,
    ) !== undefined
  ) {
    return `${CONFIRMATION_V_NEXT_ROUTE}/${confirmationId}`;
  }

  if (isSignatureTransactionType(nextConfirmation)) {
    return `${CONFIRM_TRANSACTION_ROUTE}/${confirmationId}${SIGNATURE_REQUEST_PATH}`;
  }
  if (type === ApprovalType.Transaction) {
    let url = `${CONFIRM_TRANSACTION_ROUTE}/${confirmationId}`;
    const sanitizedQueryString = sanitizeConfirmationSearchParams(queryString);
    if (sanitizedQueryString.length) {
      url = `${url}${sanitizedQueryString}`;
    }
    return url;
  }

  if (type === ApprovalType.AddEthereumChain) {
    return `${CONFIRM_TRANSACTION_ROUTE}/${confirmationId}`;
  }

  if (type === ApprovalType.EthDecrypt) {
    return `${CONFIRM_TRANSACTION_ROUTE}/${confirmationId}${DECRYPT_MESSAGE_REQUEST_PATH}`;
  }

  if (type === ApprovalType.EthGetEncryptionPublicKey) {
    return `${CONFIRM_TRANSACTION_ROUTE}/${confirmationId}${ENCRYPTION_PUBLIC_KEY_REQUEST_PATH}`;
  }

  if (CONNECT_APPROVAL_TYPES.includes(type)) {
    return `${CONNECT_ROUTE}/${confirmationId}`;
  }

  const tokenId = (
    nextConfirmation?.requestData?.asset as Record<string, unknown>
  )?.tokenId as string;

  if (type === ApprovalType.WatchAsset && !tokenId) {
    return CONFIRM_ADD_SUGGESTED_TOKEN_ROUTE;
  }

  if (type === ApprovalType.WatchAsset && tokenId) {
    return CONFIRM_ADD_SUGGESTED_NFT_ROUTE;
  }

  return '';
}

export function useConfirmationNavigationOptions(): ConfirmationNavigationOptions {
  const [searchParams] = useSearchParams();

  const loader =
    (searchParams.get('loader') as ConfirmationLoader) ??
    ConfirmationLoader.Default;

  const goBackTo = sanitizeRedirectUrl(searchParams.get('goBackTo'));

  const goToAfterSubmit = sanitizeRedirectUrl(
    searchParams.get('goToAfterSubmit'),
  );

  const goBackAction =
    searchParams.get('goBackAction') === ConfirmationGoBackAction.Pop
      ? ConfirmationGoBackAction.Pop
      : undefined;

  const payWithOptionParam = searchParams.get('payWithOption');
  const payWithOption =
    payWithOptionParam === PayWithOption.MoneyAccount
      ? PayWithOption.MoneyAccount
      : undefined;

  const preferredPaymentTokenAddress = searchParams.get(
    'preferredPaymentTokenAddress',
  );
  const preferredPaymentTokenChainId = searchParams.get(
    'preferredPaymentTokenChainId',
  );
  const preferredPaymentToken =
    isStrictHexString(preferredPaymentTokenAddress) &&
    isStrictHexString(preferredPaymentTokenChainId)
      ? {
          address: preferredPaymentTokenAddress,
          chainId: preferredPaymentTokenChainId,
        }
      : undefined;

  return {
    loader,
    goBackTo,
    goBackAction,
    goToAfterSubmit,
    payWithOption,
    preferredPaymentToken,
  };
}
