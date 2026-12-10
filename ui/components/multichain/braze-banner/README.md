# Braze home banner

Renders the Braze banner for the `extension-wallet-home` placement with
MetaMask design-system components. The Braze SDK runs in the preinstalled
`@metamask/braze-snap` rather than in UI documents: the component asks
`BrazeService` for the banner through the route messenger and receives plain
fields (see `BrazeBanner` in `shared/lib/braze.ts`). Campaign HTML never
reaches the UI.

## Configuration

- Build with `BRAZE_WEB_API_KEY` and `BRAZE_SDK_ENDPOINT`. Test builds never
  enable Braze.
- Enable the `brazeBannerHomeMinVersion` remote flag, for example
  `{ "enabled": true, "minimumVersion": "13.52.0" }`. When the flag is on, the
  Braze banner replaces the carousel on the wallet home, as on Mobile, whether
  or not a campaign is available.
- In the Braze dashboard, create the **`extension-wallet-home`** placement and
  target it with a Banner campaign.
- A banner is only served to an unlocked wallet with onboarding complete, Basic
  Functionality on, MetaMetrics or marketing consent enabled, and Profile Sync
  signed in.

## Campaign properties

| Property        | Type            | Use                                                               |
| --------------- | --------------- | ----------------------------------------------------------------- |
| `body`          | string          | Required; banners without a body are not shown                    |
| `title`         | string          | Optional heading                                                  |
| `cta_label`     | string          | Action text, shown only when there is no title                    |
| `image_url`     | image or string | Optional `https` image, loaded without a referrer                 |
| `deeplink`      | string          | Optional `https` link (MetaMask deep link or external URL)        |
| `campaign_name` | string          | Adds the `Banner Display`, `Banner Select` and `Banner Dismissed` |
|                 |                 | custom events                                                     |
| `variant_name`  | string          | Optional property of those custom events                          |

Values that do not meet these rules are dropped by the snap or `BrazeService`:
an image or link that is not `https` (or embeds credentials) is dropped,
making a banner without a valid link non-interactive. Valid links resolve
through `resolveTrustedDeepLinkHref` so recognized MetaMask universal links
navigate in place, while external `https` URLs, redirects, and unrecognized
deep-link paths open in a new tab.

## Behavior

- The banner is requested once per mount. `BrazeService` caches banners in
  memory for 180 seconds (avoiding tab-switch churn against Braze's 5-token /
  180s `banners/sync` bucket); once expired, it serves the stale cached banner
  immediately while refreshing in the background and pushes
  `BrazeService:bannerUpdated` if the banner changed. `getBanner` caps queued
  sync waits at 5 seconds, while banner interactions wait for queued syncs so
  dismissals are not dropped.
- The impression is logged once per session when the banner is received. Control
  banners (users held out of the campaign) render nothing but still log their
  impression without emitting a custom event.
- Clicking the card logs the click and opens the link. The close button is a
  separate target: it hides the banner immediately, clears the cached banner so
  the next mount checks for a follow-up campaign, and dismisses it in Braze.
