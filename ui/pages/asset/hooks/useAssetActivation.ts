import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { errorCodes } from '@metamask/rpc-errors';
import { parseCaipAssetType, isCaipAssetType } from '@metamask/utils';

import {
  getIsAssetRequireActivate,
  isAssetSupportActivation,
} from '../../../selectors/stellar-assets';
import { getMultichainBalances } from '../../../selectors/multichain';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { forceUpdateMetamaskState } from '../../../store/actions';
import {
  ASSET_ACTIVATION_LOADER_ROUTE,
  PREVIOUS_ROUTE,
} from '../../../helpers/constants/routes';
import { toast } from '../../../components/ui/toast/toast';
import { getChangeTrustOptRequests } from '../utils/trustline-requests';
import { getInternalAccountBySelectedAccountGroupAndCaip } from '../../../selectors/multichain-accounts/account-tree';

/**
 * Manages trustline activation and deactivation for supported assets (Stellar classic tokens and XRP Ledger IOUs).
 *
 * @param params - Hook parameters.
 * @param params.assetId - Asset id for the trustline asset.
 * @param params.assetSymbol - Symbol of the asset.
 * @returns Trustline actions, loading flags, error state, activation requirement, and whether deactivation is allowed. For assets that do not require a trustline, actions are inert and deactivation is disabled.
 */
export const useAssetActivation = ({
  assetId,
  assetSymbol,
}: {
  assetId: string;
  assetSymbol?: string;
}) => {
  const t = useI18nContext();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const chainId = isCaipAssetType(assetId)
    ? parseCaipAssetType(assetId).chainId
    : undefined;

  const resolvedAccountId = useSelector((state) => {
    if (!chainId) {
      return undefined;
    }

    return getInternalAccountBySelectedAccountGroupAndCaip(state, chainId)?.id;
  });

  const multichainBalances = useSelector(getMultichainBalances);

  const balanceAmount =
    resolvedAccountId && assetId
      ? multichainBalances[resolvedAccountId]?.[assetId]?.amount
      : undefined;

  const requiresActivate = useSelector((state) =>
    getIsAssetRequireActivate(state, {
      assetId,
      accountId: resolvedAccountId,
    }),
  );

  // Classic asset with an active trustline (not requiring activation).
  const canDeactivate = Boolean(
    isAssetSupportActivation(assetId) &&
    !requiresActivate &&
    resolvedAccountId &&
    chainId,
  );

  const [isDeactivating, setIsDeactivating] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const dismissErrorMessage = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const deactivateAsset = useCallback(async () => {
    const requests = getChangeTrustOptRequests(assetId);
    if (
      !canDeactivate ||
      !requests ||
      !resolvedAccountId ||
      !chainId ||
      !isCaipAssetType(assetId)
    ) {
      return;
    }

    const hasNonZeroBalance = Boolean(balanceAmount && balanceAmount !== '0');
    const balanceDisplay = balanceAmount ?? '0';

    setErrorMessage(null);
    setIsDeactivating(true);
    // Same pattern as non-EVM send: park on a loader so fullscreen can reach the
    // snap dialog (ConfirmationRouter does not auto-navigate there).
    navigate(ASSET_ACTIVATION_LOADER_ROUTE);
    try {
      await requests.delete({
        accountId: resolvedAccountId,
        assetId,
        scope: chainId,
      });
      await forceUpdateMetamaskState(dispatch);
    } catch (error: unknown) {
      const errorCode = (error as { code?: number })?.code;
      const isUserRejection =
        errorCode === errorCodes.provider.userRejectedRequest;
      if (!isUserRejection) {
        const message = hasNonZeroBalance
          ? (t('assetDeactivationNonZeroBalanceError', [
              balanceDisplay,
              assetSymbol,
            ]) as string)
          : (t('assetDeactivationError') as string);
        // Loader replaced this screen; surface the error on return via toast.
        toast.error(message);
        setErrorMessage(message);
      }
    } finally {
      setIsDeactivating(false);
      // Once the snap confirmation has replaced the loader, the confirmation
      // page redirects on close. Navigating back here as well races that
      // redirect. Only leave if we never left the loader.
      if (isRemainOnAssetActivationLoader()) {
        navigate(PREVIOUS_ROUTE);
      }
    }
  }, [
    assetId,
    assetSymbol,
    balanceAmount,
    canDeactivate,
    chainId,
    dispatch,
    navigate,
    resolvedAccountId,
    t,
  ]);

  const activateAsset = useCallback(async () => {
    const requests = getChangeTrustOptRequests(assetId);
    // Non-classic / already-active assets have requiresActivate === false.
    if (
      !requests ||
      !resolvedAccountId ||
      !chainId ||
      !isCaipAssetType(assetId) ||
      !requiresActivate
    ) {
      return;
    }
    setErrorMessage(null);
    setIsActivating(true);
    // Same pattern as non-EVM send: park on a loader so fullscreen can reach the
    // snap dialog (ConfirmationRouter does not auto-navigate there).
    navigate(ASSET_ACTIVATION_LOADER_ROUTE);
    try {
      const result = await requests.add({
        accountId: resolvedAccountId,
        assetId,
        scope: chainId,
      });
      if (result.status === false) {
        // Snap showed the account funding prompt; no trustline tx was submitted.
        return;
      }
      await forceUpdateMetamaskState(dispatch);
    } catch (error: unknown) {
      const errorCode = (error as { code?: number })?.code;
      const isUserRejection =
        errorCode === errorCodes.provider.userRejectedRequest;
      if (!isUserRejection) {
        const message = t('assetActivationError') as string;
        // Loader replaced this screen; surface the error on return via toast.
        toast.error(message);
        setErrorMessage(message);
      }
    } finally {
      setIsActivating(false);
      // Once the snap confirmation has replaced the loader, the confirmation
      // page redirects on close. Navigating back here as well races that
      // redirect. Only leave if we never left the loader.
      if (isRemainOnAssetActivationLoader()) {
        navigate(PREVIOUS_ROUTE);
      }
    }
  }, [
    assetId,
    chainId,
    dispatch,
    navigate,
    requiresActivate,
    resolvedAccountId,
    t,
  ]);

  return {
    deactivateAsset,
    activateAsset,
    canDeactivate,
    requiresActivate,
    isDeactivating,
    isActivating,
    errorMessage,
    dismissErrorMessage,
  };
};

/**
 * Returns whether the current route is still the asset activation loader.
 *
 * The loader replaces history when the snap confirmation opens, so callers use
 * this to avoid racing the confirmation page's own redirect on close.
 *
 * @returns True when the current route is the asset activation loader.
 */
function isRemainOnAssetActivationLoader() {
  const pathname = window.location.hash.replace(/^#/u, '').split('?')[0];
  return pathname === ASSET_ACTIVATION_LOADER_ROUTE;
}
