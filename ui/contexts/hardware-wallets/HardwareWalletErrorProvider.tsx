import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import { ErrorCode, HardwareWalletError } from '@metamask/hw-wallet-sdk';
import { AppReviewBlocker } from '@metamask-previews/app-review-controller';
import {
  showModal,
  hideModal,
  closeCurrentNotificationWindow,
} from '../../store/actions';
import { getIsHardwareWalletErrorModalVisible } from '../../selectors';
import { HARDWARE_WALLET_REPAIR_ROUTE } from '../../helpers/constants/routes';
import { useDispatch } from '../../store/hooks';
import { isInE2eTest } from '../../../shared/lib/environment';
import { useAppReview } from '../../hooks/useAppReview';
import {
  HardwareWalletProvider,
  useHardwareWalletConfig,
  useHardwareWalletState,
  useHardwareWalletActions,
} from './HardwareWalletContext';
import {
  ConnectionStatus,
  HardwareWalletType,
  type EnsureDeviceReadyOptions,
} from './types';
import {
  HARDWARE_WALLET_ERROR_MODAL_NAME,
  HARDWARE_WALLET_REPAIR_WALLET_TYPE_PARAM,
} from './constants';
import {
  getHardwareWalletErrorCode,
  isUserRejectedHardwareWalletError,
} from './rpcErrorUtils';
import { isHardwareWalletErrorModalRoute } from './utils';

/**
 * Route prefixes where hardware wallet error modals should auto-show.
 * This restricts auto-shown errors to transaction, signing, and bridge pages.
 * Manually triggered errors (via showErrorModal) are not affected.
 */
type ShowErrorModalOptions = {
  /**
   * Readiness check run when the user retries, for flows targeting a device
   * other than the selected account's.
   */
  ensureDeviceReady?: () => Promise<boolean>;
  /**
   * Readiness options passed to the selected account's `ensureDeviceReady`
   * when the user retries from the error modal.
   */
  ensureDeviceReadyOptions?: EnsureDeviceReadyOptions;
};

type HardwareWalletErrorContextType = {
  /**
   * Manually show the error modal with a specific error
   */
  showErrorModal: (error: unknown, options?: ShowErrorModalOptions) => void;

  /**
   * Manually dismiss the error modal
   */
  dismissErrorModal: () => void;

  /**
   * Check if an error modal is currently displayed
   */
  isErrorModalVisible: boolean;

  /**
   * Enable/disable hardware wallet error modal display.
   * When suppressed, both auto-shown and manually triggered modals are blocked.
   */
  setErrorModalSuppressed: (isSuppressed: boolean) => void;
};

const HardwareWalletErrorContext =
  createContext<HardwareWalletErrorContextType | null>(null);

export const useHardwareWalletError = (): HardwareWalletErrorContextType => {
  const context = useContext(HardwareWalletErrorContext);
  if (!context) {
    throw new Error(
      'useHardwareWalletError must be used within HardwareWalletErrorProvider',
    );
  }
  return context;
};

type HardwareWalletErrorProviderProps = {
  children: ReactNode;
};

/**
 * Internal component that monitors the hardware wallet context for errors
 *
 * @param options0 - The component props
 * @param options0.children - Child components to render
 */
