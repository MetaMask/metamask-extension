import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { type TransactionMeta } from '@metamask/transaction-controller';

import {
  PREPARE_SWAP_ROUTE,
  CROSS_CHAIN_SWAP_ROUTE,
  UNLOCK_ROUTE,
  CONNECT_ROUTE,
  CONFIRMATION_V_NEXT_ROUTE,
  CONFIRM_TRANSACTION_ROUTE,
  CONFIRM_ADD_SUGGESTED_TOKEN_ROUTE,
  CONFIRM_ADD_SUGGESTED_NFT_ROUTE,
  SHIELD_PLAN_ROUTE,
  TRANSACTION_SHIELD_ROUTE,
  BATCH_SELL_ROOT_ROUTE,
  SYNC_ACCOUNTS_ROUTE,
  DEFAULT_ROUTE,
} from '../../helpers/constants/routes';
import { getConfirmationRoute } from '../confirmations/hooks/useConfirmationNavigation';
import { getEnvironmentType } from '../../../shared/lib/environment-type';
import { getIsQrSyncEnabled } from '../../../shared/lib/environment';
import {
  ENVIRONMENT_TYPE_FULLSCREEN,
  ENVIRONMENT_TYPE_POPUP,
  ENVIRONMENT_TYPE_SIDEPANEL,
  SNAP_MANAGE_ACCOUNTS_CONFIRMATION_TYPES,
} from '../../../shared/constants/app';
import {
  getTransactions,
  selectHasApprovalFlows,
  selectHasBatchSellQuotes,
  selectHasBridgeQuotes,
  selectPendingApprovalsForNavigation,
} from '../../selectors';
import { selectIsQrSyncResumable } from '../../selectors/qr-sync/qr-sync';
import { useModalState } from '../../hooks/useModalState';
import { isMusdConversionTransaction } from '../../components/app/musd/utils';
import { resetBridgeController } from '../../ducks/bridge/actions';
import { useDispatch } from '../../store/hooks';
import { getIsUnlocked } from '../../ducks/metamask/base-selectors';

const EXEMPTED_ROUTES = [
  CROSS_CHAIN_SWAP_ROUTE,
  UNLOCK_ROUTE,
  CONNECT_ROUTE,
  CONFIRMATION_V_NEXT_ROUTE,
  CONFIRM_TRANSACTION_ROUTE,
  CONFIRM_ADD_SUGGESTED_TOKEN_ROUTE,
  CONFIRM_ADD_SUGGESTED_NFT_ROUTE,
  // shield approval transaction back to shield plan and transaction shield settings page on cancel/confirm, need to be exempted otherwise it will redirect to home page
  SHIELD_PLAN_ROUTE,
  TRANSACTION_SHIELD_ROUTE,
  BATCH_SELL_ROOT_ROUTE,
  SYNC_ACCOUNTS_ROUTE,
];

const SNAP_APPROVAL_TYPES = [
  'wallet_installSnapResult',
  SNAP_MANAGE_ACCOUNTS_CONFIRMATION_TYPES.confirmAccountCreation,
  SNAP_MANAGE_ACCOUNTS_CONFIRMATION_TYPES.confirmAccountRemoval,
  SNAP_MANAGE_ACCOUNTS_CONFIRMATION_TYPES.showSnapAccountRedirect,
];

export const ConfirmationRouter = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const location = useLocation();
  const { pathname } = location;
  const { closeModals } = useModalState();

  const envType = getEnvironmentType();
  const isFullscreen = envType === ENVIRONMENT_TYPE_FULLSCREEN;
  const isPopup = envType === ENVIRONMENT_TYPE_POPUP;
  const isSidePanel = envType === ENVIRONMENT_TYPE_SIDEPANEL;

  const isQrSyncEnabled = getIsQrSyncEnabled();
  const isQrSyncResumable = useSelector(selectIsQrSyncResumable);
  const hasBridgeQuotes = useSelector(selectHasBridgeQuotes);
  const hasBatchSellQuotes = useSelector(selectHasBatchSellQuotes);
  const pendingApprovals = useSelector(selectPendingApprovalsForNavigation);
  const hasApprovalFlows = useSelector(selectHasApprovalFlows);
  const isUnlocked = useSelector(getIsUnlocked);

  // Only resume a leftover QR sync, swap, or batch sell on the first screen we check
  const hasCheckedResumeRef = useRef(false);
  const transactions = useSelector(getTransactions) as TransactionMeta[];

  // Ported from home.component - checkStatusAndNavigate()
  const checkStatusAndNavigate = useCallback(() => {
    const isInitialCheck = !hasCheckedResumeRef.current;
    const canResume = isPopup && isInitialCheck;
    const canResumeQrSync =
      (isPopup || isSidePanel) &&
      isInitialCheck &&
      isQrSyncEnabled &&
      isQrSyncResumable;
    hasCheckedResumeRef.current = true;

    if (canResumeQrSync) {
      closeModals();
      navigate(SYNC_ACCOUNTS_ROUTE, { replace: true });
    } else if (canResume && hasBatchSellQuotes) {
      closeModals();
      navigate(DEFAULT_ROUTE, { replace: true });
      dispatch(resetBridgeController());
    } else if (canResume && hasBridgeQuotes) {
      closeModals();
      navigate(CROSS_CHAIN_SWAP_ROUTE + PREPARE_SWAP_ROUTE);
    } else if (pendingApprovals.length || hasApprovalFlows) {
      const url = getConfirmationRoute(
        pendingApprovals?.[0]?.id,
        pendingApprovals,
        hasApprovalFlows,
        '',
      );

      if (url) {
        closeModals();
        navigate(url, { replace: true });
      }
    }
  }, [
    closeModals,
    dispatch,
    hasApprovalFlows,
    hasBatchSellQuotes,
    hasBridgeQuotes,
    isPopup,
    isQrSyncEnabled,
    isQrSyncResumable,
    isSidePanel,
    navigate,
    pendingApprovals,
  ]);

  // Runs on all routes (not just home), so skip navigation on exempted routes
  const isExemptedRoute = EXEMPTED_ROUTES.some((route) =>
    pathname.startsWith(route),
  );

  // Ported from home.component - hasAllowedPopupRedirectApprovals()
  const hasAllowedPopupRedirectApprovals = pendingApprovals.some((approval) =>
    SNAP_APPROVAL_TYPES.includes(approval.type),
  );

  const hasSwapRelatedNavigation = hasBridgeQuotes;

  const isMUSDConversionTransaction = pendingApprovals.some(
    (approval) =>
      transactions.find(
        (tx) =>
          isMusdConversionTransaction(tx) &&
          tx.id === approval?.requestData?.txId,
      ),
    [transactions, pendingApprovals],
  );

  const isFullscreenExemption =
    isFullscreen &&
    !hasAllowedPopupRedirectApprovals &&
    !hasSwapRelatedNavigation &&
    !isMUSDConversionTransaction;

  // Ported from home.component - componentDidUpdate()
  useEffect(() => {
    if (!isUnlocked || isExemptedRoute) {
      return;
    }

    if (isFullscreenExemption) {
      return;
    }

    checkStatusAndNavigate();
  }, [
    checkStatusAndNavigate,
    isExemptedRoute,
    isFullscreenExemption,
    isUnlocked,
  ]);

  return null;
};
