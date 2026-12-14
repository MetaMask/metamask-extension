# Braze identity and banners

Braze identifies users with the primary SRP's Profile Sync canonical profile
ID (`external_id`, matching Mobile) and serves home banners for the
`extension-wallet-home` placement. `@braze/web-sdk` runs inside the hidden
preinstalled snap
([`@metamask/braze-snap`](https://github.com/MetaMask/internal-snaps/tree/main/packages/braze-snap)),
so no extension document or extension dependency includes Braze code.

## Gates (`BrazeService` + `shared/lib/braze.ts`)

| State                                                                                  | Action                                                                                                                      |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Onboarding incomplete, Basic Functionality off, or both MetaMetrics & marketing off    | `clear`: clear the snap's unencrypted state and in-memory banner cache (0 network calls; defers if `Installing`/`Updating`) |
| Locked, auto-sign-in pending, missing profile ID, or no UI document open (`!isUiOpen`) | `keep`: leave persisted Braze state intact so background wakeups never start sessions                                       |
| Unlocked, signed in, canonical profile ID present, either consent on, and UI open      | `identify`: send `syncUser` (`profileId`, ISO 639-1 `language`, `config`), retrying if `flushed: false`                     |

## Banners

- `BrazeService` exposes `getBanner`, `logBannerImpression`, `logBannerClick`, and `dismissBanner` to the UI via `RouteMessenger`, and emits `BrazeService:userIdentified` after `syncUser` flushes so mounts racing with onboarding sign-in or snap installation re-fetch automatically.
- `getBanner` waits up to 5 seconds on pending dismissals and queued identity syncs, caches banners per profile ID in memory for 180 seconds (avoiding tab-switch churn against Braze's 5-token / 180s `banners/sync` bucket; `dismissBanner` clears the cache immediately so the next mount checks for a replacement banner), serves any stale cached banner immediately while refreshing in the background (publishing `BrazeService:bannerUpdated` if the banner changed), and sanitizes image (`https:` only) and link (`https:` without credentials) URLs.
- `logBannerImpression` deduplicates impressions per session in memory and in the snap so custom events (`Banner Display`, `Banner Select`, `Banner Dismissed`) only flush when newly accepted by Braze.
- `builds.yml` provides `BRAZE_SDK_ENDPOINT` plus dev/prod `BRAZE_WEB_API_KEY` defaults (`setEnvironmentVariables` selects the prod key for `main` `production` / `release-candidate` builds and the dev key otherwise); test builds (`IN_TEST`) and builds overriding `BRAZE_WEB_API_KEY` to empty omit the preinstalled snap and skip registering `BrazeService`.

Pull requests modifying the `@metamask/braze-snap` version, the params sent by `braze-service.ts`, the snap ID, origin, or clear path require review from `@MetaMask/engagement` and snap owners.
