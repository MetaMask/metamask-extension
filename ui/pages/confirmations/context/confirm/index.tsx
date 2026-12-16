import React, {
  ReactElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { TransactionMeta } from '@metamask/transaction-controller';

import { usePrevious } from '../../../../hooks/usePrevious';
import { getIsHardwareWalletErrorModalVisible } from '../../../../selectors';
import useCurrentConfirmation from '../../hooks/useCurrentConfirmation';
import {
  navigateConfirmationExit,
  useConfirmationNavigationOptions,
  type ConfirmationGoBackAction,
} from '../../hooks/useConfirmationNavigation';
import useSyncConfirmPath from '../../hooks/useSyncConfirmPath';
import { Confirmation } from '../../types/confirm';

/**
 * Reduced max token amount written by `useMaxTokenFeeRefresher`. Holds the
 * reduced calldata and the simulation key from before the reduction, used to
 * detect when the resimulation of the reduced amount has finished.
 */
export type MaxTokenFeeAdjustment = {
  data: string;
  simulationKey: string;
};

/**
 * Progress of the max token amount adjustment for one transaction. The
 * confirmation hides the amount, alerts and confirm until it is settled.
 */
export type MaxTokenFeeState = {
  transactionId: string;
  adjustment?: MaxTokenFeeAdjustment;
  isSettled?: boolean;
};

export type ConfirmContextType = {
  /** @deprecated Use useTransactionMetadataRequest hook instead. */
  currentConfirmation: Confirmation;
  transactionMetadataRequestOverride?: TransactionMeta;
  isScrollToBottomCompleted: boolean;
  setIsScrollToBottomCompleted: (isScrollToBottomCompleted: boolean) => void;
  /** Route to use for cancel / reject / auto-exit; captured once from URL on mount. */
  goBackTo: string | undefined;
  /**
   * `pop` when this confirmation was pushed onto history. Captured once from
   * the URL on mount, with `goBackTo`.
   */
  goBackAction?: ConfirmationGoBackAction;
  /**
   * In-app route to show on exit after a submit or removal. Back still uses
   * `goBackTo`, as does the fallback when omitted.
   */
  goToAfterSubmit?: string;
  /**
   * Call before triggering a navigation elsewhere (e.g. navigating back to
   * the Send page) to prevent the auto-exit effect below from racing it with
   * its own navigate(goBackTo ?? DEFAULT_ROUTE) once the confirmation is
   * rejected/removed. See CONF-1865.
   */
  suppressAutoExit: () => void;
  /**
   * The amount field has changed and Pay has not committed that amount yet.
   * Confirm stays disabled, and quote rows stay pending, until it matches.
   */
  isAmountPending: boolean;
  setIsAmountPending: (isAmountPending: boolean) => void;
  /**
   * Max token amount adjustment for the current confirmation. Undefined until
   * `useMaxTokenFeeRefresher` records progress for this transaction.
   */
  maxTokenFee?: MaxTokenFeeState;
  setMaxTokenFeeAdjustment: (
    transactionId: string,
    adjustment: MaxTokenFeeAdjustment,
  ) => void;
  setMaxTokenFeeSettled: (transactionId: string) => void;
};

export const ConfirmContext = createContext<ConfirmContextType | undefined>(
  undefined,
);

export const ConfirmContextProvider = ({
  children,
  confirmationId,
  currentConfirmationOverride,
  initialIsAmountPending = false,
}: React.PropsWithChildren<{
  children: ReactElement;
  confirmationId?: string;
  /** When provided, injects this as currentConfirmation (e.g. for gas modal opened from cancel-speedup). Skips route sync and navigation. */
  currentConfirmationOverride?: Confirmation;
  /** Test hook for a confirmation that opens with a typed amount still pending. */
  initialIsAmountPending?: boolean;
}>) => {
  const {
    goBackTo: goBackFromUrl,
    goBackAction: goBackActionFromUrl,
    goToAfterSubmit: goToAfterSubmitFromUrl,
  } = useConfirmationNavigationOptions();
  const [goBackTo] = useState(goBackFromUrl);
  const [goBackAction] = useState(goBackActionFromUrl);
  // `goToAfterSubmit` should only apply to the confirmation that this provider
  // opened on. This is the same as the confirmationId provided to the provider.
  const { id: routeConfirmationId } = useParams<{ id: string }>();
  const [{ goToAfterSubmit, confirmationId: goToAfterSubmitOwnerId }] =
    useState(() => ({
      goToAfterSubmit: goToAfterSubmitFromUrl,
      confirmationId: confirmationId ?? routeConfirmationId,
    }));
  const { key: locationKey } = useLocation();
  const [isScrollToBottomCompleted, setIsScrollToBottomCompleted] =
    useState(true);
  const [isAmountPending, setIsAmountPending] = useState(
    initialIsAmountPending,
  );
  const [maxTokenFeeState, setMaxTokenFeeState] = useState<MaxTokenFeeState>();
  const { currentConfirmation: currentConfirmationFromHook } =
    useCurrentConfirmation(confirmationId);
  const currentConfirmation =
    currentConfirmationOverride ?? currentConfirmationFromHook;

  // Ignore progress recorded for a previous confirmation.
  const maxTokenFee =
    maxTokenFeeState?.transactionId === currentConfirmation?.id
      ? maxTokenFeeState
      : undefined;

  const setMaxTokenFeeAdjustment = useCallback(
    (transactionId: string, adjustment: MaxTokenFeeAdjustment) => {
      setMaxTokenFeeState((previous) =>
        previous?.transactionId === transactionId && previous.isSettled
          ? previous
          : { transactionId, adjustment },
      );
    },
    [],
  );

  const setMaxTokenFeeSettled = useCallback((transactionId: string) => {
    setMaxTokenFeeState((previous) => ({
      ...(previous?.transactionId === transactionId ? previous : {}),
      transactionId,
      isSettled: true,
    }));
  }, []);
  const transactionMetadataRequestOverride =
    currentConfirmationOverride && 'txParams' in currentConfirmationOverride
      ? currentConfirmationOverride
      : undefined;

  useSyncConfirmPath(
    currentConfirmationOverride === undefined ? currentConfirmation : undefined,
  );
  const navigate = useNavigate();
  const previousConfirmation = usePrevious(currentConfirmation);
  const shouldNavigateHomeRef = useRef(false);
  const autoExitSuppressedRef = useRef(false);
  const isHardwareWalletErrorModalVisible = useSelector(
    getIsHardwareWalletErrorModalVisible,
  );

  const suppressAutoExit = useCallback(() => {
    autoExitSuppressedRef.current = true;
  }, []);

  /**
   * The hook below takes care of navigating to the home page when the confirmation not acted on by user
   * but removed by us, this can happen in cases like when dapp changes network.
   * We also skip navigation if the hardware wallet error modal is visible to allow for retry functionality,
   * or if suppressAutoExit() was called (e.g. a caller is already navigating elsewhere, such as back to Send).
   */
  useEffect(() => {
    if (currentConfirmationOverride !== undefined) {
      return;
    }
    if (previousConfirmation && !currentConfirmation) {
      shouldNavigateHomeRef.current = true;
    }

    if (shouldNavigateHomeRef.current && !isHardwareWalletErrorModalVisible) {
      shouldNavigateHomeRef.current = false;
      if (autoExitSuppressedRef.current) {
        autoExitSuppressedRef.current = false;
        return;
      }
      navigateConfirmationExit(navigate, {
        goBackTo,
        goBackAction,
        goToAfterSubmit:
          previousConfirmation?.id === goToAfterSubmitOwnerId
            ? goToAfterSubmit
            : undefined,
        locationKey,
      });
    }
  }, [
    currentConfirmationOverride,
    previousConfirmation,
    currentConfirmation,
    navigate,
    goBackTo,
    goBackAction,
    goToAfterSubmit,
    goToAfterSubmitOwnerId,
    locationKey,
    isHardwareWalletErrorModalVisible,
  ]);

  const value = useMemo(
    () => ({
      currentConfirmation,
      transactionMetadataRequestOverride,
      isScrollToBottomCompleted,
      setIsScrollToBottomCompleted,
      goBackTo,
      goBackAction,
      goToAfterSubmit,
      suppressAutoExit,
      isAmountPending,
      setIsAmountPending,
      maxTokenFee,
      setMaxTokenFeeAdjustment,
      setMaxTokenFeeSettled,
    }),
    [
      currentConfirmation,
      transactionMetadataRequestOverride,
      isScrollToBottomCompleted,
      setIsScrollToBottomCompleted,
      goBackTo,
      goBackAction,
      goToAfterSubmit,
      suppressAutoExit,
      isAmountPending,
      setIsAmountPending,
      maxTokenFee,
      setMaxTokenFeeAdjustment,
      setMaxTokenFeeSettled,
    ],
  );

  return (
    <ConfirmContext.Provider value={value as ConfirmContextType}>
      {children}
    </ConfirmContext.Provider>
  );
};

export const useConfirmContext = <CurrentConfirmation = Confirmation>() => {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error(
      'useConfirmContext must be used within an ConfirmContextProvider',
    );
  }
  return context as {
    /** @deprecated Use useTransactionMetadataRequest hook instead. */
    currentConfirmation: CurrentConfirmation;
    transactionMetadataRequestOverride?: TransactionMeta;
    isScrollToBottomCompleted: boolean;
    setIsScrollToBottomCompleted: (isScrollToBottomCompleted: boolean) => void;
    goBackTo: string | undefined;
    goBackAction?: ConfirmationGoBackAction;
    goToAfterSubmit?: string;
    suppressAutoExit: () => void;
    isAmountPending: boolean;
    setIsAmountPending: (isAmountPending: boolean) => void;
    maxTokenFee?: MaxTokenFeeState;
    setMaxTokenFeeAdjustment: (
      transactionId: string,
      adjustment: MaxTokenFeeAdjustment,
    ) => void;
    setMaxTokenFeeSettled: (transactionId: string) => void;
  };
};
