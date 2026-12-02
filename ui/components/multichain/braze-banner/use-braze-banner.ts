import { useCallback, useEffect, useRef, useState } from 'react';
import type { BrazeBanner } from '../../../../shared/lib/braze';
import { captureException } from '../../../../shared/lib/sentry';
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

    messenger
      .call('BrazeService:logBannerClick', placementId, banner.id)
      .catch(captureException);
    // Banner links are MetaMask universal links, so the deep-link router
    // handles them, including its interstitial.
    global.platform.openTab({ url: banner.deeplink });
  }, [banner, messenger, placementId]);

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
