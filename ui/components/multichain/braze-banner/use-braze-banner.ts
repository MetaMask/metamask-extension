import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  BrazeBanner,
  BrazeBannerUpdatedPayload,
} from '../../../../shared/lib/braze';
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
 * Load the banner for a placement on mount, retry once `BrazeService` finishes
 * identifying the user if Profile Sync sign-in or snap installation was still
 * in progress, and apply live updates pushed through
 * `BrazeService:bannerUpdated` after a stale-while-revalidate refresh.
 *
 * The impression is logged once per banner ID as soon as it is received,
 * including for control banners, which render nothing.
 *
 * @param placementId - The placement ID.
 * @returns The banner and its interaction handlers.
 */
export function useBrazeBanner(placementId: string): UseBrazeBannerResult {
  const messenger = useMessenger<BrazeBannerMessenger>();
  const navigate = useNavigate();
  const [banner, setBanner] = useState<BrazeBanner | null>(null);
  const resolvedRef = useRef(false);
  const dismissedBannerIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let currentBannerId: string | null = null;
    resolvedRef.current = false;
    dismissedBannerIdRef.current = null;

    const applyBanner = async (next: BrazeBanner | null) => {
      if (cancelled) {
        return;
      }
      if (!next) {
        currentBannerId = null;
        setBanner(null);
        return;
      }
      if (dismissedBannerIdRef.current === next.id) {
        return;
      }

      resolvedRef.current = true;
      const isNewBanner = currentBannerId !== next.id;
      currentBannerId = next.id;
      setBanner(next.isControl ? null : next);
      if (isNewBanner) {
        await messenger.call(
          'BrazeService:logBannerImpression',
          placementId,
          next.id,
        );
      }
    };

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

      await applyBanner(result);
    };

    const handleUserIdentified = () => {
      loadBanner().catch(captureException);
    };

    const handleBannerUpdated = (
      // `MessengerSubscriptions` wraps controller event args in an array when
      // forwarding through `background-connection.ts`.
      raw: BrazeBannerUpdatedPayload | [BrazeBannerUpdatedPayload],
    ) => {
      const payload = Array.isArray(raw) ? raw[0] : raw;
      if (payload?.placementId !== placementId) {
        return;
      }
      applyBanner(payload.banner).catch(captureException);
    };

    messenger.subscribe('BrazeService:userIdentified', handleUserIdentified);
    messenger.subscribe('BrazeService:bannerUpdated', handleBannerUpdated);
    loadBanner().catch(captureException);

    return () => {
      cancelled = true;
      messenger.unsubscribe(
        'BrazeService:userIdentified',
        handleUserIdentified,
      );
      messenger.unsubscribe('BrazeService:bannerUpdated', handleBannerUpdated);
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

    dismissedBannerIdRef.current = banner.id;
    setBanner(null);
    messenger
      .call('BrazeService:dismissBanner', placementId, banner.id)
      .catch(captureException);
  }, [banner, messenger, placementId]);

  return { banner, onClick, onDismiss };
}
