import { memo, useCallback, useEffect, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  BATCH_SELL_SELECT_ROUTE,
  DEFAULT_ROUTE,
} from '../../helpers/constants/routes';
import { selectIsNetworkMenuOpen } from '../../selectors';
import { getIsBatchSellEnabled } from '../../selectors/batch-sell/feature-flags';
import { toggleNetworkMenu } from '../../store/actions';
import { setHomeDeepLinkQrCode } from '../../ducks/app/app';
import { useDispatch } from '../../store/hooks';

import { HomeQueryParams } from '../../../shared/lib/deep-links/routes/home';
import {
  BridgeQueryParams,
  LIMIT_ORDER_TAB,
  RECURRING_SWAPS_TAB,
} from '../../../shared/lib/deep-links/routes/swap';
import { isDeepLinkHost } from '../../../shared/lib/deep-links/common';

export type HomeDeepLinkQrCode = {
  deeplinkUrl: string;
  descriptionKey: string;
  titleKey: string;
};

type HomeDeepLinkActionsProps = Record<string, never>;

function isDeepLinkUrlForPath(urlString: string | undefined, pathname: string) {
  if (!urlString) {
    return false;
  }

  try {
    const url = new URL(urlString);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      isDeepLinkHost(url.hostname) &&
      url.pathname === pathname
    );
  } catch {
    return false;
  }
}

function isSwapDeepLinkUrlForTab(urlString: string | undefined, tab: string) {
  if (!urlString || !isDeepLinkUrlForPath(urlString, '/swap')) {
    return false;
  }

  return new URL(urlString).searchParams.get(BridgeQueryParams.Tab) === tab;
}

/**
 * Reusable hook to handle deep link actions for the home route.
 */
