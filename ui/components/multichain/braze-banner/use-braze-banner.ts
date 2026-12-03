import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { BrazeBanner } from '../../../../shared/lib/braze';
import { captureException } from '../../../../shared/lib/sentry';
import {
  isInternalRouteHref,
  resolveTrustedDeepLinkHref,
} from '../../../helpers/utils/resolve-deep-link-href';
import { useMessenger } from '../../../hooks/useMessenger';
import type { BrazeBannerMessenger } from './braze-banner-messenger';

export type UseBrazeBannerResult = {
  /** The banner to render, or `null`. Never a control banner. */
  banner: BrazeBanner | null;
  onClick: () => void;
  onDismiss: () => void;
};

/**
 * Load the banner for a placement on mount, and retry once `BrazeService`
 * finishes identifying the user if Profile Sync sign-in or snap installation
 * was still in progress when the page mounted (for example right after
 * completing onboarding).
 *
 * The impression is logged as soon as the banner is received, including for
 * control banners, which render nothing.
 *
 * @param placementId - The placement ID.
 * @returns The banner and its interaction handlers.
 */
export function useBrazeBanner(placementId: string): UseBrazeBannerResult {
  const messenger = useMessenger<BrazeBannerMessenger>();
  const navigate = useNavigate();
  const [banner, setBanner] = useState<BrazeBanner | null>(null);
  const resolvedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    resolvedRef.current = false;

    const loadBanner = async () => {
      if (resolvedRef.current) {
        return;
      }

      const result = await messenger.call(
        'BrazeService:getBanner',
        placementId,
      );
      if (cancelled || resolvedRef.current || !result) {
        return;
      }

      resolvedRef.current = true;
      if (!result.isControl) {
        setBanner(result);
      }
      await messenger.call(
        'BrazeService:logBannerImpression',
        placementId,
        result.id,
      );
    };

    const handleUserIdentified = () => {
      loadBanner().catch(captureException);
    };

    messenger.subscribe('BrazeService:userIdentified', handleUserIdentified);
    loadBanner().catch(captureException);

    return () => {
      cancelled = true;
      messenger.unsubscribe(
        'BrazeService:userIdentified',
        handleUserIdentified,
      );
    };
  }, [messenger, placementId]);

  const onClick = useCallback(() => {
    if (!banner?.deeplink) {
      return;
    }

    const { deeplink } = banner;

    messenger
      .call('BrazeService:logBannerClick', placementId, banner.id)
      .catch(captureException);

    // Resolve MetaMask universal links to internal wallet routes in place, and
    // open external https links, redirects, or unrecognized deep-link paths in
    // a new tab.
    resolveTrustedDeepLinkHref(deeplink)
      .then(async (href) => {
        if (isInternalRouteHref(href)) {
          navigate(href);
        } else {
          await global.platform.openTab({ url: href });
        }
      })
      .catch(captureException);
  }, [banner, messenger, navigate, placementId]);

  const onDismiss = useCallback(() => {
    if (!banner) {
      return;
    }

    resolvedRef.current = true;
    setBanner(null);
    messenger
      .call('BrazeService:dismissBanner', placementId, banner.id)
      .catch(captureException);
  }, [banner, messenger, placementId]);

  return { banner, onClick, onDismiss };
}