const HardwareWalletErrorMonitor = ({ children }: { children: ReactNode }) => {
  const dispatch = useDispatch();
  const location = useLocation();
  const isHardwareWalletErrorModalVisible = useSelector(
    getIsHardwareWalletErrorModalVisible,
  );

  // Optimized: Use split hooks to subscribe only to what we need
  const { isHardwareWalletAccount } = useHardwareWalletConfig();
  const { connectionState } = useHardwareWalletState();
  const { clearError } = useHardwareWalletActions();
  const { recordBlocker } = useAppReview();

  /**
   * Check if the current route is one where auto-shown error modals are allowed.
   * Only transaction and signing pages should auto-show errors.
   */
  const isOnErrorModalRoute = useMemo(
    () => isHardwareWalletErrorModalRoute(location.pathname),
    [location.pathname],
  );

  // Store the current error to display (independent of connection state)
  const [displayedError, setDisplayedError] = useState<unknown | null>(null);
  const [isErrorModalSuppressed, setErrorModalSuppressed] = useState(false);
  const isModalOpenRef = useRef(false);
  const wasModalVisibleRef = useRef(isHardwareWalletErrorModalVisible);
  // Track if the modal was manually shown (vs from connection state)
  // Manually shown modals should NOT be dismissed based on selected account
  const isManuallyShownRef = useRef(false);
  // Whether the open modal is about a device other than the selected
  // account's, in which case closing it must not touch the selected account's
  // connection state.
  const isTargetDeviceModalRef = useRef(false);

  const resetModalState = useCallback(() => {
    isModalOpenRef.current = false;
    isManuallyShownRef.current = false;
    isTargetDeviceModalRef.current = false;
    setDisplayedError(null);
    dispatch(hideModal());
  }, [dispatch]);

  /**
   * Handle retry action from the modal
   */
  const handleRetry = useCallback(() => {
    // Keep the modal open while the user retries on their device.
  }, []);

  /**
   * Handle cancel/close action from the modal
   */
  const handleCancel = useCallback(() => {
    const isTargetDeviceModal = isTargetDeviceModalRef.current;
    resetModalState();
    if (!isTargetDeviceModal) {
      clearError();
    }
    // Close the popup if there are no more pending approvals
    dispatch(closeCurrentNotificationWindow());
  }, [clearError, dispatch, resetModalState]);

  const openRepairPage = useCallback((walletType?: HardwareWalletType) => {
    const queryString = walletType
      ? new URLSearchParams({
          [HARDWARE_WALLET_REPAIR_WALLET_TYPE_PARAM]: walletType,
        }).toString()
      : null;

    globalThis.platform.openExtensionInBrowser(
      HARDWARE_WALLET_REPAIR_ROUTE,
      queryString,
    );
  }, []);

  /**
   * Manually dismiss the error modal
   */
  const dismissErrorModal = useCallback(() => {
    if (isModalOpenRef.current) {
      const isTargetDeviceModal = isTargetDeviceModalRef.current;
      resetModalState();
      if (!isTargetDeviceModal) {
        clearError();
      }
      // Close the popup if there are no more pending approvals
      dispatch(closeCurrentNotificationWindow());
    }
  }, [clearError, dispatch, resetModalState]);

  /**
   * Check if an error is a user rejection (UserRejected or UserCancelled)
   */
  const isUserRejection = useCallback((error: unknown): boolean => {
    if (error instanceof HardwareWalletError) {
      return (
        error.code === ErrorCode.UserRejected ||
        error.code === ErrorCode.UserCancelled
      );
    }

    // Also check by code directly for errors that lost their class type
    const errorCode = getHardwareWalletErrorCode(error);
    return (
      errorCode === ErrorCode.UserRejected ||
      errorCode === ErrorCode.UserCancelled
    );
  }, []);

  /**
   * Show error modal (internal implementation)
   */
  const showErrorModalInternal = useCallback(
    (error: unknown, skipFilters = false, options?: ShowErrorModalOptions) => {
      // For user rejections/cancellations: dismiss any open modal and close the popup
      // unless explicitly forced (manual calls can show these errors)
      if (!skipFilters && isUserRejection(error)) {
        if (isModalOpenRef.current) {
          isModalOpenRef.current = false;
          isManuallyShownRef.current = false;
          isTargetDeviceModalRef.current = false;
          setDisplayedError(null);
          dispatch(hideModal());
        }
        dispatch(closeCurrentNotificationWindow());
        return;
      }

      // Don't show if we're already displaying the exact same error instance (unless forced)
      if (!skipFilters && displayedError === error) {
        return;
      }

      setDisplayedError(error);
      isModalOpenRef.current = true;
      isTargetDeviceModalRef.current = Boolean(options?.ensureDeviceReady);
      if (skipFilters) {
        // Manually shown errors - mark them as manually shown
        // so they won't be dismissed by the selected account check
        isManuallyShownRef.current = true;
      }

      recordBlocker(AppReviewBlocker.HardwareWalletError);

      const modalPayload = {
        name: HARDWARE_WALLET_ERROR_MODAL_NAME,
        error,
        onRetry: handleRetry,
        onCancel: handleCancel,
        onRepairDevice: openRepairPage,
        ensureDeviceReady: options?.ensureDeviceReady,
        ensureDeviceReadyOptions: options?.ensureDeviceReadyOptions,
        isOpen: true,
      };
      dispatch(showModal(modalPayload));
    },
    [
      dispatch,
      displayedError,
      handleCancel,
      handleRetry,
      isUserRejection,
      openRepairPage,
      recordBlocker,
    ],
  );

  /**
   * Manually show error modal (public API)
   * This allows components to manually trigger the error modal
   */
  const showErrorModal = useCallback(
    (error: unknown, options?: ShowErrorModalOptions) => {
      if (isErrorModalSuppressed) {
        return;
      }
      // When called manually, we skip the filters (allow user cancellations, duplicates, etc.)
      showErrorModalInternal(error, true, options);
    },
    [isErrorModalSuppressed, showErrorModalInternal],
  );

  /**
   * Monitor connection state for NEW errors
   * Only capture errors, don't auto-dismiss when state changes
   */
  useEffect(() => {
    if (
      wasModalVisibleRef.current &&
      !isHardwareWalletErrorModalVisible &&
      isModalOpenRef.current
    ) {
      resetModalState();
      if (connectionState.status === ConnectionStatus.ErrorState) {
        clearError();
      }
    }
    wasModalVisibleRef.current = isHardwareWalletErrorModalVisible;
  }, [
    clearError,
    connectionState.status,
    isHardwareWalletErrorModalVisible,
    resetModalState,
  ]);

  useEffect(() => {
    if (
      isErrorModalSuppressed &&
      (isModalOpenRef.current || isHardwareWalletErrorModalVisible)
    ) {
      resetModalState();
    }
  }, [
    isErrorModalSuppressed,
    isHardwareWalletErrorModalVisible,
    resetModalState,
  ]);

  useEffect(() => {
    // Don't dismiss manually shown modals based on selected account.
    // This is important for signature flows where the signing account
    // (from msgParams.from) may be a hardware wallet even if the
    // currently selected account is not.
    if (isManuallyShownRef.current) {
      return;
    }

    // Reset state when not a hardware wallet account (for auto-shown modals only)
    if (!isHardwareWalletAccount && displayedError) {
      resetModalState();
      return;
    }

    if (!isHardwareWalletAccount) {
      return;
    }

    if (isErrorModalSuppressed) {
      return;
    }

    // E2E has no physical device; auto-shown connection modals block flows that
    // already skip ensureDeviceReady (same policy as useHardwareFooter).
    if (isInE2eTest()) {
      return;
    }

    // Only auto-show errors on transaction, signing, and bridge pages.
    // Other pages (e.g. home) should not show auto-triggered error modals.
    if (!isOnErrorModalRoute) {
      return;
    }

    // Check if we have a NEW error state
    if (connectionState.status === ConnectionStatus.ErrorState) {
      const { error } = connectionState;
      if (!error || isUserRejectedHardwareWalletError(error)) {
        return;
      }

      // Check if this is actually a different error by comparing error codes
      // Object reference equality (error !== displayedError) doesn't work reliably
      // because new error objects are created each time connection state changes
      const errorCode = getHardwareWalletErrorCode(error);
      const displayedErrorCode = getHardwareWalletErrorCode(displayedError);

      // Only show modal if the error code has changed
      // OR if we haven't shown an error yet (displayedError is null)
      // Note: showErrorModalInternal will handle user rejections by dismissing the modal
      if (errorCode !== displayedErrorCode || !displayedError) {
        showErrorModalInternal(error, false);
      }
    }
  }, [
    connectionState,
    isHardwareWalletAccount,
    isOnErrorModalRoute,
    isErrorModalSuppressed,
    showErrorModalInternal,
    displayedError,
    resetModalState,
  ]);

  /**
   * Cleanup modal on unmount
   */
  useEffect(() => {
    return () => {
      if (isModalOpenRef.current) {
        dispatch(hideModal());
        isModalOpenRef.current = false;
        setDisplayedError(null);
      }
    };
  }, [dispatch]);

  // Use displayedError to determine visibility instead of ref
  // This ensures the context value updates when the modal state changes
  const isErrorModalVisible = displayedError !== null;

  const contextValue = useMemo<HardwareWalletErrorContextType>(
    () => ({
      showErrorModal,
      dismissErrorModal,
      isErrorModalVisible,
      setErrorModalSuppressed,
    }),
    [
      dismissErrorModal,
      isErrorModalVisible,
      setErrorModalSuppressed,
      showErrorModal,
    ],
  );

  return (
    <HardwareWalletErrorContext.Provider value={contextValue}>
      {children}
    </HardwareWalletErrorContext.Provider>
  );
};

/**
 * Provider that monitors hardware wallet errors and displays them via modals.
 * This provider wraps the HardwareWalletProvider and uses the HardwareWalletContext
 * to detect errors and show appropriate modals with recovery instructions.
 *
 * @param options0 - The component props
 * @param options0.children - Child components to render
 */
export const HardwareWalletErrorProvider = ({
  children,
}: HardwareWalletErrorProviderProps) => {
  return (
    <HardwareWalletProvider>
      <HardwareWalletErrorMonitor>{children}</HardwareWalletErrorMonitor>
    </HardwareWalletProvider>
  );
};