export const useHomeDeepLinkEffects = () => {
  const { pathname } = useLocation();
  const isHomeRoute = pathname === DEFAULT_ROUTE;

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const isNetworkMenuOpen = useSelector(selectIsNetworkMenuOpen);
  const batchSellEnabled = useSelector(getIsBatchSellEnabled);
  const dispatch = useDispatch();

  const openNetworkSelectorModal = useCallback(() => {
    if (!isNetworkMenuOpen) {
      dispatch(toggleNetworkMenu());
    }
  }, [dispatch, isNetworkMenuOpen]);

  const handleBatchSellDeepLink = useCallback(
    (deeplinkUrl: string) => {
      if (batchSellEnabled) {
        navigate(BATCH_SELL_SELECT_ROUTE);
        return;
      }

      dispatch(
        setHomeDeepLinkQrCode({
          deeplinkUrl,
          descriptionKey: 'deepLinkQrBatchSellDescription',
          titleKey: 'deepLinkQrBatchSellTitle',
        }),
      );
    },
    [batchSellEnabled, navigate, dispatch],
  );

  const openLimitOrderQrCodeModal = useCallback(
    (deeplinkUrl: string) => {
      dispatch(
        setHomeDeepLinkQrCode({
          deeplinkUrl,
          descriptionKey: 'deepLinkQrLimitOrderDescription',
          titleKey: 'deepLinkQrLimitOrderTitle',
        }),
      );
    },
    [dispatch],
  );

  const openOrangeQrCodeModal = useCallback(
    (deeplinkUrl: string) => {
      dispatch(
        setHomeDeepLinkQrCode({
          deeplinkUrl,
          descriptionKey: 'deepLinkQrOrangeDescription',
          titleKey: 'deepLinkQrOrangeTitle',
        }),
      );
    },
    [dispatch],
  );

  const openPredictQrCodeModal = useCallback(
    (deeplinkUrl: string) => {
      dispatch(
        setHomeDeepLinkQrCode({
          deeplinkUrl,
          descriptionKey: 'deepLinkQrPredictDescription',
          titleKey: 'deepLinkQrPredictTitle',
        }),
      );
    },
    [dispatch],
  );

  const openRecurringSwapsQrCodeModal = useCallback(
    (deeplinkUrl: string) => {
      dispatch(
        setHomeDeepLinkQrCode({
          deeplinkUrl,
          descriptionKey: 'deepLinkQrRecurringSwapsDescription',
          titleKey: 'deepLinkQrRecurringSwapsTitle',
        }),
      );
    },
    [dispatch],
  );

  const openTrendingQrCodeModal = useCallback(
    (deeplinkUrl: string) => {
      dispatch(
        setHomeDeepLinkQrCode({
          deeplinkUrl,
          descriptionKey: 'deepLinkQrTrendingDescription',
          titleKey: 'deepLinkQrTrendingTitle',
        }),
      );
    },
    [dispatch],
  );

  const deepLinkHandlers: Record<
    HomeQueryParams,
    {
      isValidParam: (param?: string) => boolean;
      action: (param: string) => void;
    }
  > = useMemo(
    () => ({
      [HomeQueryParams.BatchSellDeeplinkUrl]: {
        isValidParam: (param?: string) =>
          isDeepLinkUrlForPath(param, '/batch-sell'),
        action: handleBatchSellDeepLink,
      },
      [HomeQueryParams.LimitOrderDeeplinkUrl]: {
        isValidParam: (param) =>
          isSwapDeepLinkUrlForTab(param, LIMIT_ORDER_TAB),
        action: openLimitOrderQrCodeModal,
      },
      [HomeQueryParams.OpenNetworkSelector]: {
        isValidParam: (param?: string) => param?.toLowerCase() === 'true',
        action: openNetworkSelectorModal,
      },
      [HomeQueryParams.OrangeDeeplinkUrl]: {
        isValidParam: (param?: string) =>
          isDeepLinkUrlForPath(param, '/orange'),
        action: openOrangeQrCodeModal,
      },
      [HomeQueryParams.PredictDeeplinkUrl]: {
        isValidParam: (param?: string) =>
          isDeepLinkUrlForPath(param, '/predict'),
        action: openPredictQrCodeModal,
      },
      [HomeQueryParams.RecurringSwapsDeeplinkUrl]: {
        isValidParam: (param) =>
          isSwapDeepLinkUrlForTab(param, RECURRING_SWAPS_TAB),
        action: openRecurringSwapsQrCodeModal,
      },
      [HomeQueryParams.TrendingDeeplinkUrl]: {
        isValidParam: (param?: string) =>
          isDeepLinkUrlForPath(param, '/trending'),
        action: openTrendingQrCodeModal,
      },
    }),
    [
      handleBatchSellDeepLink,
      openLimitOrderQrCodeModal,
      openNetworkSelectorModal,
      openOrangeQrCodeModal,
      openPredictQrCodeModal,
      openRecurringSwapsQrCodeModal,
      openTrendingQrCodeModal,
    ],
  );

  const clearDeepLinkParams = useCallback(() => {
    setSearchParams((params) => {
      Object.keys(deepLinkHandlers).forEach((key) => {
        params.delete(key);
      });
      return params;
    });
  }, [setSearchParams, deepLinkHandlers]);

  const handleDeepLinkAction = useCallback(
    (action: (param: string) => void, param: string) => {
      clearDeepLinkParams();
      action(param);
    },
    [clearDeepLinkParams],
  );

  useEffect(() => {
    if (!isHomeRoute) {
      return;
    }

    for (const [key, value] of searchParams.entries()) {
      const deepLink = deepLinkHandlers[key as HomeQueryParams];
      if (deepLink?.isValidParam(value)) {
        handleDeepLinkAction(deepLink.action, value);
        break;
      }
    }
  }, [deepLinkHandlers, handleDeepLinkAction, isHomeRoute, searchParams]);
};

/**
 * Ghost component that manages the useHomeDeepLinkEffects.
 * Dispatches deep-link QR code data to Redux so
 * DeeplinkQrCodeModalContainer can render it independently.
 */
export const HomeDeepLinkActions = memo(() => {
  useHomeDeepLinkEffects();
  return null;
});
