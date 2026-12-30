# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [13.61.1]

### Fixed

- Fixed a bug that blocked some social login users from unlocking their wallet when a password sync check failed (#48746)

## [13.61.0]

### Added

- Added FAQs explaining which Secret Recovery Phrase MetaMask Money is tied to (#48587)
- Allowed hardware wallet users to remove a hardware wallet from the manage accounts screen via the accounts list (#48441)
- Allowed adding a hardware wallet account from the accounts list (#47093)
- Added a note to the Secret Recovery Phrase and Private Key reveal warnings that no website needs your secrets to sign you in (#48286)
- Added balance refreshes after swap or bridge transactions (#48300)
- Added real-time token prices, 24-hour changes and balances to the token list, asset page and account balance (#47604)
- Added automatic retries for eligible Money Account Plus subscription payments after the account is funded (#48343)
- Added a Hyperliquid bar on the home page with Add funds and Withdraw actions when connected to Hyperliquid (#48284)

### Changed

- Updated the Hyperliquid connection bar layout and made it remember whether it was collapsed or expanded (#48423)
- Automatically focused the recipient address field when the Send screen opens (#48117)
- Updated Hyperliquid connection bar actions to navigate to Perps Home after a transaction is submitted (#48398)
- Updated 2-step verification passkey copy and displayed "On" status for configured authenticator apps (#48400)
- Updated the swap Network fee tooltip to explain gasless fees and when the fee is a large share of what you receive (#48392)
- Updated the account cell layout and copy button in the wide-screen view (#48308)

### Fixed

- Fixed Arc tokens not appearing in global token search results (#48609)
- Fixed transactions failing with a "current network does not support EIP-1559" error on networks that support EIP-1559 (#48568)
- Hid irrelevant non-EVM testnets when importing an account using a private key (#48457)
- Prevented MetaMask Pay confirmations from submitting without an available quote (#48456)
- Fixed MetaMask Pay confirmations to show "You'll receive" for input-based and subsidized quotes (#48338)
- Fixed a bug where unlimited token approvals could show as an NFT withdrawal with a raw number when token details failed to load (#48421)
- Fixed the time shown next to the price on the token chart's line view so it shows the current time instead of the start of a candle (#48484)
- Fixed a crash when opening a token or the Activity tab for wallets that still had transactions from 2018–2019 saved (#48471)
- Fixed referral links with hyphenated codes, like DATA-NERD, being ignored (#48312)
- Fixed tokenized stock assets not showing the perps Long / Short actions (#48023)
- Fixed gas estimation for transactions that remove or replace an account's smart account delegation on networks without EIP-2780 (#48340)
- Fixed a confusing error message shown when reconnecting a Ledger device while the Ethereum app is closed (#48277)
- Fixed a bug that could show a second "Confirm plan" screen after changing the crypto payment method for Shield (#48307)

## [13.60.0]

### Added

- Added a disabled loading state to network pills during network switches (#48183)
- Added support for preventing the advanced price chart from sending too many requests and stalling when switching to shorter intervals (#48285)

### Changed

- Reduced wallet startup time (#48438)
- Disabled Money Account deposits and withdrawals in the extension for users who are migrating or have migrated to MFA on MetaMask Mobile (#48014)
- Updated the wide-screen layout with larger network icons, revised pill styling, and corrected logo visibility (#48227)
- Moved the send currency toggle next to the fiat amount and hid it when the amount is invalid (#48150)
- Updated Smart Transactions dependencies and their service integration (#47995)
- Updated the MetaMask Money and Perps deposit confirmations with To rows, Convert labels, and info dialogs (#48013)
- Updated the Money vault APY to come from the Money API (#48157)
- Updated the Abstract, EDU Chain, Kaia, Flare, Songbird, and KONET network logos to square (#47871)
- Updated the MetaMask Money intro splash copy describing its benefits (#48046)
- Updated the authenticator setup QR code styling (#48142)
- Changed Discover to hide risky tokens only from the default trending list; typed search results now show all matches (#48080)

### Fixed

- Fixed Money Account withdrawals appearing under the wrong accounts by showing them in the recipient account's activity when the recipient can be identified (#48060)
- Fixed the network fee token badge on gas-included swap quotes showing the source token instead of the token the fee is paid in, and added the badge to non-sponsored swap quotes (#48322)
- Fixed stale live candles after switching intervals and added support for displaying low-liquidity token candles at the selected interval on the advanced chart (#48318)
- Fixed referral invites being cleared or replaced when completing onboarding after opening a newer referral deep link (#47887)
- Fixed hidden imported private-key accounts so they can be unhidden and then removed from the account list (#48288)
- Fixed Perps order, margin, and TP/SL failures so traders see why the action failed instead of a generic message or raw error code (#47686)
- Fixed some network logos looking washed out or clipped in network and token avatars (#48177)
- Fixed keyboard navigation so Chainlist and dropdown options can be reached with the arrow keys as well as Tab (#47163)
- Fixed a performance issue where switching chart intervals rapidly could result in missing or truncated chart data (#48190)
- Fixed a bug where the advanced chart price header was blank when OHLCV data was empty (#48196)
- Fixed Perps order size using leverage twice, misreading amounts with commas, and ignoring the limit price for limit orders (#48175)
- Fixed MetaMask Pay amount entry so that typing your full displayed balance is treated as Max instead of failing to quote (#48100)
- Fixed the Buy screen pre-selecting the top-ranked provider instead of the provider you last bought with (#48123)

## [13.59.0]

### Added

- Added an option to remember support consent preferences (#46854)
- Added a link to the referral invite terms on the invite sheet (#47892)
- Added an APY tag next to Money Account when withdrawing from Perps (#47865)
- Added a mobile QR fallback for unsupported deep links with `share=1` (#47770)
- Added tracking for background asset loading per account (#47792)

### Changed

- Restored the previous handling of referral codes in deep links (#48140)
- Moved the Money CTA under the token name on the wide token table (#48098)
- Changed the wide-screen redesign from a feature flag to an A/B test (#48057)
- Changed the gated wide layout to start at 900px instead of 768px (#47840)
- Updated Permit2 approval screens to show the token, amount, spender, and expiration before confirmation (#47797)
- Updated marketing consent and data-deletion copy (#47941)

### Fixed

- Fixed a bug that could make the full screen view unresponsive after adding an account or forgetting a hardware wallet when the wallet had many accounts (#48186)
- Fixed the Solana token logo showing on a white background in token avatars (#48176)
- Fixed a bug that prevented custom token changes from syncing to Authenticated User Storage (#48163)
- Restored support for the MPCVault custodian in the institutional wallet snap (#48074)
- Fixed dapp confirmation popups not opening after switching the preferred view from the side panel to the popup (#48048)
- Fixed the wallet-home carousel and DeFi tab remaining visible when Basic Functionality was turned off (#48021)
- Fixed the wallet total and native-token warnings flashing transient states during initial loading (#48053)
- Fixed preinstalled Snaps receiving an unauthorized error when requesting execution permissions (#48056)
- Fixed referral invitations accepting codes excluded from a deep link signature (#47901)
- Fixed zero-value asset rows and funding prompts flashing while wallet balances loaded (#48005)
- Fixed the token details page advanced chart so the candlestick price change always reflects the last 24 hours regardless of the selected interval, and the price and percentage no longer go blank when candle data fails to load (#47979)
- Fixed Snaps continuing to make network requests after turning off Basic Functionality (#47876)
- Fixed added protection being offered for transactions whose simulation failed (#47951)
- Fixed the explorer link for Money withdrawals to another chain to open the destination chain's explorer (#47968)
- Fixed the total balance loading skeleton so it matches the balance size (#47271)
- Fixed Money card activity showing vault share amounts instead of historical mUSD values when historical valuations are enabled (#47881)
- Fixed a bug where Stellar trustline activation and removal confirmations did not appear in fullscreen (#47886)
- Fixed the transaction fee row to show Paid by MetaMask when all fees are zero, including Money Account Perps deposits and withdrawals, except when a fiat payment method is selected (#47867)

### Security

- Hid tokens with Warning, Spam, or Malicious security verdicts from the Discover Trending list and Discover token search by default (#48033)

## [13.58.0]

### Added

- Added referral invitations to deep links, including links restored after onboarding (#47665)
- Added the Money CTA to the wide-screen token table (#47870)
- Added loading of older historical data when scrolling back on the token details page chart, behind a feature flag (#47753)
- Added advanced candlestick charts on the token details page, behind a feature flag (#47751)
- Added a "No deposit fee" label next to the Money account when depositing into Perps (#47831)
- Added sort controls to the wide-screen token table (#47835)
- Added a new wide-screen layout for viewports over 768px, behind a feature flag (#47614)
- Added a Money deposit deep link (#47592)

### Changed

- Increased spacing in the wide-layout account overview and padding around network selector pills (#47863)
- Routed Buy deep links into the in-app Buy flow with the token preselected; users who previously connected to Portfolio are still redirected there (#46498)
- Moved the network filter and asset controls onto the account tab row in the wide layout (#47747)
- Stacked the token price and 24h change in the narrow wide-layout token table (#47757)
- Updated the MetaMask Money deposit confirmation to say where funds are added and which token is converted (#47805)
- Improved address display in confirmations and the Send flow so addresses use the available width and keep their end visible (#47726)
- Updated the Stellar network logo to a square icon (#47824)
- Updated bridge dependencies, transaction submission integration, and location values (#47426)
- Improved the first Money visit by loading the home page behind the intro splash (#47799)
- Updated the wide-screen network list with a pill-shaped toggle to show more or fewer networks (#47791)
- Updated the Add wallet screen design and fixed the back button on the Import a wallet screen, which closed the whole flow (#47780)
- Updated the account rename dialog to show "Rename account", prefill the current name, and include a clear button (#47738)
- Updated the token contract address copy confirmation on the token details page to read "Token contract address copied" (#47656)
- Updated the Swap form with separate source and destination cards, a new flip button, and a token tag for gas-included network fees (#47725)
- Updated the Money account splash with the new hero artwork and heading styling (#47716)
- Updated the Cronos network and native CRO token logos to the new brand mark (#47714)
- Updated the Perps withdraw amount input to the Grotzec typeface (#47560)

### Removed

- Removed outdated mUSD fee wording from the Perps withdraw transaction fee tooltip (#47723)
- Removed support for Chrome versions below 137 and Firefox versions below 140 (#47531)

### Fixed

- Fixed a crash when opening a MetaMask Pay confirmation with a token balance that has many decimal places (#47932)
- Fixed a bug that blocked custom token imports on chains that forked Ethereum Mainnet (such as PulseChain) whenever the token address matched a known Ethereum Mainnet token (#47928)
- Hid the X widget when all matching tokens have a missing or zero market cap (#47914)
- Fixed Perps token logo backgrounds so light logos remained visible in dark mode (#47599)
- Fixed navigation after submitting a swap or bridge so users stayed on the Swaps page instead of returning to Home (#47591)
- Fixed Discover Search crypto results to show the order provided by the search API (#47699)
- Fixed native token prices and charts on Matchain and Nomina (#47728)
- Fixed referral dialogs losing focus behind destination dialogs while preserving Terms of Use priority (#47682)
- Fixed marketing consent for social login users failing to save and snapping back in Settings (#47808)
- Fixed content jumping when dismissing the last banner on the home screen (#47769)
- Fixed JSON account import showing a wrong-password error under the file picker instead of the password field (#47802)
- Fixed transactions losing the dapp-provided or buffered gas limit when Added protection was not enabled (#47807)
- Fixed Pay with for Perps and Predict deposits so it defaults to Money Account when that balance is the highest (#47836)
- Fixed direct deep-link destinations being lost during onboarding and removed the extra pre-onboarding warning for validly signed links (#47678)
- Fixed referral invitations allowing dismissal or duplicate submission while acceptance was pending (#47668)
- Fixed the insufficient funds alert not appearing after switching from sponsored gas to paying with the native token (#47795)
- Fixed network, token and site favicon avatars so non-square images fill the avatar instead of being letterboxed (#47774)
- Fixed the Money Account splash so closing it cancels the pending deposit instead of opening MetaMask Pay (#47798)
- Fixed Perps close amounts, closed PnL and TP/SL prices so they match the MetaMask mobile app (#47777)
- Fixed a bug where a Perps position could stay visible after it closed right after its TP/SL was edited (#47796)
- Fixed a bug where a money account deposit funded from another network could be submitted without enough native token to pay for gas, causing the transaction to fail (#47689)
- Fixed the Back button leaving the extension when Swap was opened from a link (#47664)
- Fixed TP/SL and close on a perps position that had already closed: the trader is now told it is closed instead of seeing a generic failure (#47473)
- Fixed a bug where the Send network list only showed non-EVM networks after a non-EVM network was selected on the Home page (#47652)

## [13.57.0]

### Added

- Added support for withdrawing from a Money Account to hardware wallet accounts (#47111)
- Added a first-visit Money Account splash that introduces earning, trading, sending, and spending (#47626)
- Added a fee rebate banner in Swaps for users eligible for a MetaMask fee rebate (#47618)

### Changed

- Updated the Money onboarding splash with new hero artwork, heading styles, and card layout (#47716)
- Updated the Perps withdrawal amount input to the Grotzec typeface (#47560)
- Updated the MetaMask Pay amount input to the Grotzec typeface (#47565)
- Made bottom navigation available by default (#47206)
- Showed more of recipient addresses in Send (#47533)
- Updated the Money home layout for the fullscreen redesign when enabled (#47581)
- Increased the precision of send confirmation and estimated change amounts to up to eight decimal places (#47532)
- Updated Swap and Bridge amount inputs to the Grotzec typeface (#47558)
- Updated the Buy amount input to the Grotzec typeface (#47559)
- Updated warnings for outdated browsers ahead of ending support in the following release (#47451)
- Updated Terms of Use, Privacy Policy, and related legal links to use metamask.com instead of metamask.io (#47571)
- Updated onboarding card corners to match modal corners (#47550)

### Fixed

- Fixed a bug where the close button on the Transaction Shield intro modal in Settings could not be clicked (#47916)
- Fixed the nickname modal address field appearing disabled while keeping it read-only (#47593)
- Fixed the token details header to show the token name with its ticker beneath it (#47552)
- Fixed Tron balances being ignored when determining whether to show the wallet empty state (#47570)
- Fixed the order of the "Minimum received" row and typos in Swap quote card tooltips (#47642)
- Fixed Perps outage banner links so the FAQ opens the troubleshooting article and contact support opens the help center (#47617)
- Fixed a bug where a just-closed Perps trade could be missing from Perps Activity (#47643)
- Fixed spam tokens not being removed from the token list on unlock (#47609)
- Fixed Money Account deposits and withdrawals on Monad failing after opting out of gas sponsorship (#47616)
- Fixed HyperLiquid live fills stopping after a WebSocket reconnect (#47600)
- Fixed Money Account withdrawals being rejected as "Insufficient funds" when the displayed available balance was rounded up (#47569)
- Fixed native token icons for Fraxtal and Katana (#47583)
- Fixed missing error messages when non-EVM sends failed after confirmation (#47528)
- Fixed the home network filter remaining on a non-EVM network after Basic Functionality was turned off (#47494)

## [13.56.0]

### Added

- Added sponsor names to sponsored network fees in transaction confirmations (#47350)
- Enabled Rewards for Bitcoin and Tron accounts when basic functionality is enabled (#46963)

### Changed

- Updated the perpetuals market price to use the larger Hero typeface (#47503)
- Updated the stablecoin education, wallet-ready, and Transaction Shield screens to use the shared marketing layout (#47423, #47424, #47425)
- Recorded account hide and removal metrics from the Manage Accounts screen (#46403)
- Set OUSD as the default gas token on Tempo when available (#47342)
- Updated self-onboarding to accept a vault password (#47201)
- Updated the Stellar wallet integration from version 1.3.0 to 2.0.0 (#47381)
- Updated the hero typeface to Grotzec Cond Bold (#47128)
- Updated Terms of Use, Privacy Policy, and related legal links to use metamask.com instead of consensys.io (#46389)
- Improved authenticator app setup and one-time-code verification feedback (#47257)

### Removed

- Removed the Discover link from the home balance header (#47458)
- Removed the referral code field from Rewards onboarding (#46957)

### Fixed

- Fixed cashtag resolution to match exact token symbols or real-world asset tickers. (#47602)
- Automatically removed detected NFTs when they are identified as spam, while preserving manually imported and dapp-added NFTs (#47436)
- Hid inaccurate "No fee" labels for Money Account deposits from hardware wallet accounts (#47276)
- Fixed the OUSD icon in Tempo network fee errors (#47396)
- Fixed missing asset icons in asset details headers (#47376)
- Fixed NFTs not appearing when switching from a non-EVM network to All networks (#47320)
- Fixed Perps withdrawals not finding a quote when Money Account was preselected as the receive option (#47383)
- Fixed a typo in the hardware wallet error modal (#47253)
- Fixed malicious nested transactions not displaying transaction warnings (#47236)

## [13.55.0]

### Added

- Added a link to supported passkey providers when passkey setup fails because the provider is unsupported (#47275)
- Added Stellar as a default address option (#47134)
- Added a mobile QR code for Limit Order deeplinks (#47181)
- Added friendly names for known contract addresses in Activity (#47149)

### Changed

- Made marketing data collection independent of MetaMetrics and corrected the default marketing opt-in for social login users in the US (#47039)
- Disconnected the backend WebSocket when Basic functionality is turned off (#47068)
- Displayed the Money header while content loads and aligned its spacing with other pages (#47202)
- Listed networks with logos first in Chainlist dropdowns (#47205)
- Reorganized default onboarding settings into Privacy, Backup and sync, and Networks sections (#47192)
- Updated error monitoring for swap and batch-sell flows (#47183)
- Added self-onboarding support for development tooling (#46916)
- Updated how Stellar spendable balances use asset decimals (#47263)
- Updated the bundled Stellar wallet (#47198)
- Improved transaction simulation accuracy for verified contracts (#47025)
- Updated the preinstalled Stellar wallet. (#47080)

### Removed

- Removed the Speed up action from pending swap and bridge activity rows (#47152)

### Fixed

- Fixed Perps order and close failures to clearly explain slippage-related rejections (#47264)
- Fixed MetaMask Pay quotes not loading for some users with outdated token data saved from older versions (#47233)
- Fixed the token list loading state to show skeleton rows until assets load (#47248)
- Kept default test networks visible in Chainlist when Show test networks is off and enabled the setting when one is opened (#47213)
- Fixed Money balances and earnings remaining visible when privacy mode is enabled (#47139)
- Fixed duplicate native token entries in Manage Tokens (#47038)
- Added a Max option for Money account deposits using non-native tokens (#47115)
- Updated the wallet recovery completion screen and prevented onboarding content from flashing after Secret Recovery Phrase backup (#45879)
- Fixed Stellar contract-token sends showing a memo field when memos are not supported. (#46973)
- Fixed the bottom navigation bar and account header appearing on Money subpages. (#47268)
- Fixed Perps order and position-close failures to show clear slippage errors for immediate-or-cancel and price-movement rejections. (#47182, #47264)
- Fixed MetaMask Pay quotes not loading for some users with outdated token data saved from older versions. (#47233, #47272)
- Fixed errors when changing a Money Account deposit amount. (#47194)
- Fixed Bitcoin price charts showing another network's history when that network was selected. (#47109)
- Fixed Swap Back returning to Home instead of the previous page. (#46888)
- Fixed Flask builds remaining on the loading screen when Perps was not included in the build. (#47171)
- Fixed errors when opening unknown wallet pages by showing a Page Not Found screen. (#46749)
- Fixed missing native-token icons for sends in Activity on networks not supported by Bridge. (#47145)
- Fixed transaction nonce reuse when the network transaction count lagged behind a confirmed transaction. (#47085)
- Fixed Money deposits confirming the previous Max amount when Add funds was pressed before the typed amount finished updating. (#47018)
- Fixed Money routes becoming a dead end when the bottom navbar was unavailable (#47321)
- Fixed Money Account deposits on Monad being incorrectly blocked by a reserve balance alert (#47395)

### Security

- Fixed malicious and suspicious token warnings not appearing in Swaps when destination tokens were opened from deeplinks, asset pages, and other entry points. (#47097)

## [13.54.0]

### Added

- Added an earn section and dismissible banner to eligible stablecoin token details (#47056)
- Added deep links to notification settings and supported preference sections (#46753)
- Added a Perps outage banner with help-center and support links across Perps screens (#46864)
- Added token symbols to Crypto and Stocks search results (#47045)
- Added an About section to Perps market details when asset descriptions are available (#46610)
- Added feature-flagged earning CTAs to eligible token rows (#46923)

### Changed

- Updated Tron and Solana wallet support and hid amounts for incomplete swaps with zero source amounts (#47048)
- Improved monitoring for lifetime earnings API failures (#47078)
- Recorded smart transaction fee lookup errors in transaction analytics (#46825)
- Moved Import NFT from a modal to a full page (#47027)
- Reordered notification settings so Agentic CLI appears above Marketing (#47023)
- Updated the Money balance card so its summary opens the Money page and removed the mUSD label (#46901)
- Updated delegation deployment support for Ark (#46777)
- Improved Money account styling and prevented sidebar tooltips from being clipped (#47026)
- Updated preinstalled Stellar wallet support (#47080, #47084, #47224)
- Updated Perps and Predict deposits to prefill half of the selected token balance (#46892)
- Aligned the Money menu with the main menu when a scrollbar is visible (#47071)
- Enabled the bottom navigation bar for all users so Money pages are no longer a dead end when the feature flag is unavailable (#47322)

### Removed

- Removed Bitcoin account-type labels except in the multichain account address list (#47077)

### Fixed

- Prevented Bitcoin transactions with zero fees when fee estimates are zero or below one sat/vB (#47052)
- Simplified the locked hardware wallet error to a single unlock message (#46936)
- Showed the basic functionality page instead of Discover search when basic functionality is turned off (#46874)
- Updated the Import NFT banner to point to Basic Functionality when NFT media is controlled by that setting (#47044)
- Fixed Stellar contract-based token sends showing a memo field (#46973, #46975)
- Fixed Tempo networks using USD instead of pathUSD as the native currency placeholder (#47074)
- Fixed the Send flow showing fiat values when Basic Functionality is turned off (#47022)
- Fixed locked hardware wallets showing an error while browsing swap quotes (#46766)
- Fixed Money transaction details showing a `0x0` placeholder hash (#47035)
- Fixed the Add contact network dropdown border to match other form fields (#47037)
- Fixed the home balance flashing “Fund your wallet” or a zero balance during the initial asset load (#47105)
- Fixed grammar in the Arc usage notice (#47112)
- Fixed Tron energy and bandwidth values displaying incorrectly when unavailable and showed a warning instead (#47046)
- Fixed infinite loading when sending with a Keystone hardware wallet (#47088)
- Fixed QR hardware wallet transaction signing that could remain blocked by a loading screen (#47067)
- Fixed Money lifetime earnings displaying `$0.00` when the data was unavailable (#47076)
- Fixed Send Max transactions on Ink by accounting for Layer 1 gas fees (#46880)
- Fixed hardware wallet swaps and bridges from automatically retrying after a transaction was rejected (#47060)
- Fixed Perps reverse-position fee previews showing stale fees during quote refresh and unavailable estimates for invalid live position values (#47016)
- Fixed add-network suggestion lists to remain open, stay attached to the active field, and retain entered details when adding RPC or block explorer URLs (#47001)
- Fixed native Max sends to reserve gas estimated by the selected network (#46461)
- Fixed Robinhood Chain explorer links for existing users (#47019)
- Fixed failed-transaction toasts not appearing when transactions failed before submission (#46872)
- Fixed the internal error dialog to follow the selected theme (#46890)
- Fixed misleading insufficient network fee alerts on Monad when the 10 MON reserve balance requirement was the cause (#46049)
- Fixed MetaMask Pay quotes not loading for some users with outdated token data saved from older versions (#47233)
- Fixed Flask builds staying on the loading screen when Perps was left out of the build (#47173)

### Security

- Patched fast-uri, body-parser, undici, serialize-javascript, and zod to resolve security advisories (#47358, #47363)

## [13.53.0]

### Added

- Added Chainlist network suggestions when adding a network (#46859)
- Added Chainlist RPC URL suggestions when adding or editing a network (#46869)
- Added support for a feature-flagged ticker widget on X (#45741)

### Changed

- Updated delegation deployment data for Ark (#46777)

### Fixed

- Fixed sending with a QR hardware wallet staying on the loading screen, so the QR code could not be scanned (#47088)
- Fixed Bitcoin transactions that were built with no network fee when the fee estimate was below 1 sat/vB (#47062)
- Fixed Stellar transactions that were marked successful when the network asked to try again later (#47084)
- Fixed newly listed Stellar tokens not appearing until the hourly asset sync (#47084)
- Fixed Stellar token sends that failed to retry after a sequence-number error (#47084)
- Showed the latest Stellar network fee on confirmation when the fee rose after the transaction was built (#47084)
- Replaced Blockaid description text on Stellar security alerts with generic security-alert copy (#47084)
- Showed the basic functionality page instead of Discover search when basic functionality is turned off (#46874)
- Fixed Arc USDC balances and asset details in the Swap asset picker (#46840)
- Fixed payment provider tags appearing at the row edge instead of beside the provider name (#46942)
- Prevented Perps limit orders below $10 from being submitted and failing (#46868)
- Fixed Ledger connections after WebHID permission was revoked (#46662)
- Fixed the MetaMask side panel remaining on the add-wallet screen after connecting a hardware wallet in the expanded tab (#46763)
- Fixed Perps market list rows reordering while live prices updated (#46638)

### Security

- Restricted deep-link handling to exact configured hosts instead of their subdomains (#46748)
- Added warnings for homograph RPC hostnames in add-network confirmations (#46900)
- Fixed signature verification for deep links signed with configured MetaMask domains (#46755)

## [13.52.0]

### Added

- Added feature-flagged support for funding Money Account deposits with Ledger hardware wallets (#46364)
- Added trust signal badges to assets in the Send picker (#46806)
- Added Volume / Market cap and Fully diluted rows to asset market details, and renamed Total volume to Total volume (24h) (#46788)
- Added trust signal badges to Manage Tokens and standardized warning badges across token lists (#46789)
- Added support for opening MetaMask deep links from link.metamask.com (#46530)
- Added trust signal badges to real-world assets (#46772)
- Added warnings in Swap and Bridge when Stellar quotes require a minimum XLM balance that an account cannot cover (#46554)

### Changed

- Temporarily hid hardware wallet accounts from Money Account selectors (#46778)
- Replaced the Buy token selection page’s “Show all tokens” button with scroll-to-load pagination (#46685)
- Updated trust signal badge appearance and text for Swap assets (#46813)
- Updated Add and Edit Network forms with the latest design (#46792)
- Updated Perps loading placeholders with pill-shaped action buttons (#46826)
- Updated Stellar wallet support to version 1.1.0 (#46681)
- Updated Buy to use synced order history, select the provider from the latest completed order, and avoid notifications for imported historical orders (#46046)
- Updated network editor controls with the latest design-system styling (#46591)
- Updated Robinhood Chain explorer links to use Etherscan (#46742)
- Updated the hide-token confirmation to use the standard modal design (#46797)
- Updated Buy payment-method limits and wait-time labels to match the latest designs (#46718)
- Updated Money Account analytics tracking (#46724)
- Updated the OP Mainnet network icon with the current Optimism brand asset (#46520)

### Removed

- Removed the redundant back button from the account rename dialog (#46820)

### Fixed

- Fixed Money account details screens displaying a 0x0 placeholder hash (#47054)
- Fixed Money deposits that confirmed the previous Max amount when Add funds was pressed before the typed amount finished updating (#47028)
- Fixed Arc USDC balance display and token details in the Swap asset picker (#46933)
- Fixed no-fee payment labels and maximum amounts for hardware wallet payment tokens (#46366)
- Fixed Stellar send confirmations that remained on the loading screen (#46885)
- Fixed native gas balance checks for hardware-funded Money Account deposits (#46365)
- Fixed incorrect memo display when sending Stellar contract-based tokens (#46974)
- Improved Ledger connection feedback by showing an error immediately when no permitted device is found (#46340)
- Fixed install attribution and deferred deep links for users arriving from metamask.com (#46801)
- Fixed vertical alignment of arrow icons on the account details page (#46822)
- Fixed Money Account balances remaining stale after a confirmed transaction when retrieved from the Money API (#46785)
- Fixed Perps close and take-profit/stop-loss updates failing when the trade screen used a differently cased market symbol (#46606)
- Fixed button styling in the marketing data consent modal (#46758)
- Fixed selection check icons appearing alongside quote information on Buy payment-method and provider rows (#46717)
- Fixed test network visibility and the “Show test networks” toggle when a connected dapp uses a testnet (#46716)
- Fixed Stellar asset details failing to resolve an asset ID when opened from another account flow (#46700)
- Fixed advanced gas dialogs displaying an incorrect default gas limit when estimation was unavailable (#46464)
- Fixed an issue that could prevent social-login users from restoring their wallet on a new device (#46630)
- Fixed mUSD appearing as “MUSD” in Buy flow headers and labels (#46657)
- Fixed the in-app back arrow leaving MetaMask when pages were opened directly from a URL (#46547)
- Fixed a wallet crash when unified asset state included a non-EVM asset on an EVM account (#46632)

## [13.51.0]

### Added

- Added deep linking to the Money home page (#46589)
- Added an “Add funds to trade” option on the Perps order screen for accounts with no balance (#45986)
- Added XDC Network to the Additional networks list when enabled (#46543)
- Refreshed Tron energy, bandwidth and staking information on the TRX token details page so it shows up-to-date values when the page is opened and after Tron transactions are confirmed (#46795)

### Changed

- Increased spacing between the balance and earnings sections on the Money home page (#46619)
- Redesigned the Money balance widget on the home screen (#46598)
- Improved Perps loading by preloading market data when the wallet unlocks (#46123)
- Updated the Hyperliquid deposit prompt to open in the popup for users who prefer it when no other approvals are pending (#46222)
- Redesigned the vault recovery screen (#42740)
- Updated delegation deployment data for Robinhood Chain (#46194)
- Moved the token name, avatar, and contract address into the Token Details page header (#46433)
- Removed unnecessary forced asset refreshes for Arc assets (#46416)
- Updated Money account event tracking to align with mobile (#46752)
- Updated Money account tooltips and “How it works” content (#46617)
- Improved the private key screen by grouping EVM networks and masking the key until tapped (#46331)
- Updated the buy provider selection screen to read “Choose providers” and display the “Most reliable” tag in blue (#46507)

### Fixed

- Corrected “No fee” labels for tokens without a no-fee route (#46552)
- Fixed activity labels and transaction details for Money account deposits and withdrawals from the primary account (#46514)
- Fixed swap and bridge balance checks to account for all fee tokens when a quote charges fees in multiple assets (#46406)
- Improved the reliability of the buy flow when a provider checkout URL is malformed (#46504)
- Removed the nonfunctional “Sort by” button from the NFTs tab and hid it on empty DeFi tabs (#46559)
- Fixed Stellar asset details for inactive trustline assets opened from the Bridge flow (#46764)
- Fixed Money account transaction fee tooltips showing “Paid by MetaMask” instead of the network fee amount (#46746)
- Explained why Buy flow quotes were unavailable when hovering over the warning icon (#46505)
- Fixed the scam questionnaire not appearing for configured malicious websites (#46568)
- Fixed Sent rows in the Money account activity list showing a swap icon instead of an up-right arrow (#46457)
- Fixed push notifications stopping for all sources when wallet activity was disabled and not registering again when notifications were re-enabled with wallet activity disabled for every account (#46616)
- Fixed checkmark alignment in hardware wallet account selection rows (#46588)
- Fixed misaligned icons on the Backup & Sync settings page (#46599)
- Fixed the Activity tab’s empty-state Swap button not enabling on supported swap and bridge networks (#46587)
- Fixed the Perps tab’s Top movers section so markets wrapped onto multiple rows instead of overflowing behind a horizontal scroll (#46555)
- Fixed missing fiat prices for Tempo tokens (#46129)
- Fixed the failed-transaction toast not appearing when a transaction failed before submission (#46556)
- Fixed a layout issue in Snap confirmation popups (#46533)
- Fixed the unread notifications count appearing beside, rather than on, the menu icon in the wallet header (#46442)
- Fixed the account carousel overlapping the dapp control bar network menu (#46551)
- Fixed deposits and withdrawals from Money accounts when a non-EVM network was selected (#46553)
- Fixed duplicate success toasts after importing a custom token (#46516)
- Fixed duplicate notifications during Money account deposits (#46486)
- Fixed "View on explorer" opening the wrong network's block explorer for an asset (#46508)
- Fixed misleading errors when adding a custom network whose RPC provider was rate limiting requests or used RouteMesh (`lb.routeme.sh`) (#46095)
- Fixed the `Best rate` label appearing on a provider whose displayed quote was not the best rate (#46414)
- Fixed Activity showing inflated token and fiat amounts when transfer decimals were missing (#46420)

### Security

- Added an unlock prompt for users with older passkeys to replace them with a supported provider (#46560)
- Removed the clipboardWrite permission and improved handling of copied sensitive information (#46603)

## [13.50.0]

### Added

- Showed an inline message and settings link on the NFTs tab when basic functionality is turned off (#46557)
- Added Arc USDC reserve for swaps and bridges to prevent full-balance transactions from reverting (#46517)
- Added a Card filter on Money Account Activity and highlighted APY in the Money Home benefits list (#46404)
- Added how it works link to money menu (#46421)
- Added a Memecoins category on Perps markets so users can filter to memecoin perps (#46415)
- Added a How it works page for Money Account with FAQs and disclosures (#46374)
- Added "Paid by MetaMask" labeling when MetaMask sponsors network fees on Money account deposits and withdrawals (#46344)
- Added an explanation when a token is unavailable in a user's region (#46347)
- Added transaction details for MetaMask Card purchases, cashback, and refunds in Money activity (#46348)
- Added a Products section to the Perps tab and replaced the market list category dropdown with a filter rail (#45956)
- Added Backup & Sync support for buy and sell order history (#46044)
- Added quote validation details on MetaMask Pay confirmations, shown by double-clicking the no-quote error (#46262)
- Added explanatory tooltips across Money Account experiences (#46381)
- Added a View all page for Earn on your crypto, including a full token list and conversion actions (#46354)
- Added links to MetaMask web pages from the Meet mUSD and Explore your benefits sections on Money Home (#46232)
- Added deposit actions to eligible tokens in the Earn on your crypto section (#46258)
- Saved Perps order form, order book, and chart preferences (#46059)
- Added a More menu to Money Home (#46156)

### Changed

- Combined the social login Basic Functionality update notice into a single paragraph (#46641)
- Updated wallet activity notifications to use server-provided, localized titles and descriptions (#46388)
- Kept users on their current section when switching accounts and reset scroll position after navigation (#46412)
- Opened the Send screen directly from Money Home instead of showing a destination menu (#46377)
- Added analytics instrumentation for Money Account interactions (#46316)
- Updated buttons with rounded styling in preparation for brand migration (#46163)
- Added rollout support to control Money Account balance visibility on Home (#46265)
- Added rollout support for advanced charts on the Token Details page (#46270)
- Updated the main layout with a fixed header (#46353)
- Bumped Stellar Snap from 0.1.0 to 1.0.0 (#46336)
- Changed "low value tokens" to "low balance tokens" in the asset list (#46349)
- Updated Money activity details to show the icon of the asset used in the transaction (#46343)

### Fixed

- Fixed a bug where some social-login users did not see the Basic Functionality migration notice after importing their recovery phrase (#46585)
- Disabled the Manage default settings button after opening the wallet to keep onboarding settings in sync (#46359)
- Hid the Earn on your crypto section when no eligible deposit tokens are available (#46355)
- Fixed Perps accounts with empty responses from showing a fabricated $0.00 balance (#46332)
- Stopped placing Linea ETH in a fixed second position in the Tokens list for new users with zero balances (#46327)
- Hid the Money Home activity section when there is no activity to display (#46323)
- Fixed duplicate Money Account toasts and corrected their text (#45996)
- Fixed icon background colors in the Money information section (#46278)
- Fixed the confirmation amount field to show two decimal places after selecting Max (#46226)
- Fixed duplicate "Transaction submitted" toasts for gasless sends (#46434)
- Fixed the blank page shown when returning to MetaMask from a provider order page (#46394)
- Fixed gas-limit validation and blocking alerts to support valid limits as low as 12,000 (#46385)
- Fixed block explorer button missing for some providers on the Buy order details page (#46398)
- Fixed stablecoin amounts in MetaMask Pay being valued slightly off from $1, which could cause Max to request more than the available balance (#46370)
- Fixed Basic Functionality migration notices disappearing after a feature-flag rollback, and repaired social-login wallets that were locked with Basic Functionality off (#46264)
- Fixed EVM RPC requests failing under LavaMoat (#46339)
- Fixed Money account deposits defaulting to a $0 pay token and showing a loading skeleton instead of $0 (#46342)
- Fixed the buy flow resetting a user's entered amount when they picked a payment method (#46351)
- Updated useNftImageUrl hook to handle non-strings (#46274)
- Fixed a bug where the Continue button in the Buy flow was disabled without an explanation when quotes were unavailable (#46345)
- Fixed recipient validation (including ENS names) never resolving in the send flow, and blocked submit until validation completes (#46295)
- Fixed a bug where changing the account or token on a Money Account deposit could briefly show an incorrect "Insufficient funds" error (#46310)
- Fixed the Money Account withdrawal confirmation showing a "From" label for the account that actually receives the funds; It now reads "To" (#46320)
- Fixed a bug that could incorrectly show a "Not enough MON to cover fees" error when depositing to or withdrawing from a Money Account (#46312)
- Fixed the spacing around the network avatars and the "Show default address" section in the account address menu (#46329)
- Fixed Money Account deposits so a typed amount deposits exactly that amount (#46231)
- Fixed a bug where a failed Perps account fetch could show a funded account as $0.00 and hide the Withdraw button (#45994)
- Fixed transaction fees and totals shown in Money activity details (#46313)
- Fixed the Money Benefits menu icon so it shows an outlink instead of a share icon (#46311)
- Fixed the Money balance info popover colors (#46251)
- Fixed icon buttons shrinking when placed in flex layouts (#46246)
- Fixed inconsistent icon sizing and spacing in the Add funds menu (#46250)
- Fixed a bug that briefly showed an incorrect amount to receive before the correct quote when withdrawing from Money (#46255)
- Fixed a bug that was causing the deposit amount to flicker between $0, a loading skeleton and the prefilled amount (#46220)
- Fixed missing explorer links for Arc and Robinhood Chain on the Receive QR screen (#46160)
- Fixed the focus style being cut off on the new password fields in Settings > Security and password > Password (#46090)

## [13.49.0]

### Added

- Added MetaMask Card purchases, mUSD back, and refunds to Money Account activity (#46133)
- Added error toasts for failed Money deposits and withdrawals, and a retry banner when the Money balance cannot be loaded (#46185)
- Added Long and Short Perps actions on the token detail page for assets with a matching Perps market (#45921)
- Added custom toast message for deposits initiated from Hyperliquid deposit prompt (#46096)
- Added live Money Account activity on Home and the full Activity list, including deposits and sends (#46105)
- Added a searchable Perps destination account picker on Money Account deposits (#45905)
- Added a Manage accounts mode to the account list for hiding, revealing, and removing accounts (#46041)

### Changed

- Updated Money Account upgrade support for eligible accounts (#45804)
- Started the Money Account upgrade process when users interact with Money surfaces (#45806)
- Consolidated Basic Functionality preferences for existing users and showed a one-time notice about the settings change (#45959)
- Moved tokens without a price into the low-value section of the Tokens list (#45988)
- Returned users to the homepage after importing an account, selected the imported account, and showed an "Account imported" toast (#46030)
- Opened the Perps experience after a successful Hyperliquid deposit prompt flow (#46011)
- Redesigned the Perps tab header with chart time ranges above the chart and a compact price after scrolling (#46191)
- Updated Hyperliquid deposit prompt UI with a description and dismiss button (#46227)
- Updated the default UI font from Geist to Inter (#46158)
- Updated local and design system icons to the Phosphor icon set (#46127, #46161)
- Updated the “Delete activity and nonce data” settings action to display in red and confirm successful deletion (#46087)

### Fixed

- Fixed small UI issues around the Manage accounts screen (#46324)
- Fixed a bug that prevented relayer fees from being shown in the selected bridge quote (#46243)
- Fixed ramps quote errors showing raw HTTP request URLs and status codes instead of a readable message (#46023)
- Fixed money account deposits so tokens held by a switched funding account load across all networks and the pre-filled amount reliably gets a quote (#46047)
- Fixed usage of USDC as source and destination token in Swap page (#46152)
- Fixed money account deposits failing when using Max (#46099)
- Fixed wallet activity notifications being scoped to shared profile storage instead of the wallet's own accounts, and simplified the Wallet activity settings screen to per-account switches (#45928)
- Fixed a bug that could fail Money Account deposits after the funding transaction already succeeded (#46140)
- Fixed blank space below the token list when choosing a token to fund a Hyperliquid deposit (#46134)
- Fixed ERC-1155 token transfers interpreting the entered amount as hexadecimal, so entering 10 transferred 16 tokens (#46119)
- Fixed the Secret Recovery Phrase row arrow and back navigation on account details (#46088)
- Fixed wallet restore and reset so previous account state is cleared before the wallet is rebuilt (#45332)
- Fixed various design issues related to the money account (#46102)
- Fixed a bug where hiding a token from the token details page had no effect until the action was repeated (#46064)
- Fixed token price loading on the asset page for tokens the user does not own (#46036)
- Fixed the back arrow navigating outside of MetaMask after opening the wallet via a deep link (#46037)
- Fixed the Money Account APY on the home screen to show the live vault rate instead of a placeholder (#46092)
- Fixed a network error that occurred when switching to a test network such as Sepolia (#46063)
- Fixed money account Add funds prefills that failed to fetch quotes or blocked Max deposits on tokens such as aUSDC (#45972)
- Fixed overlapping token rows in the Pay with asset picker when token names were long (#45998)
- Fixed onboarding default privacy settings typography, spacing, icon sizing, and button styling (#45942)
- Fixed the OneKey logo appearing smaller than other hardware wallet logos on the Connect a hardware wallet screen (#46068)
- Fixed a bug where the Add Token confirmation screen showed an incorrect balance when the dapp's network differed from the wallet's selected network (#46032)
- Fixed token search showing a hide toggle for tokens you do not own (#46015)

### Security

- Improved advanced-permission handling by requiring eligible accounts to complete EIP-7702 upgrades before permissions are granted (#46082)
- Fixed address-poisoning detection so token and protocol contract addresses from confirmed approvals and other non-send transactions are not treated as known recipients (#45982)

## [13.48.0]

### Added

- Added Money Account withdrawals (#45999)
- Added Money Account deposits from the Money home page and wallet home balance row, with balance refresh after confirmation (#45930)
- Added a one-time notice on the home page when an account holds USDC on Arc (#45990)
- Added a deeplink that opens Explore Search with a pre-filled query (#45991)
- Added a transaction details page for Money Account activity (#46004)
- Added a Complete buy screen after starting a purchase so users can finish checkout in the provider tab with their order details in view (#45981)
- Added an expandable price chart and live price calculations to the Perps order page (#45985)
- Added a prompt to fund Hyperliquid with MetaMask Pay when enabling trading on Hyperliquid (#45925)
- Added security and trust indicators to the token list (#45955)
- Added the option to fund Perps deposits with the Money Account (#45831)
- Added a Top movers section to the Perps tab, with a Gainers/Losers toggle and a header link to the market list sorted by 24-hour price change (#45940)
- Added a Watchlist filter to the Perps market list, and made the Perps tab Watchlist header open it (#45911)
- Added a deeplink to the Privacy & Security settings for MetaMetrics and marketing data collection settings, including after wallet unlock (#45504)
- Added the Money Account balance to the wallet home page (#45828)
- Added Money Account APY and projected balance to Add funds, and available balance to Send. Withdraw percentage and Max now use the vault withdrawable balance. (#45543)

### Changed

- Redesigned the Perps tab header on wallet home to match the mobile layout, including a large total balance, available balance, persistent Withdraw and Add funds buttons, and unrealized P&L under Your positions (#45860)
- Updated Money Account service support (#45803)
- Updated wallet asset and account management dependencies (#46007)
- Changed Added protection to start disabled for benign transactions while remaining enabled for warning and malicious transactions (#45962)
- Migrated users with all toggles on or off to a consolidated toggle state (#45958)
- Changed buy provider selection from a full page to a modal on the payment method screen (#45937)
- Updated ramps payment method limits to show an “Up to” maximum instead of a min-max range (#45976)
- Updated input-based confirmations to keep the entered source amount and show the amount received (#45753)
- Updated the default Robinhood Bridge destination token to USDG (#45888)
- Updated the support link for private keys (#45893)
- Updated security alert copy for flagged addresses and approval spenders, and token security risk descriptions (#45513)
- Updated swaps quote response handling (#44967)

### Fixed

- Fixed stale USDC balance on Arc after a confirmed swap or bridge (#46259)
- Fixed Swap opened from a token detail page to select a token with an available balance (#45606)
- Fixed swap quote costs to match the displayed sorting order (#45984)
- Fixed hardware wallet swap and send signing so a disconnected, locked, or timed-out device shows a reconnect prompt instead of a generic transaction failure (#45825)
- Fixed Ramps provider selection and improved amount input alignment in the buy flow (#46009)
- Fixed MM Pay confirmations showing irrelevant alerts and an incorrect Pay with balance (#45971)
- Fixed token permit confirmations that could display misleading permission and amount details (#45941)
- Fixed buying crypto from token pages for tokens whose catalog asset IDs differ in address casing, such as mUSD (#45980)
- Fixed a bug that could cause high CPU usage when rendering badge overlays on avatars and icons (#45949)
- Fixed the Money tab to display a filled icon when selected (#45952)
- Fixed a false address poisoning warning on token approvals and other non-send confirmations (#45724)
- Fixed inconsistent network badge sizing and borders in the Swaps asset picker (#45922)
- Fixed an uninformative "Something went wrong" error when signing version 3 typed data with a Ledger device by explaining that Ledger supports only version 4 typed data signatures (#45824)
- Fixed a bug that prevented placing a Perps limit order when the limit price would fill immediately at market (#45874)
- Fixed SUN to USDT swaps routed through Rango and SunSwap displaying a zero SUN amount in transaction activity (#45294)
- Fixed Money Account withdrawals not submitting on Monad (#45563)
- Fixed Money Account deposits failing to submit or showing insufficient funds for amounts other than Max (#45555)
- Fixed Refresh list for token lists, including non-EVM accounts (#45810)
- Fixed a bug where a crypto purchase could stay stuck on Pending in Activity after the funds had already arrived (#45866)
- Fixed hardware wallet confirmations showing incorrect recipients, spenders, and swap details (#45769)

### Security

- Added connection trust signals to the connect screen for dapps that connect through MetaMask Connect (#45817)
- Added address security screening for the targets of batched transactions (#45210)

## [13.47.1]

### Fixed

- Fixed non-deterministic production builds so the Firefox add-on review rebuild matches the published build (#46069)

## [13.47.0]

### Added

- Added address trust-signal scanning for dapp requests made through the Multichain API (#45640)
- Added Stellar account support behind a feature flag (#45692)
- Added a warning banner for missing Stellar trustlines during cross-chain swaps (#45693)
- Added support for Money Accounts (#45744)
- Added an Activity list on Money Home for deposits, conversions, receives, and sends (#45761)
- Added an accounts search bar to dapp connection and connected-account management pages (#45776)
- Added dollar and percentage amount entry when partially closing a Perps position (#45700)
- Added a warning banner for off-hours trading of RWA stock tokens, including the next regular market open time (#45231)
- Added a full Activity page for Money Account with All, Deposits, and Sends filters (#45829)

### Changed

- Updated design system libraries, including checkbox colors (#45733)
- Stopped enforced simulations from running for wallet-initiated transactions (#45698)
- Centered legacy approval screens on wider viewports (#45779)
- Updated subscription checkout and crypto approval support (#45715)
- Updated the Permissions page to show an empty state after disconnecting all sites and a confirmation after disconnecting a site (#45697)
- Automatically configured Monad for eligible Money Account users without changing their selected network (#45695)
- Updated Money Account deposit and withdrawal support (#45748)
- Added performance tracing for Swap and Bridge quote requests (#45667)
- Updated DeFi protocol list token avatars to use the design system component (#45768)
- Improved storage resilience by moving Storage Service data to IndexedDB on Chromium, with a fallback where unavailable (#44010)
- Updated hardware wallet Swap and Bridge signing data handling (#45760)
- Removed the colon from send activity subtitles (#45725)
- Updated account data parsing (#45666)

### Fixed

- Stopped showing added protection on networks that do not support address screening (#45732)
- Stopped showing an account balance of zero before the balance has been fetched (#45675)
- Restored DeFi referral images for Hyperliquid and AsterDEX (#45755)
- Fixed passkey setup guidance when a device does not support the required passkey capability (#45757, #45802)
- Fixed an issue that could make vault recovery repeat after MetaMask restarted (#45762)
- Fixed provider quote errors and amount-limit handling in the Buy flow (#45786)
- Fixed the Buy flow for supported tokens opened from the Token Details page (#45778)
- Fixed small USDC-to-SOL swaps being incorrectly displayed as sends in Solana activity (#44928)
- Fixed an issue that allowed transactions to be submitted when the native balance could not cover the maximum network fee (#45701)
- Fixed an issue where the low-confidence "Unconfirmed impersonator" security signal was shown as a warning on the Token Details page (#45661)
- Restored the DeFi and NFTs tabs with tailored empty states for non-EVM networks (#45717)
- Fixed a bug that required hardware wallet users to click Cancel twice to dismiss a signature request after it was already rejected or completed on the device (#45740)
- Fixed a crash and unresponsive back arrow when reopening the extension on a Perps screen (#45734, #45756)
- Fixed "Earn on your crypto" not appearing on funded Money Accounts (#45699)

## [13.46.1]

### Fixed

- Fixed spam tokens persisting in the wallet by cleaning up low-occurrence ERC-20 tokens on unlock (#45844)
- Fixed bridge quotes to sort by total cost and display cost, so the lowest-cost quote is ranked first (#45875)

## [13.46.0]

### Added

- Added live monthly and lifetime earnings to funded Money Accounts (#45632)
- Added referral prompt to Variational (#45582)
- Added new field, `authenticator_id` to AppUnlocked and PasskeySetup metrics (#45623)
- Added an “Earn on your crypto” section showing eligible assets and projected earnings (#45603)
- Added a funded Money Home view with earnings and educational content (#45600)
- Added new field, `authenticator_id` to AppUnlocked and PasskeySetup metrics (#45594)
- Added a sticky Buy and Swap action bar to the token detail page (#45593)
- Added persistence for the perps order book panel, so it stays open or closed between visits (#45587)
- Added money balance hook (#45534)
- Added the initial Money Home screen with live balance and APY information (#45466)
- Added the option to withdraw Perps funds to Money account (#45453)
- Hid Money Account from users in geo-blocked regions (#45653)
- Simplify mUSD conversion (#45629)
- Support for adding featured networks when enabling tokens found by address search (#45636)
- Prevented Perps withdrawals from submitting before a payment quote was ready (#45604)

### Changed

- Improved extension storage efficiency when enumerating StorageService keys (#45510)
- Improved storage resilience and stability by using IndexedDB for StorageService data (#45685)
- Updated the withdrawal token picker to say "Receive" and "Search tokens" instead of "Pay with" and "Search for an asset to send" (#45613)
- Updated security alert titles and messages to describe the flagged risk per attack type and to show the simulated value at risk where available (#45509)
- Changed address security screening to use the shared PhishingController chain support instead of a hardcoded network list (#45107)
- Renamed the Agentic CLI notifications category to Agent wallet in Settings (#45540)
- Rename Dapp Connections global menu item to Permissions and update child page UX (#45461)
- Patch @metamask/assets-controller to default-track Arc native USDC (#45500)
- Switch Arc bridge asset id to slip44:5042 (#45270)

### Removed

- Removed Edit Networks screen and preceding summary screen from Permissions menu (#45607)
- Removed old network manager old (#45602)

### Fixed

- Fixed conflicting transaction fee information on mUSD convert, Perps deposit and money account confirmations, where a fee or "Paid by MetaMask" was shown before an amount was entered (#45659)
- Fixed the buy provider list showing providers that could not provide a quote (#45657)
- Fixed a bug that prevented hardware wallet accounts from selecting a token in the MMPay confirmation flow (#45660)
- Fixed a memory leak that would get worse the longer MetaMask ran (#45650)
- Fixed ledger gen 5 712 permit signing (#45637)
- Fixed a bug that prevented hardware wallet accounts from selecting a token in the MMPay confirmation flow (#45648)
- Fixed a bug that caused all quotes to be unavailable when buying non-EVM assets (#45293)
- Fixed a bug where the back button on the token detail page navigated to a stale mUSD conversion confirmation screen instead of the home page (#45649)
- Fixed the Perps available-to-trade percentage showing a truncated decimal on initial load (#45561)
- Fixed a crash when reopening the extension on a Perps page (#45756)
- Fixed a bug where the Perps withdrawal confirmation could allow or block a withdrawal based on an out-of-date balance (#45191)
- Fixed backend-driven extension push notifications failing to register an FCM token on LavaMoat production builds (#45610)
- Fixed an issue where networks wouldn't properly display fallback URLs (#45601)
- Fixed the hamburger menu back icon color to match other menu icons (#45429)
- Stopped enforced simulations from running for wallet-initiated transactions (#45801)
- Fixed confusing passkey biometrics setup errors by adding informative messages when PRF is not supported (#45802)
- Fixed deep links to exclude unsigned parameters from the QR code destinations generated for `batch-sell`, `predict`, and `trending` (#45103)
- Fixed redundant token selection logic when re-selecting the already active payment token in the Pay With modal (#45402)
- Swap dest asset selection sets src asset (dev) (#45388)

## [13.45.1]

### Fixed

- Fixed transactions from dapps that send a numeric `chainId` being rejected with an "Invalid params" error instead of opening a confirmation (#45774)

## [13.45.0]

### Added

- Added a maximum deposit limit for MetaMask Pay deposit flows based on remote feature flags (#45139)
- Added 0G network icon and currency symbol (#45153)
- Added trust signal pills to Dapp connection screen and updated trust signal modal (#45490)
- Added a details view for Perps orders, trades, and funding payments, and fixed activity list items that opened the wrong screen or did nothing when clicked (#44738)
- Added an order book layout setting to pin the order book to the left or right of the order entry screen (#45430)
- Added currency formatting to search results (#45353)
- Added the network and token logos for Gravity Mainnet (L1) (#45436)
- Added a fiat/token denomination toggle for source amounts in the swap and bridge flow (#45147)
- Added support for Somnia (#45089)
- Added value-based network ordering for eligible Unified Swaps users (#45308)
- Added status toasts for ramp buy and sell orders (#45186)
- Migrated to QuoteResponse V2 (phase 1) (#44202)
- Added ramp buy and sell orders to Activity with order details (#45185)
- Added a Money Account balance service (#45371)
- Added the total result count to search (#45298)

### Changed

- Updated `@metamask/eth-json-rpc-middleware` to `^24.0.0` which adds strict validation for `eth_sendTransaction`/`eth_signTransaction` params to prevent malformed requests from bypassing PPOM security scans (#45273)
- Improved Secret Recovery Phrase backup screen styling and automatically showed confirmation after selecting the quiz words (#45480)
- Updated the logos for Ape Chain (#45441)
- Bumped `@metamask/assets-controller` from `^13.1.1` to `^13.1.2` (#45382)
- Updated edit accounts page UI for dapp connection management and disconnection modal UI (#45363)
- Updated the mUSD convert CTA to say "Get mUSD" and removed the convert section from the mUSD asset page (#45292)
- Updated the dapp connection screen to the latest design (#45407)
- Updated Money Account utilities and configuration (#45295)
- Reduced logging storage use (#45486)

### Removed

- Removed the permitted network toast shown on dapp connection network switch (#45442)
- Removed the Permissions tab from Dapp Connection screen (#45197)

### Fixed

- Fixed QR code not being fully scannable in popup mode (#45384)
- Fixed the swap price impact display and updated related controllers (#45476)
- Fixed the missing swap no-price banner when price impact is unavailable (#45426)
- Fixed Ledger reconnect repair showing “Device not detected” when blind signing was disabled instead of prompting to enable blind signing (#45433)
- Fixed Tabs so keyboard users can switch tabs with arrow keys, Home, and End (#45383)
- Fixed the swap source amount becoming undefined or uncontrolled after switching tokens (#45469)
- Fixed institutional wallet onboarding issues by upgrading to snap version 2.0.0 (#45299)
- Fixed the connection screen to pre-select all enabled networks for MetaMask Connect (EIP-1193 compatible) connection requests, matching the behavior of injected provider connections (#45261)
- Fixed an issue that prevented importing longer Secret Recovery Phrases when their first 12 words formed a valid phrase (#45391)
- Fixed gas estimation failing on networks whose RPC nodes reject hex values with leading zeros (such as `0x00`) (#45289)
- Fixed POL detection on token pages (#45311)
- Fixed layout jump when pasting a Secret Recovery Phrase during import (#45290)
- Fixed a bug where the Buy token selection loading spinner could prevent users from navigating back if the token list never loaded (#45318)
- Fixed component mount state handling to prevent ref issues in StrictMode (#45285)

## [13.44.0]

### Added

- Added Discover Search for crypto assets, perpetual markets, and stocks behind a feature flag (#45037)
- Added loading skeletons and no-results suggestions to Discover Search (#45156)
- Added security indicators and improved navigation in Discover Search (#45223)
- Added a live order book to the Perps order entry page, including a resizable layout, configurable grouping and denomination, and limit-order price prefills behind a feature flag (#44254)
- Added transaction-details links to transaction status toasts (#45173)
- Added support for opening the side panel for dapp transaction confirmations when it is the preferred view (#38964)
- Allowed swapping the maximum native-token amount on supported networks (#44885)

### Changed

- Updated Discover Search result controls to show the number of additional results and improved its layout and formatting (#45194)
- Updated the network picker header alignment (#45137)
- Updated the private-key list layout and copy confirmation state (#45150)
- Updated the Wallet Activity panel to scroll without moving the settings sidebar (#45138)
- Updated the phishing protection dependency (#44841)
- Updated the assets controller dependency (#44903)

### Removed

- Removed the "Simulation has changed" alert from transaction confirmations (#45203)

### Fixed

- Fixed Ledger account imports and signing flows that could remain stuck (#45158)
- Fixed the maximum native-token send amount from changing when a transaction simulation fails (#45080)
- Fixed missing token icons when token data does not provide one (#45023)
- Fixed confirmation details and trust signals from changing or reloading when added protection is toggled (#45198)
- Fixed Perps order cancellations for orders that are already filled or canceled, and checked live balances before Perps withdrawals (#45067)
- Fixed duplicate transaction-confirmed toasts for hardware-wallet transactions (#45174)
- Fixed added protection for transactions that spend nearly the full token or native-token balance (#45110)
- Fixed missing fiat values for non-EVM activity transactions (#45118)

### Security

- Expanded address security screening to 15 additional networks, including Robinhood Chain and Arc (#45092)
- Fixed address-poisoning detection to flag lookalikes of token-transfer recipients and avoid flagging token-contract lookalikes (#45112)

## [13.43.0]

### Added

- Added Security and Trust signals on the token details page, including verified badges, warning banners, a detail view, and confirmation prompts before buying or swapping risky tokens (#44761)
- Added contact names to Activity rows when available (#45013)
- Added spacing below the marketing consent text on the notification settings page (#45021)
- Added native buy checkout that opens the provider in a new tab, returns home, and tracks the order in the background until the provider redirects (#44689)
- Added Robinhood Chain to the networks supporting smart transactions (#44926)
- Added memoization to network/asset modal components (Batch D) (#44296)
- Added the new hardware wallet signing page and send bundle for hardware wallets (#43947)
- Enabled Pure Black OLED dark mode for users with dark theme active (#44806)

### Changed

- Improved Perps error messaging when a market uses unsupported collateral (#45024)
- Updated the Stellar asset component across asset details, rows, and buttons (#44979)
- Updated the DeFi tab to use the new controller when enabled (#44392)
- Updated Buy navigation so wallets that previously connected to Portfolio continue opening Portfolio while never-connected wallets use in-app Buy when ramps are enabled (#44804)
- Updated Secret Recovery Phrase import input styling for Pure Black theme (#45004)
- Updated the Send button icon to use the MetaMask Design System arrow-2-up-right icon (#44929)
- Updated Google sign-in button icon to the new Google gradient `G` logo; fixed invisible Google icon on the Secret Recovery Phrase security settings page (#44755)
- Removed Stellar and Arc from the default bridge network list when remote configuration is unavailable (#44749)
- Updated scroll behavior (#44696)
- Updated Swap and Bridge to use and display partial QuoteMetadata (#44630)
- Updated unified asset balance calculations and added remotely gated tracing (#44978)
- Updated the Import NFT flow and network selector (#44899)
- Updated notification analytics to the new Segment schema (#43132)
- Moved the Swaps token picker network filter below the search bar (#44911)
- Updated HeaderSearch and asset picker modal search bars to use TextFieldSearch (#44910)
- Updated the Swap/Bridge asset picker to use the TextFieldSearch component (#44905)
- Updated Perps, token management, assets, and accounts search bars to match the latest designs (#44430)
- Showed the password mismatch error only after the confirmation password is long enough (#44790)

### Deprecated

- Deprecated support for infura ipfs (#44982)

### Removed

- Removed the token approval message and tooltip from swap and bridge quotes (#44794)

### Fixed

- Fixed a bug where connecting a hardware wallet account could leave the loading spinner stuck forever if the device stopped responding (#45048)
- Fixed a bug where smart transactions could be incorrectly enabled or disabled during batch sell based on the globally selected network instead of the chain being sold on (#45032)
- Fixed the contact copy button so it is vertically centered instead of bottom aligned in the Contacts list (#45020)
- Fixed issue with DeFi balances in the new controller not aggregating loans correctly (#45003)
- Fixed Secret Recovery Phrase backup page backgrounds in pure black mode (#44983)
- Fixed a bug where a completed Perps deposit could be missing from the Perps Activity Deposits filter, and Perps withdrawals now appear immediately with an accurate status (#44736)
- Fixed a bug that could send users to the swap page instead of home after closing and reopening the extension while reviewing a batch sell (#44991)
- Fixed markets list skeleton loader background color in pure black mode (#44984)
- Fixed Snap install screen background color for Pure Black theme (#45002)
- Fixed cancel buttons in contact and network forms showing an incorrect border in pure black mode (#44981)
- Fixed a bug that could leave the Perps deposit and withdraw screens stuck on a loading placeholder (#44950)
- Fixed QR permission error handling when users reject camera permission (#44701)
- Fixed a bug that unexpectedly redirected users from the Batch Sell screens to the Swap screen (#44951)
- Fixed multiple issues on enabled networks Rootstock, Stable, and Gnosis (#44161)
- Fixed a crash when opening a non-EVM asset deeplink while an EVM-only account is selected (#44904)
- Fixed very high network fees that could appear when Added protection was enabled and made protection unavailable when its estimate fails (#44308)
- Fixed the local bridge activity label when switching to non-EVM accounts (#44858)
- Fixed missing native token icons and activity entries for Monad and MegaETH (#45006)
- Fixed stale destination exchange rates in Swap and Bridge (#44968)
- Fixed QR signing in the side panel on Brave Browser (#44934)
- Fixed deep links so protected routes no longer bypassed the security interstitial based only on their path (#44830)
- Fixed gas sponsorship incorrectly appearing for hardware wallet accounts when a Non-EVM network is selected (#44706)
- Fixed sponsored network fee transfer to show the `Paid by MetaMask` label in activity page (#44780)
- Fixed the aggregated account balance excluding tokens whose balance is very large relative to their decimals (e.g. 54B TangYuan with 9 decimals) (#44796)
- Fixed the mUSD conversion activity details (#44586)

## [13.42.0]

### Added

- Added skeleton for balance overview (#44703)
- Added new dmk feature flag (#43488)
- Added verified badges to selected Swaps tokens (#44623)
- Added skeleton for token loading (#44705)
- Added a high-rate alert warning when reviewing a batch sell with only one asset still selected to sell (#44646)
- Added Robinhood chain metadata to EIP-7715 Advanced Permissions (#44499)
- Added tab hover and page transitions to bottom nav bar (#44641)
- Added gating for bottom nav bar experiment (#44403)
- Added limit orders when closing all or part of a perpetual position (#44466)
- Added a provider selection screen in ramps so users can compare quotes and change their buy provider (#44553)
- Added decimal validation (#44602)
- Added conditional Swap page header when bottom nav experiment is on (#44233)
- Added transitions (#44481)

### Changed

- Updated `@metamask/seedless-onboarding-controller` to `v10.1.0` (#44771)
- Navigated users to batch sell through a deeplink (#44671)
- Updated the slider step to one in batch sell (#44648)
- Raised legacy toasts over footers when applicable (#44654)
- Made various fixes and improvements on the batch sell select page (#44603)
- Patched `@metamask/assets-controller` for suggested occurrence floors (#44525)
- Upgraded Sentry SDK from v8 to v10, improving telemetry and enabling full incorporation of backend instrumentation (API, RPC, DB, Cache, CDN domains) into Sentry distributed tracing (#42867)
- Deleted the token cache (#44522)
- Updated the toggle for manage tokens (#44434)
- Restored `google.svg` and relocated it to `app/images/` (#44383)
- Changed the default bridge network list to remove Stellar and Arc to hide them when remote feature flag API down (#44787)
- Updated scroll behaviour (#44770)
- Updated Activity swap rows labels (#44637)
- Updated the dapp connection bar styling to match the latest design spec (#44539)
- Changed sidepanel max-width (#44647)
- Updated Swap/Bridge to use suggested slippage from quote responses (#44537)

### Removed

- Removed page border styles to make page UI consistent across app (#44721)

### Fixed

- Fixed an issue where connecting a Trezor hardware wallet could hang indefinitely by adding a response timeout, and corrected the timeout error message so Trezor no longer shows a Ledger-specific message (#44626)
- Fixed CAIP-19 asset deep links so they show the phishing interstitial when Skip Interstitial is disabled (#44639)
- Fixed non-EVM activity labels (#44751)
- Fixed the review modal rendering assets without quotes (#44650)
- Restored enabled networks via the controller (#44371)
- Fixed transactions being underpriced by a stale saved advanced gas fee, by clearing the orphaned `advancedGasFee` preference (migration 216) (#44205)
- Fixed a bug that caused notification Home links to open in a new tab (#43419)
- Fixed bridge smart transactions that could remain stuck as pending after being cancelled by the relay (#44372)
- Fixed custom tokens on niche EVM networks losing their name, symbol, and icon by restoring the wiped metadata on startup (#44303)
- Fixed the mUSD conversion activity details (#44613)
- Fixed cross-chain bridge transaction details showing "Confirmed" before the destination transaction had completed; the status now remains "Pending" until the bridge finishes end-to-end (#44536)
- Fixed a bug where attempting to connect a hardware wallet without going through could lock the user out of accounts operations on Firefox (#44483)
- Fixed activity titles for swaps that are missing destination token data (#44501)

## [13.41.0]

### Added

- Added transitions to manage tokens page (#44484)
- Added the ability to save gas fee preferences per account and network (#43317)
- Added support for `Blob` global in Snaps (#44396)
- Added the ability to sync selected wallets and accounts from the extension to MetaMask Mobile via QR code pairing in Settings (#44047)
- Added Robinhood Chain as a supported network in the Swap & Bridge flow (#44347)
- Added Robinhood default Infura RPC and Quicknode failover (#44331)
- Added Stellar Asset Activation UI component (#44193)
- Added a QR code prompt when opening a trending/explore deeplink on Extension, so users can continue on MetaMask mobile (#44170)
- Added order summary tooltips for Margin, Liquidation price, and Fees labels (#44290)

### Changed

- Replaced the "Loading..." text on the Activity screen with a skeleton (#44423)
- Prevented cache thrashing in parameterized network lookups (#44475)
- Navigated directly to the Perps deposit screen from the Perps Funded activity details 'Fund again' CTA (#44427)
- Display 1:1 proportion of qr code for smaller screen (#44417)
- Migrated asset routes to CAIP-19 identifiers (#44114)
- QR Sync flow should now show step specific error and global errors on a dedicated error view (#44081)
- Moved account-sync flow from settings sub-page to top level route (#43870)
- Seed unified assets for non-EVM search (#44361)

### Fixed

- Fixed extra mascot showing in unlock page while on strict mode (#44533)
- Fixed a bug where home subtab content was emitting duplicate events (#44528)
- Fixed a bug that required two clicks to select a token when buying crypto (#44497)
- Fixed a crash when typing a comma as the decimal separator in the amount field of MetaMask Pay confirmations, such as Perps withdraw or mUSD conversion (#44521)
- Fixed asset selector cache thrashing for NFTs and token scan results (#44473)
- Fixed a regression that hid the destination-network block explorer link (and destination token) on cross-chain bridge transaction details, leaving only the source-network link (#44488)
- Fixed parameterized selector cache thrashing for chain-checking selectors (#44474)
- Fixed the Perps reverse-position modal displaying a raw provider-prefixed symbol instead of the ticker, and added the market ticker next to the volume on Perps market list rows (#44478)
- Ensure stellar assets show correctly in token details page (#44444)
- Fixed QR account sync session timeout, cancellation, and error recovery when pairing with MetaMask Mobile (#44422)
- Fixed a bug that could cause the Perps deposit screen to get stuck on a loading skeleton when opened for the first time (#44247)
- Fixed perps deposit/withdraw activity details missing info bug (#44425)
- Fixed display details and spacing for added protection in transaction confirmations (#44343)
- Fixed a bug where open order size and value were not hidden when Privacy Mode was enabled (#44432)
- Fixed extra pending row during mUSD conversion flow (#44370)
- Fixed extra pending row during mUSD conversion flow (#44359)
- Fixed an issue where the VIP badge could be missing on a fresh install even when VIP fee discounts were applied (#44282)
- Fixed misaligned warning icon in estimated changes section on malicious approval confirmations (#44207)

## [13.40.0]

### Added

- Added Robinhood Chain as a featured network (#44310)
- Added trustline support in transaction history v3 (#44200)
- Added transition to settings page (#44074)
- Added a security check that warns users before confirming a send flagged as malicious (#43822)
- Added a controller to sync extension wallets to MetaMask mobile via QR code pairing (#43711)
- Added Stellar chain utilities (#44192)

### Changed

- Updated transaction id copied text on activity details (#44313)
- Bumped `@metamask/notification-services-controller` to support the v4 notifications API (#44263)
- Updated min-height for login-option (#44265)
- Changed the native asset icon (RBTC) for Rootstock (#44115)
- Warning banner for add from chainlist (#44309)
- Certain deeplink paths open directly without an interstitial (#43639)
- Disabled CTA swap button for Tron when no network fees retrieved (#44107)
- Consolidated Privacy toggles in BFT for new users (#43935)
- Disabled gas sponsorship for hw wallets (#44144)
- Defer global spinners (#44120)
- Bignumber incident 1752 (#44097)
- Updated transaction id copied text on activity details (#44313)
- Bumped `@metamask/notification-services-controller` to support the v4 notifications API (#44263)
- Updated min-height for login-option (#44265)
- Changed the native asset icon (RBTC) for Rootstock (#44115)

### Removed

- Removed old token import flow (#43712)

### Fixed

- Fixed an issue where users who closed the extension on the wallet-ready screen without tapping Done were shown the celebration screen again on reopen (#44232)
- Fixed a bug where the Perps balance, P&L, and position details remained visible when the wallet balance privacy mode was enabled (#44262)
- Fixed missing prices in Arc Swap asset picker (#44073)
- Rejected tx showing transaction id link (#44188)
- Fixed Buy being disabled on unsupported networks; Buy is now always available and network selection is handled in the buy flow (#44069)
- Fixed long asset names wrapping to two lines in the perps market list; they now truncate with an ellipsis on a single line (#44214)
- Fixed MM Pay initial page to show the "Pay with" row at the bottom from the start instead of a centered pill (#44190)
- Fixed bridge asset picker search not updating after changing the network filter while a search query is active (#44194)

## [13.39.2]

### Fixed

- Fixed a memory leak on Firefox where closed MetaMask windows were retained in memory, growing extension memory use with every popup open (#44352)

## [13.39.1]

### Added

- Added Robinhood Chain as a featured network (#44346)

## [13.39.0]

### Added

- Changed the Perps order entry size field to a single input with a swap toggle between USD and asset denominations. (#44035)
- Add BannerDismissed event to analytics (#44033)
- Added events for chainlist (#44113)
- Redesigned the perps market detail header to show the full market name, leverage, a ticker-collateral subtitle, and a chevron shortcut to the market list (#44067)
- Added discount badges (VIP/Promo/DAO) to the bridge fee message based on the quote discountType (#44042)
- DeFi referral flow now runs after permitting an additional account for the site from the account-picker for GMX and AsterDEX (#44066)
- Removed Hyperliquid referral code prompt when Hyperliquid users already have an existing code (#44040)
- Chainlist search and form updates (#44092)
- Enable Biometrics authentication for the backup SRP settings (#44064)
- Added chainlist networks via chainlist flow (#44029)
- Updated the Notifications Settings UI to better align section presentation with the design system. (#43461)
- Perps asset lists now show the full asset name (e.g. "Bitcoin") instead of the ticker symbol (e.g. "BTC") (#43979)
- Removed GMX referral code prompt when GMX users already have an existing code (#43993)
- Snaps now periodically check for over-the-air updates and report improved update metrics (#43922)
- Added first-time recipient alert on Send flow (#43094)
- Added the ability for users to opt out of gas sponsorship on supported networks (#43257)
- Added an "Sync with mobile" Settings tab (behind a feature flag) that allows users to sync wallets to a second device via QR code and verification code (#42067)
- Added entry, current, and liquidation price context to the top of the Perps Auto Close (TP/SL) screen for active positions. (#43884)
- Updated permission details to identify MetaMask facilitator redeemers more clearly (#43353)
- Event-based transaction toasts (#43744)
- Added `metamask_canonical_profile_id` to support links when users consent to share data (#43798)
- Added Trophy icon to the component library (#43574)
- Added proof of ownership to profile metrics (#43715)
- Added Batch Sell feature allowing users to sell multiple tokens in a single transaction from the wallet overview (#43311)
- Added KONET network and native token logos in the custom network UI (#43810)
- Added max leverage pill display in perps market list cards (#43775)
- Default-check `Marketing` Opt-in checkbox for social login users in US region. (#43584)
- Changed delete code for networks (#43499)
- Allowed users with an enrolled passkey to reveal their Secret Recovery Phrase and export private keys using passkey verification instead of their MetaMask password (#43169)
- Added a redesigned DeFi referral consent UI for Hyperliquid behind an A/B test (#43683)

### Fixed

- Fixed the VIP tier badge not appearing on swap/perps/bridge fees on a fresh install until the wallet was reset. (#43906)
- HW model being shown for non hardware accounts when ledger account is selected. (#44028)
- Ux fixes (#43991)
- Fixed the left alignment of the "Pay with" row so its label lines up with the other rows in the payment section (#43792)
- Drops the zero-diagnostic-value `sentry-tracing-init` mark span from Sentry performance transactions. (#43960)
- Add error boundary and async error handling to onboarding flow (#43791)
- Fixed Cancel button being disabled by a "Not enough gas" check while Speed Up stayed enabled on pending transactions. (#43602)
- Fixed a bug where the Manage Tokens network filter could show a single network name while listing tokens from all enabled networks (#43852)
- Fixed the Confirm Add Token full-page view staying open with an empty list after approving the request in another MetaMask window (#43835)
- Title update (#43826)
- Fixed Perps deposit activity items showing a question-mark icon and capitalized the generic "Transaction" title in transaction details (#43687)
- Force-hide MAX button for Arc USDC swap/bridge (#43751)
- Fixed an issue where MetaMask would not fail over to another RPC URL when Infura is down (#43682)
- Empty activity on asset pages after switching network filters when a non-EVM chain was previously selected (#43705)

## [13.38.2]

### Fixed

- Fixed a failed swap when smart account upgrade is required (#44291)

## [13.38.1]

### Changed

- Fixed a crash (BigNumber Error: number type has more than 15 significant digits) affecting send, batch sell, and approval screens when displaying values with high-precision decimals (#44216)
- Bumped assets controller to v10.0.0 (#44055)

## [13.38.0]

### Added

- Bumped `@metamask/seedless-onboarding-controller` to `v10.0.3`. (#43908)
- Event-based transaction toasts (#43744)
- Adds `metamask_canonical_profile_id` to support links when users consent to share data (#43798)
- Added Trophy icon to the component library (#43574)
- Add proof of ownership to profile metrics (#43715)
- Added Batch Sell feature allowing users to sell multiple tokens in a single transaction from the wallet overview (#43311)
- Added KONET network and native token logos in the custom network UI (#43810)
- Added max leverage pill display in perps market list cards (#43775)
- Default-check `Marketing` Opt-in checkbox for social login users in US region. (#43584)
- Changed delete code for networks (#43499)
- Allowed users with an enrolled passkey to reveal their Secret Recovery Phrase and export private keys using passkey
  verification instead of their MetaMask password. (#43169)
- Added a redesigned DeFi referral consent UI for Hyperliquid behind an A/B test (#43683)
- Display a VIP tag when using a VIP referral code. (#43527)
- chore: Add deprecation message to `getApi` (#43813)
- chore: Migrate `setLocked` and `syncPasswordAndUnlockWallet` to `LegacyBackgroundApiService` (#43624)
- perf(6598): audit core platform selectors (#43607)
- chore: Set `core-platform` as codeowners of `LegacyBackgroundApiService` (#43625)
- perf(6557): Memoize swaps default token selector and remove redundant deep/shallow equality in `useTokensToSearch` (#43609)
- Enabled ERC-7715 requests over the Multichain API and MetaMask Connect (#43513)

## [13.37.0]

### Added

- Display a VIP tag when using a VIP referral code. (#43527)
- Adds `metamask-aep[bot]` to the CLA Signature Bot allowlist in `.github/workflows/cla.yml`. (#43237)
- Enabled ERC-7715 requests over the Multichain API and MetaMask Connect (#43513)
- Remove CTA button under notification (#43685)
- Swaps modal to page (#43691)
- Fixed display approved transactions for Non-EVM networks (#43566)
- Add bitcoin connectivity (#40633)
- Includes `utm_*` parameters from the marketing campaign in the onboarding `Wallet Setup Completed` metrics (#42638)
- Add QR error handling for invalid transaction signature (#43402)
- Added configurable max slippage controls for perps market orders (#43357)

### Fixed

- Fixed Cancel button being disabled by a "Not enough gas" check while Speed Up stayed enabled on pending transactions. (#43602)
- Fixed a bug where the Manage Tokens network filter could show a single network name while listing tokens from all enabled
  networks. (#43852)
- Fixed the Confirm Add Token full-page view staying open with an empty list after approving the request in another MetaMask
  window. Title update. (#43826)
- Fixed Perps deposit activity items showing a question-mark icon and capitalized the generic "Transaction" title in
  transaction details. (#43687)
- Force-hide MAX button for Arc USDC swap/bridge (#43751)
- Fixed an issue where MetaMask would not fail over to another RPC URL when Infura is down (#43682)
- Empty activity on asset pages after switching network filters when a non-EVM chain was previously selected (#43705)
- Null (#43555)
- Correct state migration to be identical to real TokenBalancesController (#43626)
- Fixed Perps order screen back navigation after visiting Add Funds (single back tap now returns to the market detail screen, and
  trades no longer leave the user on the order screen). (#43367)
- Fixed product announcement notification links opening MetaMask deeplinks externally before routing. (#42805)
- Fixed perps close-all-positions toasts not appearing on the home screen perps tab (#43613)
- Consume batch sell assets data from token controller (#43460)
- Fixed infinite loader on bridge awaiting signatures page when using QR hardware wallets (#40838)
- Fixed inconsistent spacing above the orders section on the perps market detail page. (#43350)

## [13.36.0]

### Added

- Added Blockaid spender scanning for legacy ERC-20 `increaseApproval` transactions (e.g. LINK, stLINK, BAT). (#43141)
- Perps market search now matches full market names — e.g. searching "bitcoin" finds BTC (and BCH), "tesla" finds TSLA, "spacex" finds SPCX. (#43456)
- Added design changes for swaps filter. (#43453)
- UI update for network filter. (#43310)
- Updated MM Pay token picker to use inline row layout with error messages shown above the payment details. (#43313)
- Added compliance blocking for restricted wallets using Perps. (#42519)
- Extends dapp scanning capability to include path-based domains. (#42311)
- Added a Batch Sell entry point in the wallet overview action area, allowing users to select and sell multiple tokens across supported networks in one flow. (#42408)
- Container-based responsive text. (#43184)
- Activity list redesign. (#42837)

### Changed

- Updated the Sei native token icon to Sei's maroon token mark. (#43173)
- Bump `@metamask/assets-controllers` from 108.5.0 to 109.0.0 (#43422)

### Fixed

- Fixed a false "Insufficient funds" error on perps when the size slider is set to 100%. (#43383)
- Asset picker network. (#43465)
- Updated gas token picker design to remove background pill and show a right-facing arrow. (#43165)
- Routed the default zkSync Era RPC through Infura for improved performance and reliability. (#43407)
- Fixed a bug where Firefox clipped the top of the search field focus outline in Send and Receive. (#43120)
- Fix trezor connection for Firefox browser. (#43179)
- Exclude Ondo assets from batch sell select screen. (#43327)
- Fixed a bug where switching the extension between side panel and popup view and back could reopen MetaMask in the popup, sometimes leaving both the side panel and popup open at the same time. (#43221)
- Fixed a bug where switching the extension between side panel and popup view and back could reopen MetaMask in the popup,
  sometimes leaving both the side panel and popup open at the same time. (#43221)
- Delete token list. (#43108)
- Fixed the Perps withdraw button doing nothing when a non-EVM network (Solana, Bitcoin, Tron) was selected. (#43212)

## [13.35.1]

### Added

- Added Arc network integration (#43509)
- Added swap bridge for Arc mainnet (#43485)

### Changed

- Removed trailing slash from Arc explorer URL (#43546)
- Bumped multiple audit packages (#43572)

### Fixed

- Fixed Arc Native USDC being shown in swaps, now filters in favor of ERC-20 asset (#43550)
- Fixed send flow displaying incorrect balances, wrong gas fees, and false "insufficient funds" alerts when Network Manager selection differs from transaction chain (#43371)

## [13.35.0]

### Added

- Reduced false-positive RPC connection banners — single-provider outages no longer pop the banner, even when many popular networks fail at once. (#43073)
- Added "Paid by MetaMask" label on the mUSD conversion confirmation screen when all transaction fees are sponsored (#43168)
- Add Arc as Default Network (network/native logo + native price + multicall) (#43114)
- Added a confirmation modal when closing all perpetual positions (#42613)
- Add Telegram provider to Social Login options (#43125)
- Add new hardware wallet reconnection page. (#42680)

### Changed

- Raised the minimum supported browser versions for Chromium-based browsers to 123 and Firefox to ESR 128. (#41067)
- chore(6936): migrate core UI components from MUI v4 → v5 (#41955)
- Bump assets controller v8.3.1 (#43163)
- chore(6921): upgrade React type definitions to v18 and codemod explicit children typing (#42616)
- Updated the Sei network and token logo to Sei's new brand mark. (#43117)
- chore: migrate `checkIsSeedlessPasswordOutdated` to `LegacyBackgroundApiService` (#43131)
- Removes `toggleNetworkMenuAfterSubmit ?` pre-condition for replacement RPC networks-form. (#42980)
- Update legacy settings routes to new correct ones. (#43111)
- Updated API for token management list. (#43401)
- Updated assets-controller patch to add reconciliation/self-healing metadata. (#43500)

### Fixed

- Fixed missing token icons (e.g. mUSD) in transaction confirmation rows and estimated changes. (#43133)
- Fixed navigation issue where tapping "Add Funds" in the perps order screen caused the back button to require two taps. (#43002)
- Fix aggregated balance. (#43061)
- Disabled passkey unlock and setup on mobile browsers where the experience is unreliable. (#43009)
- Fix routing after hardware wallet onboarding. (#42952)
- Updated onboarding metrics for Telegram Login, fixed onboarding unlock metrics. (#43052)
- Fixed tokens without symbol breaking the app. (#43514)
- Fixed native tokens disappearing and gas issues. (#43448)
- Fixed NFT buy activity type. (#43289)
- Fixed stringified numeric values to be numeric in token details page. (#43420)
- Fixed token list font size. (#43326)
- Fixed PNL display to limit to 2 decimal places in close all positions modal. (#43400)
- Fixed Telegram logo in onboarding. (#43368)
- Fixed stale swap status. (#43300)
- Fixed OAuth client IDs configuration. (#43283)

## [13.34.1]

### Changed

- Bumped `@lavamoat/webpack` from 2.2.0 to 2.2.3 (#43333)

### Fixed

- Fixed handling of scientific notation in `parseBalanceWithDecimals` to prevent BigInt crash (#43314)

## [13.34.0]

### Added

- Added section to manage networks (#42944)
- Added the client version to the transaction metadata (#43022)
- Added address poisoning warnings when sending to suspiciously similar addresses (#42893)
- Add new UI and error handling for QR scanning (#42905)
- Added a volume value label on the Perps chart y-axis that appears when hovering a volume bar. (#42882)
- Hardened the SRP Reveal malicious-site warning into a full-page block with no proceed-anyway path (#42737)
- Add Telegram login to Social Login option (#42103)
- Added low value tokens section (#42681)
- Fix onboarding's backup & sync toggle being stuck when enabled (#42904)
- Added a biometrics setup step after restoring a wallet (in forgot password flow) so users can enable passkey unlock before (#42865)
  returning home.
- Added new UI for hardware wallet onboarding process (#42720)
- Fixed a bug that stopped Solana tokens from being imported (#42854)
  Fixed a bug that stopped Tron assets for showing on
  first import
- Add new user traits in metametrics, `account_type`. (#42855)
- Adds new ERC-7715 permission type `token-approval-revocation` that can be granted via (#42841)
  `wallet_requestExecutionPermissions`
- Add support for `token-approval-revocation` permission via `wallet_requestExecutionPermissions` RPC (#42954)
- Show hidden tokens in Send Flow (#42934)
- Add Sentry distributed tracing instrumentation for Background RPC calls and inter-controller messenger calls. (#39891)

### Changed

- Bump the `@metamask/tron-wallet-snap` to `^1.25.6` (#42701)
- Bumped bitcoin snap v1.11.0 (#42993)
- chore: Replace `await-semaphore` with `async-mutex` (#42818)

### Fixed

- perf(6634): extract gas estimate side-effects, strip unused withRouter props (#42687)
- Fixed the VIP tier label to display "VIP" instead of "VIP Fox" (#42856)
- perf(6633): strip unused `withRouterHooks` props in lock and unlock-page containers (#42688)
- Updated Activity tab empty states to show context-specific messaging and actions when users have no transaction (#42786)
  history
- Removed outdated translations from community-contributed ga, pt_BR, and zh_TW locales. (#40974)

## [13.33.0]

### Added

- Add Sentry distributed tracing instrumentation for Background RPC calls and inter-controller messenger calls (#39891)
- Added current position size display on the increase exposure screen for perpetual trades (#42673)
- Set up batch sell quotes (#42434)
- Added new UI for hardware wallet onboarding process (#42720)
- Add new user traits in metametrics, `account_type`. (#42855)
- Adds new ERC-7715 permission type `token-approval-revocation` that can be granted via `wallet_requestExecutionPermissions` (#42841)
- Added percentage and Max controls to the Perps withdraw confirmation flow. (#42783)
- Added stop loss, take profit, liquidation, and auto-deleveraging badges to perps activity rows (#42645)
- Added VIP tier badge and fee discount display for Perps trading and Bridge transactions (#42782)
- Show VIP badge in swap page (#42771)
- Update toggle (#42714)
- Show enforced-simulations protection state ("Cancelled" status + info banner) in transaction details and Activity v2; rename (#42368)
  `FORCE_ENABLE_SIMULATIONS` dev flag.

### Changed

- Show enforced-simulations protection state ("Cancelled" status + info banner) in transaction details and Activity v2; rename `FORCE_ENABLE_SIMULATIONS` dev flag (#42368)
- Update toggle (#42714)
- Patched assets controller 7.0.0 (#42666)

### Fixed

- Fixed carousel links so supported deep links open directly in MetaMask instead of going through an extra browser tab. (#42634)
- Fixed an issue where EIP-7702 authorization signatures with leading zero bytes in `r` or `s` could be rejected by relays and (#42970)
  public RPCs.
- Add guard to asset-util to prevent infinite recursion (#42966)
- Fix the inpage provider not being available via `window.ethereum` and EIP-6963 on websites with certain (#42338)
  Content-Security-Policy settings configured.
- Fixed a bug that could default transactions to gas station before the native balance finished loading, and corrected (#42857)
  gasless native-balance metrics for nested and L1-fee transactions.
- Merge RPC and token list metadata on custom import (#42840)
- Remove the number of promises waiting for unlock from the badge (#42825)
- Added current position size display on the increase exposure screen for perpetual trades (#42673)
- Sponsored hardware wallet send max native (#42494)
- Fixed a perps bug where market orders submitted with TP/SL left the Auto-close section empty and surfaced the TP/SL orders in (#42661)
  the Orders section of the market detail page.
- Fixed a bug that made only the Recent activity arrow tappable in Perps. (#42676)
- Fixed Perps withdraw validation and activity details. (#42751)
- N/A (#42770)
- Fixed Perps market token logos that were difficult to see in dark mode (#42689)
- Fixed open order price display to use correct number of decimals matching market price precision (#42405)
- Prevented BTC swap when BTC network fees not retrieved (#42632)
- Null (#42698)
- Fixed a bug that stopped Solana and Tron tokens from being imported (#42854)
- Fixed Monad swap activity in asset details (#42669)

## [13.32.1]

### Changed

- Bumped `qs` to 6.15.2, `tmp` to 0.2.6, updated uuid audit ignore (#42999)

### Fixed

- Disabled unified assets controller to fix background calls issue (#42992)

## [13.32.0]

### Added

- Added search to the manage tokens page (#42624)
- Added a "Lock" label to the global menu in place of "Log out" (#42697)
- Added in-app notifications for Perps withdrawals (#42607)
- Added a feature-flagged confirmation flow for Perps withdrawals (#42608)
- Added support for displaying first-party contract names in Snaps components (#42648)
- Added new `native-token-allowance` and `erc20-token-allowance` execution permissions via `wallet_requestExecutionPermissions` (#42431)
- Enabled the previously disabled flipPosition entry-point UI (#42467)
- Added decoded revert reasons to the confirmation simulation section and gas estimation alert when advanced details are enabled (#42365)
- Added custom token import flow (#42574)
- Scoped default network selection on the connect screen to the requesting client's namespace; single-namespace dapps (EVM, Solana, Tron, or Bitcoin) only pre-permit networks in that namespace instead of all four (#42286)
- Enabled the Passkey feature in all builds (#42521)

### Changed

- Aligned previously base-enabled custom network logos (Stable, Flow, XDC, Fraxtal, Hemi, Plasma, Lukso, Rootstock, MSU, Sonic, Lens, Plume) to a square format consistent with Popular networks (#42555)
- Replaced the full-screen network picker triggered from the Dapp Connection Control Bar with an inline `DappBarNetworkSelectorPopover` that lists enabled EVM networks, highlights the active one, and switches the dapp's active network on selection (#41997)
- Hid the EVM network picker on the Dapp Connection Control Bar for non-EIP-1193 connections (Solana, Tron, pure Multichain API); the picker now renders only for connections with the `eip1193-compatible` session property (#42498)
- Updated passkey-related copy to use Windows Hello, Touch ID, or Biometrics depending on the user's platform (#42491)
- Removed gas alerts from the confirmation modal in gasless flows and updated the 10 MON minimum reserve confirmation alert copy (#42300)
- Adjusted the Perps market filter modal design to improve sort hierarchy readability and use the correct grey selected state (#42578)
- Improved login speed on slow networks (#42693)
- Disabled transaction management on Tempo's moderato testnet (#42201)

### Fixed

- Fixed a bug that prevented some Perps deposits from showing completion toasts (#42671)
- Fixed transaction publishing when Sentinel network flag requests fail (#42677)
- Fixed 7702 `revokeDelegation` transactions being routed through the Delegation7702 publish hook on sponsored networks; they now use the standard publish path and no longer display the "Paid by MetaMask" pill (#42614)
- Fixed a crash ("new BigNumber() number type has more than 15 significant digits") that could occur when viewing transaction confirmations, especially for users with non-USD currencies (#42674)
- Fixed handling of unsupported networks returned as 400 errors from the API (#42657)
- Fixed a bug that caused Perps liquidation price and distance to show misleading values for non-positive liquidation prices (#42429)
- Fixed benign websocket connection console errors triggered by user actions like account switch (#42473)
- Fixed the Perps order screen showing a redundant `min $10` placeholder and not auto-scrolling the auto-close section into view when enabled (#42538)
- Fixed a Perps close-position warning that referenced the slider instead of closing the full position (#42435)
- Fixed a bug where Perps RoE values could differ between the summary row and a single open position card (#42302)
- Fixed an issue where Recent Activity rows on the Perps tab and market detail page were not tappable; tapping a row now opens the full activity list (#42303)
- Fixed a bug that hid max leverage on the Perps market detail page (#42404)
- Fixed a bug that caused Perps TP/SL auto-close prices generated from percentage input to show too many decimal places for some markets (#42461)
- Fixed the missing Explorer button on Receive for Tempo (#42481)
- Fixed modals being incorrectly rendered on the lock screen (#42548)
- Fixed the network form footer rendering with a transparent background (#42497)
- Fixed Perps Withdraw token defaults and fee display (#42537)

## [13.31.0]

### Added

- Redesigned the critical error screen (#42421)
- Added "Restore accounts" on the critical error screen when a backup exists (#40306)
- Added passkey setup during onboarding and passkey-based unlock with password fallback (#42169)
- Added passkey management in Security settings and improved changing the wallet password when passkey unlock is enabled (#42299)
- Improved biometric setup and troubleshooting flows for passkey onboarding, unlock, and Settings experiences (#42443)
- Improved passkey support when using Google Password Manager by completing passkey steps in a full extension tab instead of the side panel (#42459)
- Added a redesigned DeFi referral consent UI behind an A/B test (#42449)
- Hyperliquid DeFi referral flow now runs after permitting an additional account for the site from the account picker (#41996)
- Added auto-focus to the amount input on MetaMask Pay deposit, withdraw, and mUSD conversion screens (#42204)
- Improved Perps order entry with auto-focus, auto-select-on-focus, real-time minimum-order-size validation, and Enter-to-submit keyboard shortcut (#41949)
- Pre-fetched popular tokens on the Bridge page so quotes load faster (#42239)

### Changed

- Added transitions to DeFi and NFT navigation (#42502)
- Prevented toasts from overlapping the confirmation footer call-to-action (#42479)
- Updated the description under the "Smart account requests from dapps" setting to clarify that MetaMask will only upgrade to its audited smart account (#42052)

### Fixed

- Fixed an issue where Blockaid warnings were not shown for some multichain API signature requests (#42276)
- Fixed Sei Mainnet by replacing the deprecated Seitrace explorer with Seiscan (`https://seiscan.io`); existing installs are migrated via migration 207 (#42064)
- Fixed a bug where the token asset details page showed Send for zero-balance tokens (#42451)
- Fixed an alert that incorrectly warned about a previous signing or submitting transaction when the previous transaction was on a different chain or from a different account (#42194)
- Fixed an issue where resetting or restoring a wallet from the side panel or popup could leave onboarding stuck or make Open wallet unresponsive (#42386)
- Fixed UX for camera access and QR recovery flow in the side panel (#42363)
- Fixed the candle period selection resetting to default when navigating away from the Perps market detail page (#42285)
- Fixed Activity pagination to start from the last completed EVM transaction (#42344)
- Fixed token detection so an ERC-20 asset ID (`erc20:0x…`) is still resolved when an upstream `toAssetId` call errors (#42054)
- Fixed `eth_getTransactionByHash` to return `nonce: '0x0'` for gasless transactions so dapps that read the nonce no longer fail (#42119)
- Fixed the Activity screen showing the wrong currency symbol (e.g. R$ instead of $) for MetaMask Pay, Perps deposit, and mUSD transaction amounts (#42151)
- Fixed QR hardware accounts so they skip the "Connect QR" step when the account is already known (#42294)

## [13.30.0]

### Added

- Added Tempo chain to the additional networks list (#42270)
- Added an editable USD input for close-position amount in perpetuals trading (#42261)
- Added auto-slippage support for RWA tokens (#42289)
- Reopening the extension within 5 minutes of closing it on a Perps screen now returns the user to that screen instead of the wallet home (#42009)
- Added Perps Withdraw to any token submission flow (#42259)
- Added a low-native-balance warning in Swap and Bridge when a transaction would leave native balance below a minimum threshold (#42113)
- Added filtering of malicious non-EVM activity transactions (#42176)
- Added Clear buttons for Take Profit and Stop Loss inputs in the Perps order entry screen (#42156)
- Added support for HyperLiquid unified account tradeable balance in Perps (#42101)
- Added consumption of swap token warnings on the Swap screen (#41495)
- Added camera permission handling and recovery flow for QR hardware wallets (#41612)
- Added a new page for choosing wallet type during new wallet onboarding (#42048)
- Added expired or revoked status for Advanced Permissions in Dapp Connections (#41985)
- Added support for ENS v2 (#42079)
- Added header icons to the Add Margin, Decrease Margin, Reverse Position, and Close Position modals in Perpetuals (#42147)

### Changed

- Updated Perps Withdraw activity rows to show the destination token and amount, and tailored the Transaction Details modal accordingly (#42263)
- Updated Perps stop-loss inputs to default initial unsigned percentages to negative RoE, normalize leading-zero values, preserve intentional positive edits, and block liquidation-unsafe stop-loss trigger prices (#42232)

### Fixed

- Fixed a Perps bug where a position-level TP/SL appeared in the orders list of the market detail page instead of the auto-close section (#42292)
- Fixed the modify menu popover width on the Perps market detail page (#42281)
- Fixed a bug that caused Perps TP/SL RoE signs to disappear or default incorrectly in the Auto close modal (#42284)
- Fixed a bug where Ledger users could not complete swaps on networks without Ledger plugin support (e.g. Monad), which previously surfaced as a misleading "blind signing is not enabled" error (#41948)
- Fixed a bug where NFT details showed placeholder description text when no description metadata was available (#42236)
- Fixed a memory leak that would degrade performance over time when using Firefox (#42203)
- Fixed Perps native token deposit pending toast not being derived from transaction state (#41913)
- Fixed unlock redirect back loop (#42184)
- Fixed EIP-712 Permit confirmation parsing to prevent decoy spending cap values from being displayed (#42197)
- Fixed hardware wallet detection in the pay alert so Ledger and other hardware wallets are correctly identified during mUSD conversion (#42117)
- Fixed invalid bridge transaction hashes being persisted in transaction history (#41981)
- Fixed confirmation footer showing "Connect Ledger" when a Ledger transport was already connected; the primary action now shows "Confirm" in that state (#42138)
- Fixed Perps deposit confirmation and activity UI by correcting amount input alignment, showing the send icon in activity, and restoring percentage buttons for native payment assets (#41838)
- Fixed a crash that could occur when account ordering briefly contained invalid entries during hardware wallet or multichain account sync (#41834)
- Fixed Perps reverse-position failing with `ORDER_PRICE_REQUIRED` (#42401)
- Fixed Perps unified-account funding flows to support deposits without an any-token withdraw flow (#42418)
- Fixed bridge activity transaction link for Ondo (#42416)

## [13.29.0]

### Added

- Added a cross-margin warning toast for perpetuals (#42015)
- Added a “Deposit submitted” toast for Perps deposits, restored missing Perps deposit toasts, and suppressed generic transaction toasts during Perps deposits (#42045)
- Added auto-connect for Trezor accounts (#41656)
- Added fallback transactions to the Activity tab (#42066)
- Added interactive token amount input for Perps orders (#42013)
- Added support for API-provided transaction labels (#41857)
- Added support for classifying take-profit and stop-loss orders (#41971)
- Added the Tempo native token logo (#41995)
- Added a transaction-failure badge while MetaMask is closed (#41984)
- Added the option to hide toasts on confirmation screens (#42108)
- Extended Perps withdraw flows with confirmation UI and activity list details (#42047)
- Migrated native token balance to zero on Tempo chains where required (#41787)
- Replaced the “Account isn’t connected” account-switch toast with an inline not-connected state on the Dapp Connection Control Bar, including a Connect call-to-action, grey status dot, and “Not connected” tag (#41895)

### Changed

- Disabled incoming-transaction detection on the extension (#42073)
- Updated MetaMask Pay confirmation screens so blocking errors use short labels on the primary action (#41816)
- Updated NFT refresh to use Multicall v3 (#41689)
- Started using geolocation controller for mUSD eligibility (#41998)

### Fixed

- Fixed Perps deeplinks so `/perps?screen=asset&symbol=X` opens the correct market detail page; added `/perps-asset` and `/perps-markets` to align with mobile and removed extension-only `/perps/market` and `/perps/market-list` routes in favor of the shared `screen` parameter (#42085)
- Fixed Tempo to fall back to a classic transaction when contract deployment is required (#41978)
- Fixed a blank smart transaction confirmation page (#42060)
- Fixed bridge quote cards incorrectly showing a “0%” price impact row when no price-impact data exists (#41905)
- Fixed content overflow on Transaction shield pages (#41990)
- Fixed duplicated market symbols in Perps trade toasts for HIP-3 markets, an infinite back-navigation loop between Perps order entry and market detail, and double-click back navigation after submitting a trade due to duplicate history entries (#42058)
- Fixed failed-transaction badge behavior (#42032)
- Fixed hardware wallet transactions showing “Paid by MetaMask” instead of the actual gas fee on the Activity total row (#41410)
- Fixed hidden smart transaction approvals appearing in confirmation navigation (#42116)
- Fixed missing logos for some Perps markets (HIP-3 assets such as NATGAS and OIL) (#42001)
- Fixed missing-nonce handling in transaction notifications and history for EIP-7702 accounts (#42118)
- Fixed Perps deposit activity summaries so the source relay step shows the send-from-network line instead of a generic “transaction” label (#41727)
- Fixed TP/SL trigger handling so typing `+` or `-` in percent fields is accepted and prices stay on the correct side of the entry price (#41919)
- Fixed the Long/Short submit button being enabled with no Perps balance, and restored access to the market detail page for zero-balance users (#41888)
- Fixed the Perps chart to show the liquidation price line and render chart colors correctly in light and dark themes (#42008)
- Fixed the Perps market detail layout, typography, icon sizing, and interaction states (#41881)
- Fixed the back button on the Perps market detail page redirecting to wallet home instead of the previous screen (#41921)
- Fixed the gas station still being offered when downgrading an EIP-7702 account (#41773)
- Fixed the side panel default experience after rollout (#41819)
- Fixed `excludeNativeTokenForFee` (Tempo) handling in the gasless-loading guard for the confirmation button (#41683)
- Removed the nonce line from tx activity popin and from tx success/failure messages when nonce is missing (#41967)
- Fixed perps chart x-axis and crosshair timestamps to display in the user's local timezone (#42106)
- Fixed bug where hip3 assets weren't discoverable in search (#42170)
- Fixed Trezor model one capability validation (#42168)
- Restored multichain assets controller fail open logic to allow tokens through when security api fails (#42125)
- Fixed Perps tab opening a WebSocket connection when basic functionality was turned off (#42248)
- Removes the interactive check from the trezor preflight (#42241)

## [13.28.0]

### Added

- Extended notification account toggles to all wallet keyrings (#40762)
- Added post–smart transaction toast notifications (#41757)
- Added gas-sponsored transactions on the token details page (#41730)
- Added Mantle Mainnet as a featured network (#41135)
- Updated the Perps deposit confirmation screen to use a single “Add funds” button that stays disabled until an amount is entered, and removed the extra token amount line below the fiat total (#41686)
- Updated the swap and bridge amount input to fill the available width with stepped font sizing, and fixed scientific-notation and zero-rounding display issues in the fiat amount row (#41722)
- Replaced disabled-button Perps geo-blocking with an informational modal for restricted users, and allowed withdrawals regardless of geo-block status (#41646)
- Set the extension side panel as the default UI (#41617)
- Updated `wallet_requestSupportedExecutionPermissions` to include all supported chains (#41643)
- Added initial Perps metrics for the extension (#41337)
- Wired up Sentry events for Perps (#41528)
- Added percentage input to the mUSD conversion flow (#41624)
- Added validation when TP/SL triggers are set on the wrong side of the market price (#41615)

### Changed

- Bumped `@metamask/assets-controllers` to v6.0.0 (#41818)
- Bumped `@metamask/assets-controllers` to v5.0.0 (#41575)
- Added hover state styles to the default address row in the account list and app header (#41766)
- Bumped the institutional Snap to v1.5.0 (#39652)
- Added a caching layer for Perps fills and market info (#41797)

### Fixed

- Fixed Perps geo-blocking using the GeolocationController so user location resolves correctly (#41831)
- Fixed navigation from Manage Wallet Recovery when the SRP is not backed up (#41832)
- Fixed Perps market prices and related data stopping updates while the popup stayed open (#41802)
- Fixed the dapp connection bar appearing on the wrong Chrome window when multiple windows are open (#41644)
- Improved Perps trading toast notifications to show correct in-progress and success messages and return to the market detail page after order submission (#41822)
- Fixed TP/SL percentage inputs on limit orders to calculate from the limit entry price (#41825)
- Fixed Perps total balance miscalculation (#41796)
- Fixed the reverse position modal to show the computed flip fee and use a Confirm label (#41685)
- Fixed TP/SL presets and editing in non-English locales for perpetuals trading (#41605)
- Unified “Reduce exposure” and “Close position” to use the same close-position modal (#41779)
- Fixed the wallet-imported toast briefly showing the wrong wallet (#41664)
- Fixed spacing between balance and address for Ledger accounts during connection (#41710)
- Updated animation loader styling (#41771)
- Fixed ERC-20 approval display on device (#41698)
- Fixed the Perps client sometimes entering an unrecoverable “not initialized” state until restart (#41672)
- Fixed “Paid by MetaMask” incorrectly showing on failed or rejected hardware wallet transactions (#41592)
- Displayed all swap-supported networks in the bridge asset picker and enabled networks when selecting a token on a new chain (#41650)
- Fixed 24h change display for market rows on the Perps landing view (#41723)
- Replaced the “Transaction Already Confirmed” modal with a toast for cancel and speed-up errors (#41241)
- Fixed close-position PnL double counting (#41705)
- Fixed the Reduce exposure flow on the Perps order entry page (#41671)
- Fixed the add margin slider (#41706)
- Fixed a crash when opening a swap deeplink for a network not yet added to MetaMask (#41574)
- Fixed zero-balance Perps order entry enabling trade instead of prompting to add funds (#41692)
- Fixed Perps order entry not restricting size above available margin (#41697)
- Fixed the 24h price change `%` disappearing on the Perps market header after first render (#41695)
- Fixed position ROE showing 100× too small and added ROE% on position rows (#41696)
- Fixed TP/SL formatting and PnL calculation (#41497)
- Fixed Perps position card dropdown and interval selection (#41590)
- Surfaced MetaMask fee in the bridge fee tooltip for MetaMask Pay (#41642)

## [13.27.0]

### Added

- Added improved gas-included metrics for send and transfer flows (#41581)
- Added transaction metrics for smart transactions and submission method details (#41465)
- Added clearer “no quotes available” messaging on the bridge and swap page for amount, slippage, and token support limits (#41412)
- Added navigation to the Activity tab when the failed-transaction badge is clicked (#41531)
- Added a fiat loss amount to the bridge high price impact warning in the user’s local currency (#41492)
- Added a “See All” control for Recent Activity on the perps market detail page and fixed the activity back navigation (#41541)
- Added Tempo support (7702 and gasless) when no native token is present on the extension (#40449)
- Added cancel-order flow from the perps market detail entry point (#41484)
- Added the updated mUSD claim modal design (#41158)
- Added the perps first-time user experience (#41429)
- Added a button-style control to re-fetch bridge quotes (#41379)
- Enabled the extension side panel for social-login rehydration (#41491)

### Changed

- Changed default address font weight and icon sizing on the account list (#41580)
- Updated extension typography and design-system dependencies for the v27 semibold migration (#41467)
- Updated the default address row to open the multichain account menu on click instead of hover (#41540)
- Removed the `es` locale and pointed `es-419` at `es` translations (#41506)

### Fixed

- Fixed TRC20 send confirmation details, including token icon sizing (#41547)
- Fixed hover and active styles on the fullscreen Settings view (#41603)
- Fixed incorrect margin on the perps order entry when leverage is applied (#41350)
- Fixed the Perps Explore Markets section to rank markets by 24h volume (#41606)
- Replaced the perps market list flat sort control with a two-section sort modal (#41385)
- Updated margin toast copy on perps flows (#41562)
- Fixed Perps deposit completion returning to the home page instead of the prior screen (#41517)
- Fixed bridge token balances appearing slightly high due to double rounding in the amount formatter (#41505)
- On gas-sponsored networks, allowed sending the full native balance using Max (#41299)
- Fixed the perps market detail header staying visible while scrolling (#41555)
- Fixed Activity tab speed-up and pending status using the wrong earliest nonce when completed local transactions remained in the list (#41444)
- Fixed the welcome screen fox animation clipping or distorting when resizing the browser without reloading (#41499)
- Replaced placeholder data in the perps Recent Activity section with real trade history (#41508)
- Filtered inactive zero-volume markets out of the perpetuals market list (#41502)
- Included `ClientVersion` in swap token endpoint requests (#41516)
- Fixed dapp connection control bar flicker when switching home tabs (#41501)
- Fixed gas handling reliability when canceling or speeding up a pending transaction (#41437)
- Fixed a crash when selecting an external recipient during cross-chain bridge transactions (#41442)
- Fixed order and funding transactions incorrectly appearing in perps Recent Activity (#41446)
- Fixed cancel-all and close-all controls on perps (#41430)

## [13.26.0]

### Added

- Added warnings for outdated Chrome, Edge, Firefox, and Opera to update before support ends, and announced that official Firefox support on Windows 7–8.1 and macOS 10.12–10.14 will end in the next release (#41063)
- Added transaction toast notification (#40886)
- Added settings v2 to replace legacy settings (#41194)
- Added banners localization (#41387)
- Defaulted perpetuals leverage to 3x for new users and added per-market leverage memory so the order form starts at the last-used leverage (#41394)
- Added missing support links into the perps tab (#41286)
- Added warnings when setting a perps limit price above/below current price or near the liquidation price (#41230)
- Added Perps withdrawal flow (#41214)
- Added legacy transaction support to the new cancel/speedup (#40925)
- Added Enter key navigation, migrated to design-system-react and a unit test suite for the password form (#41296)
- Added real-time dapp scanning warning with acknowledgment checkbox on the SRP reveal page for malicious websites (#40209)
- Added dapp connection control bar (#40617)
- Added asset verified badge in swaps asset picker (#41169)
- Added export data button (#41427)
- Added ability to close all positions and cancel all open orders (#41287)

### Changed

- Removed useBlockie (#40544)
- Updated survey banner (#41403)
- Removed deprecated Snap methods `snap_getCurrencyRate` and `snap_experimentalProviderRequest` (#41313)
- Adjusted dapp connection control bar styling (#41390)
- Filtered out native token transfers (#41164)

### Fixed

- Fixed a bug that was causing issues with TRC20 token transfers (#41103)
- Fixed design and estimate calculation for add/remove margin flows (#41285)
- Fixed Bitcoin PSBT build errors to include the underlying cause for better diagnostics (#41422)
- Fixed an issue where choosing Try again on some error screens could show the browser’s default page inside the MetaMask window instead of restarting the extension (#41364)
- Fixed a crash that could occur for users with corrupted wallet state after a password reset or Snap keyring usage (#41405)
- Localized `Looking for your <device>` message (#41417)
- Fixed Review Permissions screen incorrectly showing non-EVM networks instead of the requested testnet during chain switch (#41236)
- Fixed tooltip icon in claimable bonus row for Firefox compatibility (#41404)
- Fixed asset list and select quotes list behavior (#41155)
- Fixed bridge page inputs not resetting after submitting a transaction (#41222)
- Fixed close position modal design and partial-close behavior (#41279)
- Fixed position size display to show USD value instead of token units (#41380)
- Fixed TP/SL form reset bug (#41283)

## [13.25.0]

### Added

- Recent Activity on the Perps tab and related UI improvements (#41174)
- Default address shown by default with a hoverable network group (optional default address) below each account name on the account list (#41138)
- Perps watchlist (#40991)
- Deep links for Perps: open the Perps tab, a specific market, or the market list with a pre-selected filter (#41143)
- Search in Settings V2 (#41080)
- Logos for Stable network and its native token (#40879)
- Bridging from EVM chains to other wallet addresses (#40990)
- Perps live stream hooks in the UI (#40779)
- "Paid by MetaMask" on the Activity "Total gas fee" row when the transaction was a gas-sponsored swap (#40757)

### Changed

- mUSD conversion education and confirmation copy: clearer bonus layout, Relay attribution in the header, wider info popover, accessible bonus tooltip labels, aligned home mUSD CTA with the asset overview CTA, and removed unused `musdEarnBonusPercentage` locale keys (#41233)
- Migrated stock and market closure components to the design-system-react library and adjusted styling to design guidelines (#41059)
- Migrated to historical prices v3 (#41112)
- Multichain network avatars remain visible when default address mode is enabled (#41238)
- Reverted the asset verified badge in the swaps asset picker (#41163)
- mUSD education splash screen no longer shows extra empty space at the bottom on shorter screens (#41077)

### Fixed

- Activity tab error state (#41266)
- NFT detail page in fullscreen (#41210)
- Gas editor from cancel or speed-up flow aligned with the main transaction confirmation flow (#40734)
- Order exposure increase bug (#41028)
- Perps positions and balance not updating when switching between accounts (#41168)
- Order entry header visuals and persisted order values (#41025)
- Canceling Solana transactions no longer leaves the wallet loading indefinitely (#41055)
- Translation error on the Reveal Secret Recovery Phrase page that could crash the extension for the Irish (ga) locale (#41047)

## [13.24.0]

### Added

- Added check for hiding Cancel and Speed up in the activity list when the user has selected another token to pay for gas (#40804)
- Added Security & Password page to the redesigned settings (#40959)
- Authenticate transaction submission to sentinel and transaction API (#40667)
- Enable hardware wallet error management in send and dapp flow. (#40836)

### Changed

- Updates wording and styles in basic functionality modal (#40954)
- Use design-system-react components on shield confirmation screens (#40832)

### Fixed

- Fixed banner display in sidebar view (#40988)
- Fixed EIP-712 typed data signing for Ledger Nano S devices (#41017)
- Fixed MegaETH explorer button to display "View on Megaeth Explorer" instead of "View on MEGA Mainnet Explorer" (#41003)
- Fixed non-EVM account changed notifications not selecting the correct account on page reload for Tron and Solana (#40927)
- Fixed "Proposed nicknames" appearing as a non-functional result in Settings search (#40772)
- Swap activity history details (#40993)
- Refresh token list immediately after import when assetsUnifyState is enabled (#40919)
- (import-tokens) validate duplicate token checks by selected network (#40969)
- Resolve slip44 key mismatch for native tokens in assets-unify-state selectors (#40964)
- Fixed a Sentry error during startup for users upgrading from older versions without TransactionController state (#40765)
- Fixed a crash on the contacts page when an internal account had corrupted or missing metadata. (#40955)
- Fixed an issue with Snaps links (#40950)
- Fix missing locale. (#40923)

## [13.23.0]

### Added

- Add support for additional icon colors in Snaps `Icon` component (#40790)
- Enables token permissions via EIP-7715 (#40813)
- Prevent MUSD reward claiming in geoblocked regions (#40634)
- Improves the loading experience during quote fetching (#40702)
- Link asset details page from bridge asset list (#40356)
- Update the bridge quotes list modal UI (#40720)
- Replaced the Settings contacts tab with a standalone Contacts page accessible from the global menu (#40714)
- Added CowSwap intent submission through the bridge status controller (#40483)
- Added market-closed handling and stock badges for Ondo RWA tokens in token details and token selection views (#40493)
- When no expiry is specified for an EIP-7715 `wallet_requestExecutionPermissions` permission, show "Never expires" (#40703)
- Increase swap submission friction when price impact is high (#40586)
- Trigger malicious website scanning when any EIP-7715 RPC method is executed (#40587)
- Tab transitions (#40611)
- Added confirmation modals for `block` trust signals on the connect page (#40348)

### Changed

- UI transitions (#40588)
- Replace deprecated identicon in suggested token page (#40687)

### Fixed

- Fix 'claim bonus' transactions being displayed as 'contract interaction' after reload (#40834)
- Disable closing price impact modal while submitting a trade (#40811)
- Fix memoization issue in top-level context provider that was causing cascading re-renders (#39309)
- Fixed background-to-UI state sync starvation that caused UI to become stuck indefinitely during large account syncs (#40331)
- Remove thrown exceptions in migration 196 when `NetworkEnablementController` is absent or `NetworkEnablementController.nativeAssetIdentifiers` is missing (#40764)
- Maintain activity tab scroll position (#40681)
- NFT tab scroll position (#40643)
- Network list migration (#40579)

## [13.22.0]

### Added

- Replace activity list in asset page (#40542)
- Added AsterDEX to the DeFi referral program (#40563)
- Add network name and logo for Tempo Mainnet (#40571)
- Adds "CHZ" to `CHAIN_ID_TO_CURRENCY_SYMBOL_MAP` (#40528)
- UI updates for the Reveal SRP feature, specifically the Quiz Component and Reveal SRP views (#40243)
- Updated the UI for speeding up and cancelling transactions (#39918)
- Use chain-agnostic gas fee estimates for calculating swap and bridge network fees (#40172)

### Changed

- Changed styling of the MUSD rewards claiming modal (#40291)
- Moved the Claim Bonus CTA to cover token percent change, rather than token quantity (#40535)
- Remove activity log from activity details (#40380)

### Fixed

- Allow users to remove snap accounts if they are from a snap account wallet (#40404)
- Reject `wallet_requestExecutionPermissions` requests that include chains that do not support EIP-7702 (#40152)
- Fix error message displayed for Ledger hardware wallets (#40597)
- Fixed infinite loader when using QR hardware wallets in popup mode after signing bridge transactions (#40014)
- Fixed a bug when cancelling a hardware wallet tx that would cause swaps button to not display (#40501)
- Fixed an issue where abandoning the Shield card payment checkout would not return users to the Shield plan page on next extension open (#39899)
- Only show claim bonus CTA if there is at least 1 cent to claim (#40444)
- Limit smart account navigation to entropy and simple accounts (#40487)
- Non-EVM transaction details account display name (#40498)
- Add enable networks null guards (#40402)
- Clean up spammy Migration 164 Sentry logging (#40405)

## [13.21.0]

### Added

- Bump assets controller to v2.1.0 (#40439)
- Bump @metamask/core-backend and set up ApiPlatformClient (#40262)
- Sets Infura RPC for HyperEVM with Quicknode failover (#39635)
- Implement safe state management for notification hooks (#40401)
- `@metamask/seedless-onboarding-controller` upgrade to v8.1 (#40425)
- Add gasless bridge with EIP-7702 (#40354)
- Adds foundational layer for the mUSD stablecoin conversion feature (#40223)
- Support for hardware wallets in rewards feature for extension. (#40202)
- Use new state for aggregated balance (#40239)
- Added a new sell deeplink (#40231)
- Added a Settings option to choose which network type to show as your default address in the extension header and account list (#40196)
- Refresh new state (#40230)
- Support import/hide tokens for the new controller (#40228)
- Adds Chiliz chain logo for network and token (#40144)
- Added the ability to view and claim mUSD Merkl conversion bonuses from the token list and asset details page (behind feature flag) (#39901)

### Changed

- Update NFT transaction labels (#40350)
- Small styling tweaks to default address feature (#40393)
- Updated Experimental Settings styles and Snaps settings content (#40369)
- Map staking transaction icon (#40339)
- Remove fil locale (#40333)
- chore: update delete button from red to white (#40261)

### Fixed

- Nft image `startsWith` error (#40413)
- When Basic functionality is off, protected routes now redirect to a “Basic functionality is off” page with an inline toggle and optional “Open the [feature] page” action instead of showing the feature. (#39975)
- Handle non-evm bridge details (#40383)
- Fixes syncing failure caused by the sidepanel being opened in multiple browser windows, and then one of the sidepanels being closed, causing syncing to stop. (#40305)
- Refactors the Perps tutorial modal to align with the mobile implementation pattern (#40174)
- Only show MUSD claim bonus CTA if there are rewards to claim (#40299)
- Fixed blurry MMPoly font rendering on mobile devices by preventing browser font synthesis (#40349)
- Inconsistent decimals between and and selected network (#40341)
- Bump assets and phishing controllers versions (#40132)
- Migrates `NetworkEnablementController.nativeAssetIdentifiers['eip155:999']` to value `eip155:999/slip44:2457` if applicable. (#40206)
- Adjusts update modal logic to use the pending extension version and only show when a newer version is available. (#39884)

## [13.20.1]

### Fixed

- Prevent re-sync account removal dialogs (#40572)

## [13.20.0]

### Added

- Activity view with infinite scroll (#39930)
- Gas sponsorship UI (#40210)
- Added initial Perps UI (#40076)
- Added deferred deep links (#38458)
- Replaced global-menu with global-menu-drawer (#39991)
- Added Perps tutorial modal with animated walkthrough explaining perpetual futures trading (#39693)
- Added toast notifications for mUSD reward claim transaction status (in-progress, success, failed); fixed a bug where the "network added" home notification would reappear after navigation (#39979)
- Optimized gas fees for Shield crypto subscription transactions to reduce sponsorship costs (#39931)
- Added vertical scroll to drawer (#40301)

### Changed

- Updated GMX referral image and subtitle (#40208)
- Use `StorageService` in Snap Controller (#39804)
- Remove network dropdown from Activity tab (#39945)

### Fixed

- Remove unintended "Dapp suggested" label from gas speed labels (#39934)
- Fixed the "Paste" button not working in Chrome side panel mode during wallet import (#40222)
- Swap tx submission fails if page navigates to Activity log before QuotesReceived event is published (#40173)
- Fixed an issue where approvals would be closed too soon (#40139)
- Fixed access token not persisting across lock/unlock cycles for seedless onboarding users (#40013)
- Fixed a security issue where users could skip onboarding by navigating directly to the completion route (#40012)
- Remove pinned swap token from asset picker (#40211)
- Fixed activity year format (#40329)
- Fixed list item disappearing in token page (#40316)
- Fixed error when importing tokens on EVM networks when chainId is provided as decimal string (#40325)
- AccountsApiBalanceFetcher stricter zero out conditions (#40411)

## [13.19.0]

### Added

- Icon update (#40008)
- Added asset overview deeplinks (#39675)
- Aligned extension swaps UI with metamask mobile UI for consistency (#39928)
- Enabled hardware wallet error management for the swaps flow (#39985)
- Updated network and account list item active state styling to match mobile design (#39761)
- Added error display on Shield Plan and Transaction Shield pages when a subscription payment fails in the background (#39938)
- Added Bridge and Swap feature to MegaETH (#39927)
- Init the new assets controller under a feature flag (#39917)
- Added GMX defi referral support (#39701)
- Fixed a bug where user preferences and saved contacts were not cleared when resetting the wallet (#39973)
- Added ability to collapse wallet sections in the Accounts page (#39645)
- Added Bridge and Swap feature to HyperEVM (#39819)
- Updated Shield subscription cancellation modal to display appropriate messaging based on cancellation type and prevent cancellation when not allowed (#39625)
- Added disk space-specific error message to storage error toast when device is out of space (#39746)
- Validation errors from non-EVM transaction snaps will now be displayed to users during send flow (#39667)
- Standardized display of unavailable data in tokens list (#39912)

### Changed

- Refactored account creation logic to use the `MultichainAccountService` for creating wallets (#38265)
- Show "<" for MegaETH chain if the gas speed is bellow 1 second (#39824)

### Fixed

- Discover menu button always rendered (#40023)
- Fixed a bug where users assigned to the post-transaction Shield cohort would never see the Shield announcement modal (#39898)
- Fixed broken "Learn more" link in cancel/speedup transaction modal tooltip (#39964)
- Fixed Network Manager modal not closing when navigating to dapp confirmation screens in side panel view (#39908)
- Capture Asset image URL fallback errors (#39742)

## [13.18.1]

### Added

- Nothing truly new, but a synthesis of 13.6.4, plus the unreleased 13.17.0 and 13.18.0

## [13.18.0]

### Added

- Add sanitized origin to sentinel metadata (#39765)
- Fixed Ledger connectivity issues by replacing the iframe bridge with direct WebHID transport (#39537)
- Shield notification in app navigation (#39788)
- Add disconnect all button to dapp connections main screen (#39791)
- Added a static assets polling controller (#39448)
- Added a warning message when gas sponsorship is unavailable due to reserve balance requirements (#39284)
- Implements transaction history UI for perps (#39445)
- Added static perps order entry behind ff (#39659)
- Added points estimate history tracking to state logs for Customer Support diagnostics (#39641)
- Reset shield default payment method to most suitable one (crypto) if available after payment flow cancel (#39695)
- Cache bridge getToken responses (#39541)
- Added deeplinking to the NFT tab (#39669)
- Added tempo testnet native and network token IDs and images (#39491)
- Added Keycard Shell to the list of QR-based hardware wallets (#36911)
- Added network picker deeplink (#39676)

### Changed

- Check MM feeData amount to determine swap MM fee disclaimer visibility (#39653)

### Fixed

- Updated Activity Log header to use arrow disclosure variant for better UX consistency (#39767)
- Increased clickable area to close buttons in asset list control bar (#39823)
- Missing token activity in details page (#39753)
- Fixed camera permissions issue with Keystone HW wallet in sidebar mode (#39438)
- Handle subscription reload when user close shield card payment update stripe tab (#39814)
- Fixed fullscreen rendering of Dapp Connections pages by updating layout from "LegacyLayout" to "DefaultLayout" (#39801)
- Fixed a bug where EIP-7702 delegation publish transactions are being dropped by removing nonce from txParams (#39516)
- Fixed cancel and speedup modal UI by removing emojis, standardizing button width, and migrating to current component versions (#39661)
- Snap account creation now uses account group names instead of old account names (#39488)
- Wait for input value and fetch calls during unit test execution (swaps) (#39747)
- Fixed edit gas fee popover UI by removing black backgrounds and migrating to Modal component (#39690)
- Add SRP validation during import (#39679)
- Restore swap quote only when using extension in popup mode (#39654)
- Fixed critical performance issue slowing down all user actions by stabilizing props references used in routes (#39311)
- Calling the RPC method `metamask_sendDomainMetadata` no longer has any effect (#39642)
- Fixed MetaMetrics context causing cascade re-renders of 149 subscribers on every navigation (#39310)

## [13.17.0]

### Added

- Improved MetaMetrics opt-out tracking to properly attribute opt-out events and prevent duplicates (#39413)
- Add Bitcoin and Tron account support for rewards (#39363)
- Adds the feature flag infrastructure for the unified `AssetsController` state (#39631)
- Added support for queueing non-EVM confirmations (#39599)
- Add client to metadata for smartTransactions and relayTransactions (#39612)
- Exclude `SeedlessOnboardingController.pendingToBeRevokedTokens` from the state logs (#39607)
- Adds an alert for when the site suggested network fee is much higher than ours (#39245)
- Update in app navigation for shield carousel slide (#38695)
- Added support for the multichain API to Snaps (#39071)
- Fixed focus behavior in network list menu - menu button now properly toggles menu open/closed without focusing menu items (#39279)
- Implement new bridge asset picker and read token data from new popular and search api endpoints (#37685)
- Add polygon to the networks supporting smart transactions (#39614)
- Adds support for ERC-7715 `wallet_requestExecutionPermissions` RPC method, with `erc20-token-revocation` permission type (#39417)

### Changed

- Remove network dropdown from Activity tab (#39565)
- Removed the divider above the Manage permissions button in the connected app popover (#39505)
- Updated the disconnect modal button to use the primary button color (#39535)
- Update swaps QuotesReceived event properties (#39437)
- Increased network avatars copy icon to size small (#39512)
- Removed unused "What's New" modal feature, improving Home page performance (#39314)
- Removed calls to nft collections endpoint (#39456)

### Fixed

- Extension no longer clears the clipboard if it's a hex address (#39209)
- Show selected swap asset at the top of the list (#39542)
- Prevent scroll reset on interface update (#39100)
- Update the icon spacing on NFT and Network notifications (#39556)
- Fixed an issue where multichain requests would fail when the wallet is locked (#39592)
- Fixed malicious address alert incorrectly blocking revoke transactions (#38992)
- Updates the SRP details modal body text color to text-alternative and fixes the description section in the Settings component (#39550)
- Fixes nonevm account selection in the multichain provider snap flow. (#39365)
- Removed the outer glow effect from the app icon in connect confirmation pages. (#39530)
- Updated NFT description styling with improved "Show More" button placement and text sizing (#39504)
- Optimize initial page load and prevent rare temporary UI state corruption (#39407)
- Update dependencies for @keystonehq/bc-ur-registry-eth and qrcode-generator to improve QR scan successful rate. (#39414)
- Missing token activity in details page (#39406)
- Improve name resolvers in send flow (#39410)
- Fixed styling in edit accounts during snap requests. (#38357)
- Fixed critical performance issue slowing down all user actions by fixing confirmations selector memoization (#39313)
- Fixed an issue where cancelling a Shield subscription payment on Stripe's checkout page was incorrectly treated as an error (#39513)
- Purge profile service on resetting wallet (#39665)
- Prevented Snap crashing when clicking buttons without names (#39727)
- Fixed details of the gas fee token (#39706)
- Removed petname modal from appearing when clicking recipient addresses in activity list (#39816)

## [13.16.4]

### Fixed

- Fixed error when sending native tokens on EVM networks when chainId is provided as decimal string (#39806)
- Fixed issue for users with a lot of state on recent chromium-based browsers (#40101)

## [13.16.3]

### Fixed

- Enable workaround for "crash after update" Chromium bug on Chromium versions >=143 (#39790)

## [13.16.2]

### Fixed

- Resolved issue where All Permissions page won't load with unmigrated gator permissions controller state (#39766)

## [13.16.1]

### Added

- Track split state migration success/fail events in Segment (#39643)

## [13.16.0]

### Added

- Added Perps home page and market detail candlestick chart with mock data UI (#39302)
- Added one-click "Switch to Infura" button for custom networks experiencing connectivity issues (#39459)
- Added searchable market list view for Perps with filtering and sorting capabilities (#39307)
- Update MegaETH RPC (Infura) and explorer (Blockscout) URLs (#39398)
- Added Copy icon to network avatar group on home screen (#39384)
- Added support for `wallet_getSupportedExecutionPermissions` and `wallet_getGrantedExecutionPermissions` RPC methods (#39176)
- Removed non-functional account name dialog from Snap account creation flow (#39399)
- Update smart-transactions-controller to 22.1.0 and enhance transaction metadata handling (#39408)
- Initialize perps detail page (#39257)
- Add change utxo dropped when full swap use case (#39383)
- Added QuickNode fallback RPC for Monad (#38428)
- Add support for `InsufficientBalanceToCoverFee` error response from Snaps (#39323)
- Adds Sentry instrumentation to monitor storage-related errors and enables error reporting even during database corruption scenarios (#39113)
- Show shortId on the UI instead of full ID which is long (#39308)
- Upgrade smart-transactions-controller and replace the legacy smart transactions swaps flag with smart transactions flag from remote config API (#38572)

### Fixed

- Fixed critical performance issue slowing down all user actions by fixing approvals selector memoization (#39312)
- Fixed sort by tooltip overlapping filter (#39443)
- Fixed align additional networks info icon (#39444)
- Fixed alignment of gas option tooltip values in the Edit gas fee tooltip (#39343)
- Fixed the gas fee stability tooltip text styling (#39350)
- Fixed subscription polling when wallet is locked or the wallet window/sidepanel/pop-up is no longer active (#39435)
- Reduce memory usage when visiting dapps (#39415)
- Fixed a bug that caused the gas fee tooltip arrow color to drift from the gradient indicator (#39344)
- Fixed tooltip alignment (#39326)
- Fixed incorrect fiat amounts shown for transactions on non-Ethereum chains when viewing all networks (#39280)
- Fixed back arrow icon colors on NFT details, asset, and DeFi detail pages (#39278)
- Updated add button to + icon (#39096)
- Updated appActiveTab to check dapp url (#39040)
- Change cta copy for confirmations screen (#39249)
- Updates the background color for onboarding flow cards and the SRP import chips/text inputs (#39271)
- Used dynamic height measurement of transaction list items (#39515)

## [13.15.0]

### Added

- Add MSU network and native token logos. Add Etherlink network and native token logos. (#38938)
- Asset details sticky header (#39101)
- Add BOB network and native token logos. Add Rootstock network and native token logos. (#39017)
- Update Shield management UI (#38664)
- Initialize static perps tab UI (#39199)
- Virtualize send flow asset list (#39230)
- Adds MetaMetrics tracking events to the Update Modal feature (#39221)
- Add `perpsEnabledVersion` feature flag (#39145)
- Fixes Firefox database corruption causing "An unexpected error occurred" by redirecting to vault recovery when possible, or displaying guidance to reinstall when recovery is not possible (#39010)

### Changed

- Improve responsiveness of network connection banner to connection issues (#37966)
- Improve Snaps registry verification speed (#38628)
- Migrate megaETH Testnet v1 to megaETH Testnet v2 Update megaETH Testnet RPC (#39118)
- Portfolio network filter no longer changes when dapp permission network is changed (#39181)

### Fixed

- Remove migration 171 error logging (#38739)
- Fixed a memory leak that would cause increased memory usage over time (#39171)
- Updated asset list for send flow (#39218)
- We prevent the back route once the user navigates to `Wallet Ready UI` in Firefox (#39243)
- Fixed sentence case violations in locale strings for improved consistency (#39196)
- Keep sidepanel open for hardware wallet connections (#39185)
- Fix gas station gas transfer transaction details in Activity list (#39172)
- Experimental builds should work (#39124)
- Fixed sentry error capture for Social Login onboarding (#39089)
- Optimized `getMetaMaskAccounts` and related selectors that were causing performance slowdowns in accounts flows (#38871)
- Fixed critical bug in `getUpdatedAndSortedAccounts` that caused cache corruption and suboptimal performance (#38830)
- Fixed a bug in the `getInternalAccounts` selector that was causing significant slowdowns across all accounts flows (#37147)
- Fix multichain account syncing segment event formatting for extended event properties (#39213)
- Always reset transaction state on transaction submit (#39179)
- Do not throw an error when switching between queued dapp transactions (#39128)
- Fixed gator permissions displaying "No expiration" when expiry timestamp exists (#37874)
- Wait for the Snap platform to be ready before processing any non-EVM account operations (avoiding hitting `TimeoutError` during onboarding with Snaps) (#39051)
- Makes sure UI filters out non-evm chains and tokens when BFT is OFF (#38914)
- Show correct spending cap (#39098)
- Token 2022 send (#39123)
- Fix long ens name representation in send flow (#39035)
- Fixed network selector on send flow (#39462)
- Fix permission modal to show entire origin when it's too long (#39030)
- Show notice that the account isn't connected when switching accounts - in side panel view (#39063)
- Fixed Ledger hardware wallet connection failures during swap transactions (#39082)
- Fixed misleading "Network Degraded" banners and false-positive RPC endpoint metrics when the device has no internet connection (#39016)
- Prevent poisoning of backups, re-enable split state storage migration (#39301)

## [13.14.2]

### Fixed

- Prevent crash during initialization when some controller has invalid state (#39465)

## [13.14.1]

### Changed

- Set 10-minute delay on first profile metrics collection after acknowledgement, rather than delaying until 2nd unlock (#39270)

## [13.14.0]

### Added

- Adds 'erc20-token-revocation' Advanced Permission type in Flask build only (#39008)
- Added support for `erc20-token-revocation` permission (#38888)
- Added recipient when signing a 7715 permission (#38934)
- Adds a migration to cleanup user historical prices and removes cache for historical price fetching (#38892)
- Added the discover button for Tron network (#38636)
- Add `DateTimePicker` Snaps UI component and force fetching the registry without cache (#38354)
- Added the network and token icons for X Layer (#38473)
- Fix shield reward signup button showing unexpectedly (#39091)
- Added network specific smart transactions liveness check before submitting bridge quotes (#38877)
- Optimized network polling requests for tokens, rates, currencies, gas fees etc (#38339)
- Removed the check for smart account when assessing support for gas included swaps with 7702 (#39022)
- Removed copy-to-clipboard functionality from sender and recipient address in transaction details (#39018)
- Allow saving claims as draft (#38795)
- Updated activity details to support sponsored transactions (#38884)
- Added deep link support for `/onboarding` route (#38448)
- Add selector creator factory and preconfigured selector creators that can be used to speed up app load times and responsiveness (#38789)
- Added environment type for sidepanel (#38906)
- Remove full stop on Shield confirmation screen footer (#38928)
- Prevent start adornment from shrinking on small screens (#38929)
- Implement new gas fee modals (#38857)
- Fix backup SRP flow fields flickering on very small screen (#38848)
- Update public address copy in contacts page (#38864)
- Block concurrent RPCs while serving `wallet_requestExecutionPermissions` (#37407)
- Fix shield details icon shrinking on very small screen (#38797)
- mUSD will not be transformed to uppercase (MUSD) now on shield settings page (#38793)
- Add Tron Account Change detection support for multichain Api (#38536)
- Add skeleton loader for dapp Confirmations (#38656)
- Enhanced the UI for the 'Forgot Password Modal' and the wallet import section and create new password in the Forgot Password process (#37727)
- Add justification field; add account name & copy option; improve time display; fix “Unknown” amount (#37768)
- Integrate i18n context for trust signal labels (#38598)
- Update row key colors in Confirmations (#38553)
- Add metrics for shield-rewards integration (#38567)

### Changed

- Update ENS snap protocol display name (#38709)
- Temporarily disable the ability to migrate to split state storage (#39292)

### Fixed

- Fixed gas fees sponsored tooltip message (#39099)
- Improve reference stability for `getMultichainNetworkConfigurationsByChainId` selector (#38766)
- Updated network fee tooltip for gas fees sponsored case (#39021)
- Add account cell gap (#38981)
- Remove duplicated calls to account api v2 (#38841)
- Fixes minor issues relates to locales removed Fox logo and locale dropdown in Onboarding app header (sidepanel view) (#38839)
- Update styling of accounts address popover (#38687)
- Fixes issue when switching networks from the dapp permissions networks button (#39173)
- Network list when switching to hardware wallet (#39080)
- Removed manifest for experimental build (#39070)
- Fix duplicate key import error message (#39006)
- Disable swap submit button while tx alerts are loading (#38975)
- Update SRP flow to display multichain accounts (#39005)
- Fixed redirect bug during onboarding when side panel is already set as default (#39036)
- Snap update dot doesn't take preinstalled snaps into account (#39037)
- Fix `MenuItem` info dot (#39042)
- ToAssetId util should checksum EVM assetIds and support Tron tokens (#38971)
- Tracked `post_transaction_type` in `Shield Entry Modal` event, and tracked `is_basic_functionality_enabled` in `Onboarding Completed` event (#39009)
- Bitcoin explorer name (#38988)
- Switch to side panel menu toggle (#38949)
- Fixed the Spender field in the "Remove permission" screen to display the correct address from the transaction data instead of the signer's address (#38972)
- Updated Shield Subscription Metrics source prop (#38953)
- Render the account name instead of the address for the transaction details (#38959)
- Reduce write volume to reasonable levels (#37060)
- Toast positioning (#38927)
- Update CTA text on Clear Metametrics Data Modal (#38955)
- Fix transaction re-simulation on side panel mode (#38890)
- Show success state when copying address from the view on block explorer modal (#38919)
- Flickering swaps quote timer (#38750)
- Standardized scrollbar styling across the extension for visual consistency (#38874)
- Swap confirmation width in sidepanel (#38915)
- Fix ERC1155 NFT Balance Display showing "NaN" (#38916)
- Fixed an issue where switching back to the native token after automatic gas fee token selection did not trigger the insufficient balance alert (#38714)
- Show fiat value for some tokens in Confirmations (#38902)
- Prepare storage listener for split state storage (#38784)
- Srp details modal header (#38903)
- Incorrect transaction speed up (#38796)
- Updated default privacy settings ui (#38856)
- Fix duplicate shield-entry modal event submissions (#38849)
- Chart history date label when older than current year (#38853)
- Sync extension theme with system/OS theme changes & 'Or' text in Japanese (#38851)
- Add virtualization to NFTs list (#38773)
- Fixed an issue where Blockaid validation was unnecessarily triggered for transfers between internal accounts (#38516)
- Show token charts when adding new network (#38730)
- Fixed an issue with Snap insights styling (#38755)
- Fixed ENS Resolution for selected chain in contacts (#38661)
- Fixed minor display issues with the import token dialog (#38718)
- Fix transaction shield change payment token filter current token (#38702)
- Fixed swap/bridge transaction details page not loading when clicking on a transaction from the activity list (#38686)
- Transaction detail total rendering (#38648)
- Fixes hanging import nft modal on Sepolia/firefox (#38713)
- Fixed an issue where the destination account picker modal could not be closed when bridging to non-EVM chains (#38453)
- Fixed onboarding navigation for SRP backup (#38700)
- Hide fiat in aggregated view when selecting a testnet (#38683)
- Fixed Import NFT modal to require network selection before enabling button (#38669)
- Fixed Blurry Metamask logo in the welcome page (#38623)
- Pending transaction filtering (#38603)
- Updated navigation for asset-detail page (#38559)
- Adds favicon for Firefox expanded view page (#38632)
- Fixed a flicker where the insufficient balance alert appeared before gas-station checks completed (#38306)
- Add fallback image for NFT items (#38605)
- Pr to fix the migration number of 185.ts (#38629)
- Updated Blockaid alerts to only display for `Malicious`, `Warning`, and `Errored` results (#38468)
- Remove auto scroll from network filter modal (#38556)

## [13.13.2]

### Changed

- Bump @metamask/tron-wallet-snap to 1.17.0 (#38986)
- Bump @metamask/keyring-api to 21.3.0 (#39066)
- Bump @metamask/tron-wallet-snap to version 1.19.0 cp-13.13.2 (#39130)
- Update react router to resolve advisory (#39115)

### Fixed

- Fix Tron resources calculation and default value (#39136)

## [13.13.1]

### Fixed

- Extension will automatically restart after updating in Chromium browsers older than v143 that are affected by a bug causing broken MV3 updates (#38867)

## [13.13.0]

### Added

- feat: added metrics for pna25 banner (#38403)
- Adds event tracing for hide token. (#38358)
- Enable tx submission before swap quotes are loaded (#37963)
- Adds shield rewards modal (#38379)
- Sidepanel enabled (#38550)
- Link/claims rewards points from shield subscription (#38489)
- Updated claims navigation and UI (#38380)
- Bumped `@metamask/seedless-onboarding-controller` to v7.1.0 (#38499)
- Add inactive state for shield banner animation asset (#38515)
- Updated `@metamask/shield-controller` to `3.1.0` (#38472)
- Add max values to Tron resources (#38518)
- Update text for shield transaction not covered (#38511)
- Add change payment method from crypto -> crypto / crypto -> card (in paused state only) (#38165)
- Remove smart transaction status page (#38460)
- Estimate rewards points for shield subscription (#38462)
- Design upgrades for Confirmations (#38399)
- Fix amount component to be only accept numeric inputs (#38235)
- Update shield coverage alert icon (#38343)
- Support gasless crosschain swaps with STX and eth_sendBundle (#38325)
- Improve network logo and enable native token logo for Cronos (chain ID 25) (#38311)
- Extend metrics with `transaction_hash` if it's opted in (#38181)
- Introduces metametrics banner (#38112)
- Added the edge case of insufficient balance quotes for gas fees sponsored swap (#38353)
- Added new network client `megaeth-testnet-v2` and removed network client `megaeth-testnet` (#38426)
- Bump assets controllers to v92 (#38359)
- Bump assets controllers to v93 (#38521)
- Refresh gator permissions after revoke state is changed (#38427)
- Advanced permissions are now ordered by startTime (#37858)

### Fixed

- Fixed the migration script for adding MegaETH testnet v2 (#38573)
- Fixed swap transactions not appearing in activity list when Solana account is selected (#38529)
- Layout inconsistencies (#38535)
- Fixed bug where the EVM addresses were not checksummed (#38539)
- Layout inconsistencies - account pages (#38533)
- Fix cannot convert undefined or null to object sentry (#38471)
- Permission page footer background (#38497)
- Removed danger icon from protect wallet modal (#38508)
- Fixed recipient modal overflow when account names are long (#38454)
- Fix scroll issue on network modal (#38439)
- Fixed an issue where `active` in `snap_getClientStatus` would be `undefined` (#38479)
- When Network manager selection is Solana and a new popular network is added, the defi and NFTs tabs are missing (#38419)
- Fix speed estimation to factor chain transacting on rather than selected network (#38342)
- Remove 0x0..dead address from blocker alerts (#38345)
- Improved responsiveness of revoke button in Gator permissions by adding immediate UI feedback (#38184)
- Update recipient placeholder text in send (#38236)
- Account list padding (#38492)

## [13.12.2]

### Fixed

- Increase timeout for UI calls to background from 10s to 16s, potentially preventing UI crash on very slow devices (#38561)
- Improve error message when UI can't retrieve state from background process (#38564)

## [13.12.1]

### Fixed

- Adds bounds to currencyRates (#38591)

## [13.12.0]

### Added

- Add subscription retry button to notify server check when user balance is sufficient (#36847)
- Align shield illustration to bottom in popup mode (#38340)
- Default to BIP-44 UI for account & wallet details (#37984)
- Shield plan save last payment detail everytime user select token (#38314)
- Truncated site name (#38033)
- Updated text and alignment on shield coverage alert modal (#38286)
- Adds UI for handling for api errors on shield plan page (#38090)
- Removed legacy funding card components in preparation for improved empty state experience (#37290)
- Enforces dark mode on the active membership banner (#38204)
- Adds theme-based toggling of the Rive shield icon’s Dark state to switch colors for light/dark modes (#38223)
- Integrated balance empty state for zero-balance accounts on mainnet networks (#37196)
- Shows a site if it has no connection but has permissions granted to it (#36811)
- Confirmations for sidepanel (#38375)
- Show minimum token amount required on payment methods (#38290)
- Adds MegaETH Mainnet to FEATURED_RPCS (#38369)
- Remove sidepanel feature (#38532)

### Fixed

- Optimizes subscription polling (#38378)
- Don't show shield coverage if basic functionality is off (#38351)
- Fix forgot password when basic functionality is turned off (#38344)
- Fix api error show in shield subscription start with card checkout tab close manually (#38308)
- Fixed a bug where swapping from the Mon token page suggested ETH instead of MON when all Popular Networks were enabled (#38349)
  Added missing MONAD (143) and SEI (1329) chain IDs to the
  bridge-controller to ensure correct chain resolution
- Fixed a bug where the tron icon was not showing in the activity list details modal (#38264)
- Fixed balance empty state incorrectly showing when price conversion data is unavailable but tokens are present (#38284)
- Add `signRewardsMessage` method ([#566](https://github.com/MetaMask/snap-bitcoin-wallet/pull/566)) (#38315)
- Show correct balance values in fiat for gas tokens (#38249)
- Added ability to view Gator permissions filtered by specific site origin (#37736)
- Fixed the Lattice hardware wallet flow to reuse cached credentials instead of asking users to reconnect every time (#37781)
- Reverts "refactor: extract confirmation handler" (#38189)
- Custom swap slippage validation allows invalid inputs (#38066)
- Changed minimum received amount to be the token amount (#38150)
- Removed the `isTestEnvironment` checks from all Rive animation–related files (#38110)
- Updated useTheme hook and logo for unlock page (#38002)
- Increase background connection unresponsive timeout (#38322)
- Fix fullscreen swap confirmation (#38446)
- Fix layout inconsistencies (#38416)
- Fix confirmation layout in sidepanel (#38410)
- Fix `manage permission` route (#38485)
- Fixes layout inconsistencies while in fullscreen mode (#38483)
- Fix shield confirmation transaction back handle in popup mode (#38502)
- Fix asset page layout (#38537)
- Fix navigation for the backup srp settings (#38544)

## [13.11.2]

### Fixed

- fix: upgrade bitcoin snap (#38437)

## [13.11.1]

### Fixed

- Fixes a crash when updating Flask (#38382)

## [13.11.0]

### Added

- feat: added metrics for advanced expanded view (#37969)
- Allow add rewards account in swaps flow (#38000)
- Change Omni Network name and logo to Nomina with native currency NOM (#37930)
- Added a new label "no network fee" to gas fees sponsored networks (#36227)
  Added a new label "Paid by MetaMask" to swap quotes for
  gas fees sponsored networks
- Fixed extra scroll on claims-form (#37931)
- Added a dialog when user tries to disconnect from site to also show and revoke permissions granted to the site (#36776)
- Minor UI fixes and updates for shield settings and coverage footer (#37927)
- Fix shield modal scroll font and spacing (#37928)
- Update shield entry modal status only when user has interacted (#37925)
- Added hyperevm network logo and native token Added hyperevm network in additional network list (#37684)
  Update injective logo
- Adds "Daily resources" section to TRX token details (#37894)
- Fixed error handling for social login `MaxKeyChainLengthExceeded` error (#37881)
- Added a new Token Insights modal to enhance token verification accessibility (#37469)
- Added sidepanel icon (#37777)
- Add QrCode View to Rewards onboarding (#37959)
- Show onboarding tour when signing up for rewards (#38052)
- Add animation to shield entry modal (#38001)
- Adds animation to Settings shield banner (#37998)

### Fixed

- Removed Sei from default networks and added QuickNode fallback RPC (#37681)
- Remove all usage of crypto compare (#37884)
- Detect network filter chainId correctly in order to set default Swap src token (#37985)
- Get from address from non evm network (#37937)
- Displays correct native asset and the right amount in the Amount row on the Confirmation page (#37710)
- Center-aligned the image for protect wallet modal (#37968)
- Fixed a bug in Shield Plan where payment method would not reset to card payment when switching to a plan without available (#37965)
  tokens
- Fixed shield entry eligible balance check (#37890)
- Fix shield coverage alert background color remove red background (#37896)
- Multichain site toolip (#37957)
- Fix shield plan default payment method not work first time select (#37935)
- Notification screen back handling (#37921)
- Fixed `Invalid Access Token` error during the rehydrate/create with social login (#37387)
  updated `@metamask/seedless-onboarding-controller` to `v6`.
- Fixed a rare issue where Snaps updating state rapidly would lose data (#37971)
- Updates the logos so they appear consistently as squares (#37932)
- Fixed glitching effect after restarting shield plan (#37904)
- Recipient address overflow (#37813)
- Fix token list hover (#37863)
- Menu icon hover color (#37880)
- Ui issues with short window height (#37876)
- Settings title alignment (#37879)
- Fix token asset sorting (#37900)
- Fix fraction digit display in shield settings billing details for card payment (#37893)
- Fixed deep link page design inconsistencies (#37872)
- Fix error message when trying to import an SRP with an account that is already imported via private key (#37743)
- Change available value text to total fiat value when fiat mode is enabled (#37749)
- Update dapp swap comparison banner UI (#38006)
- Fixes issue with Tron resources not displaying in the details page (#38101)
- Fixes Shield subscription feature to properly handle multichain scenarios where non-EVM accounts (Bitcoin, Solana) are selected (#38155)
- Fixes incorrect balances shown when multiple accounts are tied to different reward subscriptions (#38130)
- Fixes broken uniswap shield middleware unable to find quote because of chainId derivation (#38057)
- Automatically re-sync accounts between Snaps and MetaMask (#37987)
- Prevents any dialogs for multichain wallet Snaps (Solana, Bitcoin, Tron) (#38061)
- Enable metametrics toggle for active shield subscribers (#38176)
- Fixes social login authentication validation in rehydrate (#38170)
- Fixes loading indicators alignment on the deep link page (#38152)
- Fixes wrong Tron balance (#38151)
- Fixes marketing parameters in the shield metrics (#38202)
- Quote request should only be triggered for valid swaps (#38121)
- Fixes send flow for some Tron assets (#38206)
- Fixed an issue where Shield subscription approval amounts were not displayed correctly (#38285)
  for tokens using underscored parameter names in their approval functions.
  Updates the Shield Terms of Use URL to include the privacy notice link.
- Fixes ui regression of removed LegacyLayout wrapper for CONFIRMATION_V_NEXT_ROUTE (#38239)
- Fixes tron quote display issue (#38266)
- Fixes broken rewards deeplink that no does not trigger onboarding or populate referral code (#38164)
- Fixes non-evm account balances not found errors (#38318)

## [13.10.4]

### Fixed

- Signed deep links with empty `sig_params` with extra params as valid (#38142)
- Adds mon as currency to fetch prices (#38261)
- Removes sidepanel from chrome manifest files (#38242)

## [13.10.3]

### Fixed

- Feature flags sidepanel context menu (#38220)

## [13.10.2]

### Fixed

- Fixes entry modal closed error (#38188)

## [13.10.1]

### Fixed

- Prevents token list from fetching balances for all accounts (#38065)
- Fixes dapp-swap comparison fiat rate fetching for native tokens (#37980)
- Fixes dapp-swap fix conversion rate for pol native token (#38102)
- Removes unnecessary extension permission (#38075)
- Fixes missing native token balances in wallet balance (#38126)

## [13.10.0]

### Added

- Updated Shield settings banner ui, copywriting and text colors (#37791)
- Updated texts and notes for shield plan page (#37800)
- Supports tron in the swaps and bridge experience (#37683)
- Show Shield Settings billing account name in full (#37797)
- Add generic Platform Notification support (#37709)
- Introduced sidepanel (#37304)
- Adds shield membership event metrics (#37767)
- Adds new events for shield eligibility and priority support (#37822)
- Updated text on Claims Form top details (#37770)
- Added metrics tracking for the new Subscriptions (#37735)
- Updated error codes for shield rule engine (#37748)
- Adds animation to Shield Entry Modal Illustration (#37686)
- Updated Transaction Shield page UI and added animated icons (#37692)
- Improved initial cross ecosystem connection flows by preselecting all supported chains (EVM + Solana) when connecting through (#37088)
  injected providers
- Updated Shield Entry modal UI and added fullscreen mode (#37594)
- All coverage statuses show a background of a lighter text color (#37580)
  Gray status for not covered shield coverage status
  Icon i info for all shield coverage status alert
  Fix shield coverage status for simple send not showing
  Onlys how shield footer indicator for
  signature/transaction confirmation
- Implement cohort-based gating system for Shield entry modal display (#37651)
- Keep shield transaction claimable after subscription cancelled (#37700)
  navigate back to shield plan if showing cancelled
  subscription and user press renew
- Added gas sponsorship for shield trial subscriptions (#37441)
- Enable automatic updates of preinstalled Snaps (#37610)
- Get required configurations for shield claims process from the backend (#37693)
- Virtualize the Tokens list (#37589)
- Add Shield entry modal to settings page (#37606)
- Added automatic account upgrade support (#37571)
- Added support for Tron (#35984)
- Support ignoring non-evm tokens (#37423)
- Added `@metamask/claims-controller` for shield claims Added Claim Signature Generation (#37597)
- Support importing non-evm tokens (#37501)
- Shield plan copywriting update and removed footer note (#37595)
- Show Priority Tag on Menu > Support when shield subscription is active or paused (#37590)

### Fixed

- Fixed evaluateCohortEligibility call in home page just after the onboarding is completed (#37803)
- Fixed shield coverage alert title for the Signature requests (#37799)
- Fixes shield metrics events wrt to eventSource and cohort props (#37783)
- Permissions screen height (#37812)
- Added missing metrics to import SRP flow (#37567)
- Shows token balance for gas tokens if fiat balance is disabled in settings (#37738)
- Updates confirmations logic for sidepanel (#37778)
- Used feature flag to only show this change when sidepanel flag is enabled for chrome. Updated button on wallet creation (#37782)
  successful page from 'Done' to 'Open wallet'
- Applied the settings theme to modify the background color of the unlock page (#37726)
- Fix subscription default card payment method not saved (#37774)
- Adds a hovered component when the address link is hovered over (#37539)
- Added back hardware wallet device selection on expanded view in the context of sidepanel (#37731)
- Fixed account details menu appearing in dapp connection account selection (#37704)
- Fix design defects and show all native assets regardless of balance in send flow (#37613)
- Fixed backup and sync toggle not persisting user's choice during onboarding (#37578)
- Disable default "Alert" text and the arrow for inline Confirmation alerts (#37542)
- Fixed bridging with qr-based wallets (#37549)
- Validate seedphrase when user paste the data (#37611)
- Fix incorrect token approval amount when change shield plan (#37585)
- Show dest token symbol in HW approval label (#37629)
- Smart transaction send and receive copy (#36229)
- Fixed "Premature close" stream errors in extension context by adding graceful shutdown handlers (#37400)
- Removed deprecated network warnings that were displayed at the bottom of the extension (#37702)
- Use preferred avatar in site tooltip (#37634)
- Filter Tron Energy/Bandwidth assets on token list (#37699)
- Updates Shield Terms of Use URL (#37769)
- Updates Shield confirmation messages (#37829)
- Adds `from` and `to` fields to the send confirmation view (#37906)
- Fixes menu height overflow (#37915)
- Fixes crash when clicking away from swap flow (#37922)
- Fixes styling in `MultichainHoveredAddressRowsList` and `MultichainAggregatedAddressListRow` components (#37792)
- Fixes a bug that was not copying the checksummed address (#37939)
- Updates Predict deeplink handler (#37907)
- Fixes `Open full screen` text (#37916)
- Adds the support link back in unlock page (#37967)

## [13.9.0]

### Added

- Added feature flag support to temporarily hide Monad (and other networks) from the “Add Popular Network” list. (#37532)
- Update bitcoin snap to 1.4.4 (#37537)
- Added claims list and view page (#35800)
- Added `Reset Wallet` feature for social-login unlock to reset the wallet if user encounters unrecoverable errors. (#36223)
- Enabled revocation flow of advance permissions (#37209)
- Updated the unlock wallet flow with animation changes. (#37412)
- Introduce burn/null recipient address blocker alert (#37531)
- Points estimate for swaps/bridges (#37529)
- Updates wallet ready page (#36839)
- Adds MONAD network with bridge & swap support (#37283)
- Changed how DeFi positions are fetch in the client to reduce amount of calls (#37215)
- Implemented the Rive animation setup using the `@rive-app/react-canvas` package and updated the welcome page by (#36113)
  integrating the Rive animation and enhancing the UI
- Fix subscription crypto approval screen loading flicker (#37409)
- Added network and account selector to claims form (#37434)
- Add back button to Settings inner pages (#37486)
- Show rewards balance (#37361)
- Added support for trust signals on spender addresses within Confirmations. (#36431)
- Changed order of assets when their fiat balances are the same (#37457)
- Register subscription and redirect to shield settings after shield crypto approval confirmation (#36748)
- Handle shield deep link link.metamask.io/shield (#37446)
- Handle claims submit backend errors (#37391)
- UI and functionality improvement for file uploader (#37353)
- Enables the bitcoin swaps features (#37587)
- Move "Discover" button to global menu (#37551)
- Upgrade @metamask-permissions-snap from `0.4.1` to `0.5.0` an @metamask/permissions-kernel-snap from `0.4.0` to `0.5.0` (#37534)

### Fixed

- Fixes a bug that makes users see duplicate tokens in search tokens modal when on popular networks. (#37568)
- Fix incorrect shield crypto approval calculation (#37572)
- Fixes styles for the fox icon when selecting future ETH as a gas token (#37577)
- Fixes a bug where when a user no longer owns an NFT it still shows up in the list when clicking Send button from home page. (#37558)
- Verify that network is bridge-enabled before navigating to the Bridge page (#37556)
- Fixed the padding in the transaction simulation details (#37511)
- Sets a default network order for the receiving addresses. (#37467)
- Fix the broken link of Ledger connection toturial. (#37216)
- Updated the error handling for invalid SRP (#37470)
- Fix intermittent stripe checkout succeed subscription not shown (#37453)
- Updated default pair for BTC (#37512)
- Fixed the smart transaction link (#37461)
- Fixed a crash that could occur during wallet initialization when connecting to dapps (#37234)
- Fixed string sanitize for bidirectional Unicode control characters to hide in signature requests (#37056)
- Simulation Details - Displayed "No changes" in a single line (#37464)
- Fix showing ENS recipient if it's typed in the send flow (#37047)
- Use correct href for phishing page proceed anyway button (#36871)
- Token name truncation (#37429)
- Re-add connection indicator to bip44 account cell (#36423)
- Fixed issue where approval changes were sometimes missing in transaction simulations for batch transactions. (#37347)
- Defer UI actions until swap SSE quotes are fully loaded (#37336)
- @metamask/message-signing-snap to version 1.1.4 (#37579)
- Decrease time before activating QuickNode when Infura is degraded or unavailable; decrease time before allowing users to (#37002)
  interact with a custom network following connection issues
- Update default bridge slippage to 2% (#37367)
- Stops reloading of animation once completed (#37581)
- Fixes error saying alIgnoredTokens is undefined (#37660)
- Fixes unexpected error modal shown after user has cancelled the social login in firefox (#37658)
- Fixes infinite spinner shown on send flow when sending very low BTC (#37657)
- Fixed a bug causing advanced permissions requests on mainnet to fail before showing the permission picker (#37675)
- Fixes BTC redeposits not shown in individual asset activity (#37732)
- Automatically creates new account types on wallet unlock (#37762)

## [13.8.0]

### Added

- Bump bitcoin snap version to v1.4.3 (#37023)
- Subscription & shield controller updates (#37371)
- Added account type labels to asset details (#37332)
- Show Need help link together with error on Claims form Transaction hash field (#37297)
- Update payment-method component in shield-subscription page (#37340)
- Added optional prop, `fallbackName` to `name-details` component. (#37299)
  Provide token symbol from shield pricing as a
  `fallbackName` prop in Shield-subscription-approval page.
- Claims form back button redirect to Transaction shield page (#37333)
- Set autofocus false on confirmation alert modals (#37294)
- Added account type tags for bitcoin (#36927)
- Use ArrowDown instead of ArrowRight on shield list buttons (#37292)
- Updated two-tab components to use full-width layout for better visual balance (#37142)
- Sidebar experimental PR (#36564)
- Hide search field on asset picker inside Shield plan (#37193)
- Updated add custom RPC flow (#36640)
- Added support for buying Bitcoin and other non-EVM cryptocurrencies through the MetaMask buy crypto flow (#37146)
- Added chain ID and display backend errors properly (#37174)
- Added copy icon to network addresses in the account header (#37112)
- Updated UI and copywriting on Shield Plan Confirm page (#37159)
- Updated pay with crypto copywriting (#37110)

### Fixed

- Updates add account button text to `Add account` (#37288)
- Fixes `Background connection unresponsive` issues caused by the UI attempting to load before the background process has (#36729)
  begun initializing.
- Updated smart account terminology in the UI from "Enable smart contract account" to "Use smart account" (#37235)
- Transaction shield covered button show modal (#37225)
- Update broken onekey tutorial link. (#37217)
- Added popular networks (Arbitrum, BSC, Optimism, Polygon, Sei, and Base) by default for all users, filtered to only (#37172)
  include networks supported by accounts API v4
- Fixed a bug causing the setting showNativeTokenAsMainBalance to not display native user balance when ON. (#37233)
- Enables storing EIP-7715 permissions granted by the user (#37158)
- Reduce excess re-renders (#37293)
- Aligned the Import Wallet UI in the 'Add Wallet' flow with the existing 'Import SRP' onboarding design for consistency (#37207)
- Fixed shield subscription trial days value inconsistency (#37295)
- Removed scroll state for MetaMetric UI when opening it on small-screen devices. (#37220)
- Fixed address security alerts to be properly cached per network, preventing incorrect security warnings when switching between (#36708)
  chains
- Fix wrong link on BTC asset details (#37180)
- Added modal overlay for onboarding modal (#37206)
- Fixed delay checking if token is already imported inside import tokens modal. (#37116)
- Fix BTC activity is not shown on asset details (#37170)
- Fixed Solana and Bitcoin icons not showing in the details page (#37065)
- Fixed pre-emptive phishing page redirect on Google search results. (#37029)
- Normalize basePath trailing slash in getRelativeLocationForNestedRoutes (#37161)
- Fixed an issue where some avatars would be out of sync (#37173)
- Fix the manual refresh and token detection (#37130)
- Fixes subscription-polling when shield feature is disabled (#37476)
- Fixes network nicknames for popular networks (#37477)
- Fixes historical prices chart ranges for non-evm assets (#37505)
- Fixes issue where we're failing to log swap comparisons in some scenarios (#37496)
- Fixes token image and symbol in confirmation for EVM transactions when nonEVM network is selected at wallet view (#37491)
- Fixes a bug where tokenId for NFT was not being sent correctly in send flow (#37555)

## [13.7.0]

### Added

- Fix Transaction Shield membership banner on light mode (#37162)
- Cached last used subscription payment method (& token), so that user won't need to re-select on navigations. (#37144)
- Return tx hashes asap from the submitBatch hook (#37113)
- Show wallet name in bridge quote recipient field (#37083)
- Adds Billing Start Date in shield-subscription confirmation screen. (#37103)
- Handle crypto approval in shield settings update payment method (#37057)
- Update shield-controller to `v0.4.0`. (#37071)
- Use SSE to stream swap quotes (#36481)
- Adds network and native token logos for Injective network. (#36923)
- Add `auxiliaryFunds` + `requiredAssets` support defined under [ERC-7682](https://eips.ethereum.org/EIPS/eip-7682) (#36061)
- Add bitcoin ff to main build (#36940)
- Improves user experience in permission confirmation dialogs. (#36490)
- Adapted the payload of request `signRewardsMessage` for improved performance (#36921)
  (https://github.com/MetaMask/snap-solana-wallet/pull/554)
  Improved speed when looking up the state for accounts
  by id (https://github.com/MetaMask/snap-solana-wallet/pull/550)
  Fixed a serialization issue causing the snap to try
  rendering bigints
  (https://github.com/MetaMask/snap-solana-wallet/pull/551)
  Fixed incorrect token icon URL building
  (https://github.com/MetaMask/snap-solana-wallet/pull/548)
  Fixed the send flow to support token account recipients
  (https://github.com/MetaMask/snap-solana-wallet/pull/547)
- Enables watch only accounts on experimental builds (#37051)

### Fixed

- Shield subscription default payment method crypto if available (#37101)
- Fix a bug when multiple confirmation exist but navigation fails to when approving (#36990)
- Fix coverage status not showing (#37097)
- Fix recipient icon when recipient is ENS domain (#37043)
- Fixed a bug where the wallet would not prompt the user for unlock and would silently drop `personal_sign` requests when the wallet was locked and the user was opted into MetaMetrics (#36963)
- Prevent unresponsive UI in the case where the user has more than 64MB of state; the trade off is that we now allow state size to increase until the memory the browser has allotted for the extension process runs out (and crashes) (#35308)
- Fixed missing `Bearer` in the shield-gateway proxy Authorization Header. (#36985)
- Remove unnecessary callback and dependencies (#36974)
- Fixed a bug that was causing the token list to show "No conversion rate available" once the user connects to testnet from a dapp (#36685)
- Improves gator permissions page loading performance with cache-first strategy. (#36833)
- Removes extra transactions call to improve performance (#36968)
- Prevents quick reconnection when websocket connection is misbehaving (#37118)
- Fixes the incorrect USDC address for SEI (#37221)
- Only triggers onActive and onInactive Snap lifecycle hooks when client is unlocked (#37222)
- Fixes a bug where the Authentication API was called infinitely in useCarouselManagement (#37334)

## [13.6.0]

### Added

- Integrated Backend WebSocket Service and Account Activity Service for real-time balance updates (feature-flagged) (#36819)
- Added Bitcoin provider feature flag support for runtime control via addBitcoinAccount flag (#36676)
- Adds network logo and native token logo for Plasma Mainnet network (#36456)
- Show skeleton loader when loading status for Shield Coverage (#36888)
- Added support for the Irish (Gaeilge) language (#36088)
- Added user's eligibility check for shield subscription Added an option to submit user subscription event from (#36835)
  the shield entry modal
- Added support for Hourly, Bi-Weekly (14 days), Monthly (30 days), and Yearly (365 days) duration periods. (#36706)
- Added shield subscription error toasts (#36718)
- Create add funds modal (#36592)
- Added new toast component (#36408)
- Add file upload component (#35779)
- Auto turn on some settings when shield is active (#36343)
- Bitcoin v1.3.0 release. (#36753)
- Integrated Shield Entry Modal with SubscriptionController (#36588)
  Upgraded SubscriptionController to `v1.0.0`.
  Added `ShieldSubscriptionContext` to watch subscription
  status
- Added snap accounts link and account watcher option to multichain account list (#36717)
- Added new label to BTC assets in the Tokens tab (#36574)
- Added Bitcoin network support for Bridge functionality (#35597)
- Enable BIP44 Bitcoin accounts (#36510)
- Make token detail chart % change when changing time frames and hovering (#36664)
- Add claims submission form (#35790)
- Show user account instead of payer address in transaction shield (#36610)
  fix translation date for crypto insufficient funding
- Adds hide and pin options to account item menu (#37012)

### Fixed

- Fixed a bug that was causing the same token to be added twice from search (#36727)
- Improve perceived performance after importing a new SRP (#36882)
- Empty select rpc modal (#36876)
- Replace eye icon with a hover interaction to hide balances (#36543)
- Fixed a bug causing users to still see tokens with zero balance when the setting "hideTokensWithZeroBalance" is enabled. (#36821)
- Add changes to enable Snap accounts link to stable (#36770)
- Fixed a bug that caused ENS content hashes not to resolve properly (#36812)
- Correct transaction shield coverage text style (#36810)
- Fixed `ShieldController.init` in `SubscriptionController:stateChange` event listener, fixed `SubscriptionController` polling, refactor `useUserSubscription` hook usage (#36779)
- Use template for dollar amount on locale (#36741)
- Update notifications enabled by default feature flag to control rollout (#36724)
- Increase our security posture by locking down `cross_origin_opener_policy` to `same-origin-allow-popups` openers only. (#36500)
- Show correct available token amount in shield subscription plan (#36494)
- Design team’s review have been implemented (#36523)
- Helps with ongoing performance regressions when using Solana (#36613)
- Fixes a bug where first permitting accounts via the EVM provider would cause all requests to the Solana Wallet Standard provider to fail with an `The requested account and/or method has not been authorized by the user.` error until the user fully revoked dapp permissions and then permitted accounts using the Solana Wallet Standard provider first. (#36434)
- Patched ShieldController to `v0.3.2`. (#36809)
- Fixes positioning issues for dropdowns, tooltips, and popovers (#36967)
- Renders missing network row in transaction confirmations (#37048)
- Adds address pattern matching to accounts list search (#37005)
- Migrates user's existing pinned and hidden state to multichain account designs (#37017)
- Tweaks messaging for degraded and unavailable networks (#37082)
- When adding a network the selectedNetworkClientId was not being updated and many of our components still depend on it (#37062)
- Ensures same toast avatar icon is displayed for the same account when switching to a different account that isn't connected (#37124)

## [13.5.0]

### Added

- Added "Learn More" link to private key list warning banner (#36531)
- Added privacy mode feature for multichain accounts (#36524)
- Add updates to the multichain introduction modal (#36508)
- Add UI loading states for backup & sync (#36348)
- Notify users on home screen via banner when the selected RPC endpoint for an enabled network is degraded or unavailable, (#36259)
  allowing endpoint to be quickly substituted
- Added a new feature for saving multichain account name on Enter key press (#36454)
- Updated pin extension ui (#36159)
- Updated the headers for the Reveal SRP Password page, Review SRP, and Confirm SRP pages (#36420)
- While loading tokens and balances on home screen, remove initial UI-blocking "connecting" spinner and display skeleton (#36045)
  loaders instead
- Added alerts to warn users when incoming tokens in a transaction are flagged as malicious or suspicious (#36258)
- Updated the MetaMetrics UI (#36163)
- Added support for token scanning and cleared outdated URL scan cache (#35964)
- Added swap button to activity tab empty state (#36319)
- Updated the Import SRP UI (#36158)
- Updated Login Modal UI (#36303)
- Updated create-password form UI (#36154)
- Adds dynamic fee information to the swaps quote card (#36106)
- Changed selected multichain account cell UI from a checkmark to a bar (#36367)
- Updated alert system UI in Confirmations (#35761)
- Fixes for Metamask Transaction Shield (#36284)
- Presents a Permission confirmation view when a decoded permission exists on signTypedData metadata. Flask only. (#36054)
- Subscription check out URL open new tab (#36161)
- Changed the wallet details page title to include " / Accounts" suffix (#36307)
- Adds EIP-7715 Readable Permissions to MetaMask flask, allowing dapps to call `wallet_requestExecutionPermissions` (#36230)
- Pre-fill Swap tokens with default BIP-44 pairs from remote config (#36209)
- Added Hyperliquid referral approval confirmation (#34999)
- Add Priority tag to support in global menu if user subscribed (#35951)
- Updates the Defi tab empty state with improved design (#36101)
- Added a No MM Fee badge for relevant tokens in the bridge experience. (#36103)
- Used the extensionReturnTxHashAsap param from remoteFeatureFlags for Smart Transactions (#36240)
- Updated NFT tab empty state with improved design (#36134)
- Added megaeth mainnet support (#36116)
- Updated Activity tab empty state with improved design and theme-aware illustrations (#36138)
- Added educational modal for Multichain Accounts feature introduction (#35907)
- Adds MetaMask USD as a default toToken on Linea and Ethereum (#36100)
- Added HEMI network (#36143)
- Downgrade alert severity on account selected from warning to info (#35722)
- Show account group name for Snaps when multichain accounts feature flag is enabled (#35577)
- Add support for gasless 7702 swaps (#35300)
- Subscription payment options integration (#35929)
- Add xdc network (#35805)
- Added Shield plan page (#35350)
- Added UI for showing subscription error states (#35874)
- Encourage users to update to a new version of the extension if a deeplink can be verified, but is not found (#35714)
- Add account syncing support for multichain accounts (#35299)
- Removed metametrics consent screen for social logins in chromium browsers (#35583)
- Add multichain account networks subtitle (#35862)
- Added support for Monad discover button (#36389)
- Use loading indicator when approving an add network (#36403)
- Enables Solana Devnet support (#36024)

### Changed

- Removed `secure-your-wallet` page and updated `backup-seed-phrase` pages (#36152)
- Remove blockie-identicon and the 'blo' dependency (#36429)
- Remove extra add network modal (#36309)
- Changed account selector copy to read x network address(es) (#36293)
- Updated the native ticker for Hemi (#36218)
- Simplified network names for better readability (#35734)
- Swap indicator in hardware wallet confirmation page (#35776)
- Updated IoTeX network and IoTeX token logos (SVG) to the latest branding. (#35720)
- Updated announcement banner's design. (#35858)

### Fixed

- Swap dest network should match src until user changes it (#36438)
- Fixes a bug where a confirmation was showing up during solana account creation (error) (#36540)
- Fixed the carousel flickering issue after all cards are closed. (#36533)
- Update alert messages for address and token trust signals (#36517)
- Only enables Solana Devnet when running on flask (#36520)
- Updated token quantity formatting (#36511)
- Update text in import srp success toast (#36458)
- Refactor send assets list fiat and token formatting (#36489)
- Fix requesting additional wallet namespace request when there is an existing permission (#36459)
- Added Account API support for fetching account balances with improved performance and reliability for multi-account users (#36493)
- Fixed an issue where adding a popular network via dapp/extension would incorrectly switch the network even when “All (#36497)
  popular networks” was selected
- Fix network dropdown from showing current network (#36422)
- Adjust styling on the Send Review screen (#36418)
- Fixed SRP Import (#36491)
- Fixed account balance display issue where only one account showed balance initially in account lists (#36451)
- Align avatar in the site cell with the account list in account connect (#36392)
- Use formatters for market cap (#36444)
- Fixed DApp permissions page header to show "Edit Accounts" instead of "Connect with MetaMask" (#36421)
- Fix solana connection after connecting with an evm account (#36242)
- Fixed UI behavior for address copy action (#36424)
- Fix clearProductTour return type (#36428)
- Fixed unwanted Solana Snap accounts appearing when BIP-44 multichain accounts feature is disabled (#36234)
- Fixed headers UI inconsistencies for permission connect pages (#36412)
- Fixed bug that caused Solana assets to open the wrong block explorer (#36394)
- Updated hover state bugs in the header and popover styling (#36383)
- Fixed memoisation issue when switching network via a dapp (#35624)
- Fixed the `AddressQRModal` component from breaking due to incorrect usage of the translation function (#36396)
- Fix padding around the edit icon in the `MultichainAccountsConnectPage` (#36399)
- Include accountAddress in swap tx submission params and show bridge activity list items for all accounts in (#36321)
  accountGroup
- Refactored network manager to use the `NetworkEnablementController` from core instead of a local controller (#36150)
- Fixed a bug that was causing a stray 0 to render on quotes page (#36368)
- Update spacing but for account addresses (#36388)
- Remove top padding for multichain pages (#36235)
- Fixed account menu layout issues that caused multiple scroll bars and E2E test failures (#36260)
- Missing SOL balance in Swap page (#36316)
- Fixed a bug that was preventing Solana historical prices from showing (#36301)
- Fixes account switching for solana dapps. (#36168)
- Always show Swap as CTA button text (#36252)
- Implemented "Remove account" for relevant accounts in the account group details page (#36286)
- Fixed a bug that was showing reveal private key for non-entropy based accounts (#36300)
- Fixes existing EVM permissions removed when a Solana Wallet Standard connection is rejected (#36283)
- Fixed a bug that was preventing to show block explorer button for some networks (#36272)
- Fix site cell connected account / network text (#36280)
- Fix connection indicator for non-evm related dapps (#36065)
- Remove double loading indicator in the dapp connection flow (#36226)
- Display account group name in SIWE (#36225)
- Fixes the tab alignment in bip44 dapp connection (#36265)
- Removes extra scroll bar during account connect when there are multiple accounts (#36268)
- Update edit account button copy (#36269)
- Fixed text truncation for very long account group names (#36233)
- Remove double loading state in permission page button (#35887)
- Removed warnings when adding HyperEVM as a custom network (#35609)
- Fix connect now modal to support bip44 accounts (#36064)
- Clicking back arrow on confirmation header should cancel transaction (#36077)
- Align label margin on Snap UI form elements (#35794)
- Display of network and token icon in confirmation header for native tokens other than ETH (#36062)
- Fixed activity tab layout to show network selector above banner in empty state (#36136)
- Fix total supply displayed value (#35959)
- In send flow cancel button on confirmation page should go back to send page (#36053)
- Display correct avatar icons (#36020)
- Fixed retrieve `advancedGasFee` using the transaction’s `chainId` instead of the global network (#36110)
- Send broken for native assets when triggered from asset detail page (#36038)
- Issue with Snaps UI inputs of type number on Firefox (#36074)
- Amount component related fixes in new send implementation (#36030)
- Restore previous swap quote params when popup is reopened (#35958)
- Fix display bip 44 edit account flow when choosing accounts (#35865)
- Minor UI details fixes in import SRP and global menu (#36004)
- Fix the style of the account picker for pre-BIP44 wallet screen (#35932)
- Fix language selector z-index update (#35950)
- Fixed a bug where switching accounts could leave users on an unavailable network; the app now falls back to a popular network (#35841)
  available in the new account group
- Fix balance display in multichain dapp connection flow (#35866)
- Unset Solana txAlert when quote refreshes to prevent inaccurate user warnings (#35777)
- Updated petnames to use account group name (#35835)
- Show checkbox in edit account page. (#35868)
- Fixes issues where the old send flow is shown on fullscreen when the new send flow is launched in the popup (#36310)
- Adds `Manage Institutional Wallet` back to the new `Add wallet` modal (#36345)
- Fixes account API chain ID configuration to use dynamic feature flag values instead of stale initialization values, and display balances properly for flagged networks (#36587)
- Fixes issue where an error appeared when opening solana tokens (#36612)
- Fixes issue that was causing incorrect quotes for mUSD to be displayed (#36580)
- Fixes multi-srp account syncs on account list menu (#36582)
- Removes routes that open the legacy swaps UI (#36638)
- Adds new translations (#35249)
- Adds Infura Base network configuration to all users' network settings (#36675)
- Fixes issue in which any network selected showed Solana activity (#36773)
- Improves token tabs performance (#36642)
- Ensures all Solana tokens are listed on the swap page, when Solana is selected as the source chain for the swap (#36830)
- Hides recipient modal if there is a matching account in the selected bridge destination network (#36829)
- Fixes issue with non-evm network assets not showing on first install unless the user changed networks manually (#36755)
- Ensures smart transaction post confirmation page is displayed, whatever the network (#36843)
- Fixes unexpected naming of some accounts after upgrading to multichain accounts (#36826)
- Fixes issue where trust signal was no longer displayed on dapp connection page (#36895)
- Fixes issue where the block number returned by the EVM provider would get stuck and fail to update in certain scenarios (#36869)
- Improves performance by only fetching Solana balances of the selected account group (#36715)
- Fixes issue in which multichain transaction history was showing incorrect chain information (#36645)
- Fixes multiple small issues related to the new send implementation (#36831)
- Fixes issue where the account icon changes at different steps of the send flow while it shall remain the same (#36877)
- Fixes issue with the DaPP permissions icon showing wrong network for Solana only DaPP (#36881)

## [13.4.3]

### Fixed

- Adds path-based blocking for URLs (#36634)

## [13.4.2]

### Fixed

- Fixes ci pipeline issue preventing production build creation (#36624)

## [13.4.1]

### Fixed

- Fixes the issue where new Trezor hardware wallet users are unable to connect (#36425)
- Fixes issue with polycon not being set as default for existing users (#36553)
- Fixes intermittent connection and signing errors with Lattice1 hardware wallets by improving message validation (#36306)

## [13.4.0]

### Added

- feat: adds verified trust signal to dapp connection page (#35760)
- feat: hides bridge recipient picker until there is an active bridge quote (#35821)
- feat: implements bridge destination account picker modal (#35819)
- feat: unifies evm and non-evm activity lists for BIP-44 (#35740)
- feat: renders a new account icon feature tour (#35670)
- feat: adds mask icons option (#35502)
- feat: adds version segmentation for carousel and in-app announcement notifications (#35820)
- feat: optimizes image used for metamask shield settings (#35829)
- feat: redesigns unified swaps quote card (#35778)
- feat: adds rename account feature for multichain accounts (#35741)
- feat: adds view to reveal account group private keys (#35719)
- feat: adds support for the network selector in BIP-44 account groups (#35579)
- feat: implements recipient validation and resolutions for Solana and EVM accounts (#35744)
- feat: enables account groups in dapp connection flow (#35513)
- feat: removes `getting started` page, `terms of use` and adds footer for `terms of use` in login (#35555)
- feat: adds initial smart account page routing for multichain accounts (#35665)
- feat: shows connected network icon (#35657)
- feat: adds support to Solana tokens with multiplier (#35695)
- feat: adds search functionality to the multichain account list (#35616)
- feat: adds QR code modal for sharing account addresses (#35454)
- feat: adds Acala/Karura logo, updates bufferMultiplier (#33547)
- feat: improves how balance is fetched for various tokens in new send flow (#35640)
- feat: adds tooltip for url trust signal badges (#35459)
- feat: adds perp push notification translations (#35621)
- feat: runs alignment mechanism at the appropriate time so that user's multichain accounts contain all the necessary internal accounts when user wants to use them (#35190)
- feat: removes `network is busy` alert (#34827)
- feat: adds `Add Wallet` button to account list page that opens modal with import options (#35536)
- feat: adds `Settings > Transaction Shield` UI (#35352)
- feat: adds SRP backup process to multichain account details (#35518)
- feat: adds dedicated `Add Wallet` page for private key import with proper routing (#35543)
- feat: adds MetaMask shield entry point modal (#35347)
- feat: adds designs for amount input (#35510)
- feat: adds max button to amount page (#35474)
- feat: adds metametrics toggle and delete metametrics data button in default settings (#36275)

### Fixed

- fix: adds UI adjustments for multichain accounts features (#35839)
- fix: fixes a bug with opening multiple block explorer URLs from multichain QR code modal (#35822)
- fix: adds token detail name to destination account picker (#35810)
- fix: updates the native currency for FRAX network to FRAX (#35784)
- fix: fixes error in Solana assets when toggling fiat mode (#35827)
- fix: fixes in amount input about min decimals supported by the asset (#35808)
- fix: fixes multichain account menu by hiding pin and hide features that are not implemented (#35812)
- fix: adds minor UI and functionality adjustments to the multichain account details (#35818)
- fix: ensures long dapp urls don't overflow on dapp connection flow (#35715)
- fix: only shows account list badge for accounts that are connected and active (#35803)
- fix: fixes account picker alignment under multichain accounts feature flag (#35807)
- fix: displays custom networks when bip 44 is enabled (#35798)
- fix: fixes multichain accounts UI for search bar, account details page and wallet details page (#35793)
- fix: prevents lengthy spinner on load when selected network is slow to respond (#35516)
- fix: notifies client when native SOL balance reaches zero (#35739)
- fix: fixes issues related to fiat mode toggling on amount page (#35725)
- fix: clears edit status after close edit network dialog (#35519)
- fix: fixes sending NFT tokens in new send implementation (#35702)
- fix: stops showing USDC instead of SOL when a bridge is created from SOL to ETH (#35668)
- fix: stops showing truncated origin on the dapp connection page (#35443)
- fix: uses new send implementation for native SOL token (#35644)
- Fix: displays Solana Bridge transactions with correct label and details (#35539)
- fix: adds fallback mechanism to better handle batch transactions (#34019)
- fix: improves max mode implementation on new send flow (#35611)
- fix: fixes minor bugs related to address list (#35592)
- fix: fixes a bug that was causing the current network for dapps without permitted accounts to change unnecessarily (#35559)
- fix: fixes source for multichain account names in account picker (#35478)
- fix: plans 966 enhance ledger not supported error (#35291)
- fix: fixes a bug causing ENS lookups to fail after certain network switches (#35430)
- fix: removes metametrics consent page for social logins in chromium browsers (#35939)
- fix: migrates remaining identicons from legacy circle-form to new square-form (#35892)
- fix: renames maskicons to polycons (#35955)
- fix: prevents network manager icon from being updated when switching networks from dapp permissions modal (#35946)
- fix: fixes marketing opt-out toggle in settings (#35938)
- fix: increases our security posture by locking down cross_origin_opener_policy to same-origin openers only (#35922)
- fix: fixes issue with ens name resolutions, where resolution is only visible momentarily (#35847)
- fix: migrates remaining identicons in the activity tab (#36000)
- fix: fixes oauth login in experimental builds (#36140)
- fix: fixes crash when closing a full nft image (#36162)
- fix: ensures settings network manager correctly adds network (#36156)
- fix: adds a 15-minute cache expiration for address security alert (#36169)
- fix: migrates remaining identicons on notifications (#36210)
- fix: ensure metametrics page isn't shown when not expected (#36086)
- fix: prevent automatic creation of missing evm and Solana accounts when basic functionality toggle is off (#36135)
- fix: disables marketing toggle if user does not participate in metametrics (#36063)
- fix: fixes issue where simulations results are shown with wrong decimals on some networks (#36346)

## [13.3.2]

### Fixed

- fix: fixes ci pipeline issue preventing production build creation (#36291)

## [13.3.1]

### Fixed

- fix: improves Solana account synchronization and WebSocket subscriptions (#36129)
- fix: adds multichain asset prices polling to ensure Solana chart always displays up-to-date price data (#36175)
- fix: adds support for signing transactions where the fee payer differs from the user's account (#36251)

## [13.3.0]

### Added

- feat: improve new send flow, by merging amount and recipient pages, and by adding the possibility to navigate back to the page when needed (#35416)
- feat: improve new send flow, by adding Solana compatibility (#35361)
- feat: improve new send flow, by adding amount fiat conversion and validation functions (#35346)
- feat: improve new send flow, by adding header component on send page (#35326)
- feat: improve new send flow, by displaying balance on amount page (#35246)
- feat: improve new send flow, by making it possible to submit a transaction (#35188)
- feat: improve new send flow, by making it possible to pass asset over to send page in url parameters (#35115)
- feat: improve new send flow, by creating basic pages and navigation (#35106)
- feat: improve new send flow, by setting up name resolution, including on non-evm networks (#35113)
- feat: initialize the new send flow behind a feature flag (#35104)
- feat: add a new page to display multichain account details (#35298)
- feat: improve dapp connection UX when the wallet is locked (#35122)
- feat: introduce address scanning for simple send transactions (#34978)
- feat: add new multichain account popup menu (#35064)
- feat: add checkbox for emitting error report to Sentry when restarting MetaMask from error page (#35619)

### Changed

- update: display the number of account group instead of addresses for a connected dapp (#35427)
- update: improve multichain address list by filtering out test networks and refining layout (#35380)
- update: batch RPC requests for native and ERC20 tokens into a single request to reduce the total number of RPC calls and improve performance (#35283)
- update: replace portfolio.metamask.io links with app.metamask.io (#35221)
- update: upgraded @metamask/design-system-react to v0.3.1 for improved security and React 17 compatibility (#35271)
- update: deprecate carousel slides (#35109)

### Fixed

- fix: solve some security vulnerabilities caused by out of date dependencies (#34364)
- fix: resolve visual bug when very long URLs get displayed on the MetaMask warning page (#35179)
- fix: avoid race condition where the password is being changed while the wallet is locked (#35022)
- fix: resolve issue where error is shown in the console although user successfully authenticated with Apple login (#35414)
- fix: fix long account name rendering (#35343)
- fix: properly clear all text boxes when user presses `clear` on the `import SRP` page (#33364)
- fix: handle situation where transactions on some networks don't show up when more than one network is selected within the activity tab (#35231)
- fix: fix issue when `too many metrics requests` error is shown in the console when a permit request is submitted (#35203)
- fix: handle cases where incorrect nonce value is displayed in the transaction details from last confirmation page when a tx comes from a dapp and have a miss-matched network context (#35204)
- fix: properly emit transaction lifecycle events even when smart transaction toggle is on (#35196)
- fix: fix the flickering issue with the batch transaction alert that occurs when there are no simulations but the unused approval alert is triggered (#35019)
- fix: automatically switch the chain, even when an approval is being displayed on page, and don't cancel pending confirmations while doing so (#35107)
- fix: fall back to selected internalAccount if selected account group has no account matching specified scope (#35630)
- fix: fixes issue in the send flow where sender's identicon is not a circle shape (#35711)
- fix: fixes an issue with first-time interaction alerts displaying on verified contract addresses (#35331)

## [13.2.3]

### Fixed

- fix: fixes bridging on https://portfolio.metamask.io (#35755)

## [13.2.2]

### Fixed

- fix: fixes issue related to `Routes` component that was leading the app to occasionally crash and force reinstall for some users (#35587)

## [13.2.1]

### Fixed

- fix: update the Solana snap to latest version (#35642)

## [13.2.0]

### Added

- feat: enable Linea for Smart Transactions (#35117)
- feat: add discover button for Solana network in the network list (#34498)
- feat: add account switching functionality for the multichain accounts (#34989)
- feat: allow offline unlock for social login users (#34996)
- feat: add price impact information and alert when above a certain threshold (#34951)
- feat: add new page for displaying multichain accounts (#34836)
- feat: add message to loading screen when loading is taking an abnormally long time (#34530)
- feat: add 'Scan QR code and download the Mobile app' page on onboarding flow (#34825)
- feat: hide 'Remove imported account' button for social login, as it's not yet supported (#34895)
- feat: add Frax network and token logos (#34986)
- feat: add support for non-evm deep links (#35228)
- feat: automatically switch to the last used solana account when opening swap/buy deep link with SOL token set as query parameter (#35390)
- feat: update network selector to manage selecting a single network or all popular networks (#35264)
- feat: unblock gas station for Base network and more accurate `alternateGasFee` capability (#34733)

### Changed

- update: disable transaction resubmission (#35028)
- update: update `SEI` network's name from `Sei Network` to `Sei Mainnet` (#34930)
- update: reduce bundle size to improve performance (#34690)
- update: removed the `socialLoginEmail` from the state-logs export (settings -> advanced -> download state-logs), instead of masking the value (#35170)

### Fixed

- fix: ensure text doesn't go beyond component boundaries when user is prompted to add a network (#34824)
- fix: skip metametrics screen if user already chose an option (#35036)
- fix: disable the hover state when SnapUISelector is disabled (#34964)
- fix: hide 'Estimated changes have changed' alert from wallet initiated transactions (#34782)
- fix: remove console error displayed when wallet is locked before transaction is confirmed (#34406)
- fix: remove misleading console warning (#34816)
- fix: use a static list of words for blurred SRP to prevent any potential possibility of a 'blur reversal attack' (#34288)
- fix: fixes incorrect balances displayed on swap page, due to race condition when balances are set before URL params are applied (#35008)
- fix: fixes ui not loading in old browsers due to use `Promise.withResolvers` (#35175)
- fix: ensure that changing the global network should doesn't affect the dapp connected active network (#35432)
- fix: show error when background is unresponsive after update due to Chromium bug (#35332)
- fix: remove automatic gas updates during swap and bridge transaction submission to preserve quoted gas parameters (#35455)
- fix: add the ability to temporarily hide carrousel to ensure a smoother experience (#35447)
- fix: fixes issue where the petnames system attempts to resolve EIP-155 names for Solana accounts (#35477)
- fix: ensure the dapp-connected network switches to a permitted network when the current dapp-connected network permission is revoked via the dapp popover modal (#35487)

## [13.1.2]

### Fixed

- fix: fixes a performance issue by closing all Solana WebSocket connections whenever the client becomes inactive (#35359)
- fix: fixes a performance issue by only opening Solana WebSocket connections if client is active (#35392)

## [13.1.1]

### Fixed

- fix: remove the Solana new feature modal from the onboarding flow (#34988)
- fix: hide swap fee info line if quote does not include a MetaMask fee (#35278)

## [13.1.0]

### Added

- feat: inform users using social login when their password got updated in another instance of the wallet (#34757)
- feat: use websockets instead of polling to automatically update Solana transactions and token balances (#34620)
- feat: enable notifications by default for users (#34693)
- feat: show general startup error messages to users instead of the loading screen indefinitely (#34305)
- feat: configure slippage applied to delegation caveats when enforced simulations is enabled (#33924)
- feat: Add buttons to test error capture (#34386)

### Changed

- update: more seamless and user-friendly experience for users interacting with Trezor devices (#33834)
- update: adopt fixed spacing between the account avatar and its details rows (#34689)
- update: polish welcome page copywriting and styles (#34621)
- update: update srp lock image and remove 'follow us on X' button in onboarding flow (#34619)
- update: use swaps label for the unified swaps/bridge page (#34467)
- update: change default label of bridge originated txs to 'swap' or 'bridge' based on source and destination chain (#34476)
- update: change background color of loading screen to match rest of application's background color (#34346)
- update: change background color of initial popup screen to match latest designs (#34347)
- update: remove loading spinner shown when creating an ethereum account (#34374)
- update: reduce bundle size to improve application performance (#34694)
- update: change the way accounts are grouped on the account list page (#34631)
- update: update logo of sei network (#34634)
- update: reduce contentscript size to improve application performance (#34688)
- update: translate 'Select account' label on account selector (#34657)
- update: adopt fixed toggle spacing on advanced settings page (#34536)
- update: change discover link to redirect to token explorer page instead of dapp explorer page on the Portfolio (#34580)
- update: improve performance of address formatting/validation (#34152)
- update: update colors to stay current with the latest MetaMask design system standards (#34384)
- update: update `form-data` to address advisory (#34480)

### Fixed

- fix: hide bridge button on testnet for unified ui (#34700)
- fix: display multichain accounts in the right order on account list (#34756)
- fix: stop showing all enabled networks when an additional network permission request is prompted by a dapp (#34651)
- fix: handle potential state corruption issue during Solana accountChanged flow (#34643)
- fix: stop redirecting back to the login screen upon page refresh for users with social login already completed (#34716)
- fix: redirect user to the change password form when change password fails (#34722)
- fix: show correct subtitle and redirect on view explorer (#34723)
- fix: display right copy + translations for NetworkIndicator text (#34648)
- fix: use only USD values in simulation metrics, rather than selected currency (#34645)
- fix: hold insufficient balance alert until simulation is completed (#33932)
- fix: prevent 'Request cannot be constructed from a URL that includes credentials' error when using RPC endpoints with embedded credentials (#34278)
- fix: fix token auto-detection feature (#34647)
- fix: remove all gas validation from legacy send flow, to support gas station and defer to transaction confirmation (#34646)
- fix: ensure Solana source token is properly displayed for solana -> evm bridges (#34521)
- fix: fix an issue where signature requests with object-type data could fail by normalizing the data before parsing (#34054)
- fix: set max limit of block gas used for gas estimation to 10M, which is required to fix ERC20 send issue on MegaETH Testnet (#34398)
- fix: ensures we are scanning the same value origin that is actually displayed to users in the confirmation screen (#34459)
- fix: inform user when tx simulation results in ResultWithNegativeLamports errors, as for some providers, like Debridge, it's the only way to detect whether quotes will succeed (#34477)
- fix: ensure 'view on explorer' button displayed below address qr code on the receive page redirects to the right explorer (#34377)
- fix: update address qr code navigation to prevent infinite loop of navigation (#34381)
- fix: reduce occurrences of Ledger timeout errors (#34574)
- fix: fix issue where network is always Mainnet when switching to a Bitcoin testnet account (#34286)
- fix: eliminate 'MetaMask extension not found' error logged in the console when connecting to some dapps on Chrome (#34783)
- fix: improve default slippage values for swaps and bridges to reduce transaction failures, now using 0.5% for Solana swaps, stablecoin pairs, and bridges, while using 2% for other EVM token swaps (#34821)
- fix: move password change operations to the background script, to ensure they can continue even when the wallet/browser window closes (#34852)
- fix: make the slippage editable and visible in the quote card to reduce the risk of submitting transactions with unintended slippage (#34916)
- fix: trigger Solana UI refreshes only when the client is active and the UI is open, to enhance performance and fix Solana asset removal logic (#34887)
- fix: handle the case where the refresh token changes during onboarding (e.g. cubist) (#35053)
- fix: handle issue with Firefox's private browsing mode that was causing the extension to fail during initialization (#35040)
- fix: show effective gas fees instead of max gas fees when displaying swap quotes (#35038)
- fix: prevent undesired dapp selected network change when enabled network check boxes are clicked (#35126)
- fix: ensures that sensitive items are removed from the state logs, which are downloadable from advanced settings page (#35003)
- fix: ensures that user's email is removed from the state logs, which are downloadable from advanced settings page (#35119)

## [13.0.1]

### Fixed

- fix: invalid refresh token error thrown when wallet was locked before some background requests completed (#34961)
- fix: bridging to Solana without a Solana account failing on legacy extensions (#34943)
- fix: polling rate being set to 1 minute instead of 10 minutes (#34883)

## [13.0.0]

### Added

- feat: prefill token in unified swaps experience (#34038)
- feat: 2.13 seedlessonboardingcontroller 2.2.0 update (#34240)
- feat(INFRA-2772): add failure notifications for nightly build failures (#34345)
- feat: 2.7 segment onboarding (#33553)
- feat: bump smart-transactions-controller to ^17.0.0 (#34321)
- feat: 2.6 sentry onboarding (#33441)
- feat: set default theme to dark (#34274)
- feat: add multichainaddressrow component with stories and tests (#34328)
- feat: add metametrics to backup and sync modal (#34332)
- feat: 2.10 handle private key sync restore and sync srp (#34311)
- feat: add metamask mobile slide and modal (#33673)
- feat(INFRA-2772): update release workflow to include version bump to main (#34304)
- feat: separate `development` and `qa (dist)` enviroments for social login (#34313)
- feat: update copywriting on import private key for social login user (#34315)
- feat: add trust signals to confirminforowurl w/ alerts (#33974)
- feat: enable dapp scanning (#33775)
- feat: dapp scanning enabled on transactions and signatures (#33829)
- feat: pass discovered accounts data to the metrics event (#33927)
- feat: release networkmanager & remove network picker (#33459)
- feat: add 7702 to new accounts details (#34008)
- feat: implement tailwind css and design system libraries in the extension (#30170)
- feat: 2.9 update seedlessonboardingcontroller to v2 (incl. keyring key backup instead of password) (#34027)
- feat: add support to access the private key from account details (#34030)
- feat: enable apple login (#34072)
- feat: add support for show srp from accounts details (#34026)
- feat: pre-fills Swap amount, src token and dest tokens based on deep-link query parameters (#34259)
- feat: enable SeedlessOnboarding (#34429)
- feat: update fee label when gas is include in swap rate (#34146)
- feat: integrate phishing controller actions into NFT messengers (#34216)
- feat: add loader for onboarding unlock (#34518)

### Changed

- update: change homepage button colors and header styling (#34209)
- update: remove unified swaps legacy and portfolio fallbacks (#34290)
- update: change ui's background communications to use a single notification listener instead of two (#33211)
- update: change the Password Sync checks and optimize the Wallet Unlock operation for the Social Login flow (#34436)
- update: replaced Reset Wallet button with Use a different method to Login in the Onboarding unlock page (#34505)
- update: change unlock pages error message for too many attempts and time format (#34577)
- update: remove the Use a different login method button from Unlock page if user is not on social-login flow (#34618)
- update: rename Profile sync request from /api/v2/profile/metametrics to /api/v2/profile/lineage (#34735)
- update: update or add support links on password form, password change modal, import account modal, abd srp quiz modal (#34718)
- update: add Cubist to the list of supported institutional wallet (#34761)

### Fixed

- fix: align asset page buttons and fix homepage scrolling (#34342)
- fix: password form terms social and srp (#34350)
- fix: show contacts for all chains (#34307)
- fix: add toast and remove focus state (#34356)
- fix: set fixed height on pin-extension carousel slides (#34351)
- fix: fix token details percentage (#34354)
- fix: multi srp sync loading remove (#34226)
- fix: hide import nft button on trx history list (#34340)
- fix: display testnets for development mode (#34308)
- fix: remove switch network toast (#34252)
- fix: ellipses on long label names in destination acct picker (#34309)
- fix: ensure network deselect update the underlying network controller to an enable network (#34248)
- fix: update the multichain wallet header in the account list (#34325)
- fix: change navigation to history.goback (#34245)
- fix: move onclick handlers for base account details to the row level (#34243)
- fix: ensure networkordercontroller isn't reset when extension is reload (#34320)
- fix: ledger error import new accounts (#34242)
- fix: overwrite eth token logo (#34224)
- fix: hide nested transaction tag when only 1 transaction is present (#34000)
- fix: skip first-time interaction alert for first-party contracts (#34001)
- fix: use aggregate balance for srp list item balance (#34215)
- fix: localize message for networkmanager (#34263)
- fix: render add account button only for hd wallets (#34247)
- fix: remove live network requests from seedless onboarding e2e tests (#34265)
- fix: add changes to multichain accounts ui (#34190)
- fix: show avatar account on all screens except header (#34273)
- fix: fix select a contact during the Send flow does not clear when switching networks and send flow shows Select network (#34234)
- fix: add performance tracing to UserStorage syncing features to improve monitoring and debugging capabilities (#34032)
- fix: change from use `value` param to `amount` for swaps/bridge (#34035)
- fix: address namedisplay component to show full address display name (#34188)
- fix: prevent fetch invalid bridge quotes when dest address is not define cp-12.23.0 (#34115)
- fix: solana onboarding from connect page (#34187)
- fix: ui fixes in upgrade account page (#34084)
- fix: show network manager if network not reach (#34197)
- fix: account list agg balance (#34179)
- fix: add warning message for ledger connection issues on firefox cp-12.23.0 (#33915)
- fix: network form (#34070)
- fix: use transaction request network chainid for ppom validation (#34175)
- fix: fix aggregate balances (#34134)
- fix: deselect network should not call setactive network (#34116)
- fix: ignore ld flag when hide snap confirmation page cp-12.23.0 (#34151)
- fix: make flask experimental area full page (#34167)
- fix: do not show backup reminder/notification when use social account (#34142)
- fix: remove back button on wallet already exist and wallet not found pages (#34130)
- fix: defi positions polling fix (#34023)
- fix: read issingleswapbridgebuttonenabled flag to show unified swaps cp-12.23.0 (#34153)
- fix: feature flag enable networks on transaction history filter (#34149)
- fix: ensure extension version has change when browser's onupdate event is fire (#34144)
- fix: open `visitsupportdataconsentmodal` when `globalmenu` "support" button is click (#33658)
- fix: adjust spacing between account divider account (#34129)
- fix: add scenario for send flow fields validation for btc (#34113)
- fix: replace reveal srp modal with reveal srp page cp-12.23.0 (#34013)
- fix: bitcoin account synchronization when no history (#34053)
- fix: change the copy in the unified swaps flow asset picker to be more intuitive (#34365)
- fix: reset parsed search params after setting quote request inputs (#34389)
- fix: allow users to login with apple accounts (#34391)
- fix: use button for quiz words instead of text-field (#34280)
- fix: handle recovery ratelimit error (#34397)
- fix: show solana connection status in dapp view (#34375)
- fix: check password outdated before import private key for social log in user (#34400)
- fix: handle keyring remove when import srp seedless error (#34403)
- fix: validate if metametrics is done before redirecting to page on social (#34438)
- fix: update reset wallet content for seedless accounts (#34466)
- fix: ensure networks are enabled when performing swap/bridge (#34376)
- fix: set swap src chain based on selected asset cp-13.0.0 (#34385)
- fix: copywriting and minor ui styles on Unlock page and creation page (#34511)
- fix: capitalize social login type (Apple, Google) and remove double scroll on settings - srp list (#34514)
- fix: properly revert keyring password and encryption key on password change rollback (#34520)
- fix: add vault expiry info modal for old password recovery scenarios (#34118)
- fix: prevent password field error text from dimming when field is disabled (#34545)
- fix: prevent incorrect onboarding navigation on browser back/refresh actions in social login flow (#34541)
- fix: prevent background password sync checks from affecting UI state (#34534)
- fix: prevent password field error text from dimming when field is disabled (#34564)
- fix: handle RecoveryError at unlock when password is outdated (#34571)
- fix: defer network manager selection logic to prevent blocking toggles (#34450)
- fix: correctly displayed price for native tokens on token details page after enabling a network(#34565)
- fix: allow editing non-evm accounts name (#34552)
- fix: ensure NetworkOrderController fallbacks to ethereum if all enabled networks removed (#34460)
- fix: fix incorrect redirection when clicking back multiple times from metametrics page (#34576)
- fix: reset app warning upon SeedlessOnboarding actions success (#34595)
- fix: add button with hover effect on creation page and fix copywriting for Login with Social (#34598)
- fix: reset prefilled dest token when reopening Swap page (#34485)
- fix: set the correct error thrown when the user unlocks wallet with the old password (#34599)
- fix: enable multiple networks when added via dapp (#34507)
- fix: update address QR code navigation to prevent infinite loop of navigation (#34679)
- fix: ensure user to login when seedless password is changed while user waiting for password submit rate limit (#34632)
- fix: fix issue with PUMP token not appearing on asset picker (#34358)
- fix: prevent asset reset to native on Send/Swap when navigating from token details (#34625)
- fix: prevent where some old wallet data being wrongly kept (on the account list) after resetting the wallet (#34697)
- fix: update smart contract account toggle components to remove flickering and inconsistent state (#34664)
- fix: add logic to revert state for smart contract account toggle if there is a blockchain state mismatch (#34745)

## [12.23.1]

### Fixed

- fix: ensure "Update extension to the latest version" button in the update prompt work in browser-action popup (#34372)

## [12.23.0]

### Added

- feat: gasIncluded swaps cp-12-23.0 (#33988)
- feat: unskipeed send flow Solana tests (#34036)
- feat: add e2e tests for Ledger personal sign functionality (#34002)
- feat: 2.5 password-change syncing across multiple devices (#33415)
- feat(wallet-details): adds option to add account from wallet details (#33959)
- feat: Add remove action to account details page (#34024)
- feat: add ledger e2e tests for ERC20 deployment (#33898)
- feat: 2.3 sync multiple SRPs using social login (#33386)
- feat: Show < 0.01 when gas cost is really small (#33966)
- feat: 2.8 login error modals (#33612)
- feat: reveal srp list improvements (#34004)
- feat: retrieve outgoing transaction history (#33782)
- feat: 2.2 change password and security settings (#33385)
- feat: account details pages w/o 7702 (#33964)
- feat: allow multiple provider connections (#33746)
- feat: 2.4 reset wallet for social login flow (#33397)
- feat: 2.1 social login with UI (#33379)
- feat: removes bridge button when unified is enabled (#33970)
- feat: update show all SRP to use p instead of input (#33950)
- feat: Network Manager (disabled) (#33941)
- feat: Add new warning modal for removing accounts (#33962)
- feat: import srp hide show all cp-12.22.0 (#33949)
- feat: reveal srp use div cp-12.22.0 (#33948)
- feat: Add tracing for the smart transactions controller (#33926)
- feat: add wallet details page and update routing (#33837)
- feat: add wallet property to base account details (#33906)
- feat: display EVM swap txs in unified tx components (#33858)
- feat: 2.0 added `OAuthService` for social logins (#33378)
- feat: poll incoming transactions only when viewing transaction list (#33783)
- feat: srp backup reminder (#33750)
- feat: Prompt the user to switch all accounts on all networks to SCA (#33744)
- feat: hide accounts (#33790)
- feat: Add account selection to upgrade account splash page (#33698)
- feat: add native token logo for Soneium mainnet (#33839)
- feat: change to handle batched nested transactions as regular transaction (#33804)
- feat: add ledger sign typed v4 e2e tests (#33832)
- feat: pin account inside wallet (#33761)
- feat: swap transaction scanning and alerts (#33786)
- feat: add search bar (#33752)
- feat: add 7702 toggles (#33530)
- feat: Improve how we display detailed of approve function in nested transaction (#33609)
- feat: add `SEI` mainnet network support (#32027)
- feat: enable Arbitrum for smart transactions (#33864)
- feat: add the network and token logos for Omni and XRPL networks (#34005)
- feat: add logos for Abstract network (#33838)
- feat: validate same origin domain for signIn for Solana (#33982)

### Changed

- Update: the button component to be monochromatic (#33847)
- Update: design tokens v8: font family change CentraNo1 to Geist and new background colors (#33764)
- Update: update message when there is no DeFi positions wording (#34229)
- Update welcome screen buttons to use Button DS component (#34230)
- Set confirm srp quiz word to readonly (#34225)

### Fixed

- fix: solve when private key import field to always be in error state (#34050)
- fix: regression of lanchdarkly flag key (#34045)
- fix: solve `Error: Ledger: Unknown error while signing transaction` (#33581)
- fix: bitcoin account type (#34021)
- fix: hides bridge button on non-native asset page if unified is enabled (#34044)
- fix: adds label for unified swap token approvals (#34034)
- fix: prevent infinite render in `WalletDetails` (#34016)
- fix: update follow us on twitter to x (#33990)
- fix: srp words are glitching when toggling show/hide all (#33991)
- fix: tiny-secp256k1 audit (#33995)
- fix: first address interaction alert when trust signal is verified (#33961)
- fix: bridge token address gets copied when Max button is clicked (#33965)
- fix: clicking normal buttons auto submit form (#33979)
- fix: changes in send call validations when batch confirmation is treated as regular send transaction (#33887)
- fix: srp backup navigation and quiz cp-12.22.0 (#33922)
- fix: Prevent cronjob state from getting out of sync (#33923)
- fix: bump @metamask/multichain-api-client to 0.6.4 to handle multichain api not responding on page load (#33904)
- fix: grammar on activity tab (#31287)
- fix: Prevent `DeFiPositionsController` from polling while UI is closed (#33921)
- fix: Created new migration to remove disabledUpgradeAccountByChain from preferences controller state as old migration had error (#33830)
- fix: hides fromtoken from the totokenpicker (#33857)
- fix: scroll to bottom not being triggered on some devices (#33888)
- fix: Change tooltip position on network indicator (#33880)
- fix: Add logic to remove all account labels when needed (#33868)
- fix: fix how different approval types are displayed for batched confirmations (#33809)
- fix: fix pbkdf2 yarn audit (#33863)
- fix: Add missing hooks to `wallet_addEthereumChain` (#33821)
- fix: resubscribe notifications v2 on app startup. (#33805)
- fix: z-index of app header (#33133)
- fix: back srp reveal accessibility and refresh issue (#33807)
- fix: prioritize Contentful banners over hardcoded ones (#33816)
- fix: Using sorting by timestamp for EVM transactions also cp-12.21.0 (#33826)
- fix: Initialize NetworkController completely so it can report errors to Sentry (#33607)
- fix: replace "Remind" with "remind" in deep link locale messages (#33780)
- fix: prevent swapping between native assets (#34257)
- fix: disconnect of EVM scopes when removing Solana permissions while being connected with Wallet Standard (#34281)
- fix: resume metametrics if not set yet when closing/opening app during onboarding (#34177)
- fix: handle if srp length pasted is not equal to defined srp lengths (#34183)
- fix: bridge tx detail layout fix (#33860)
- fix: Solana single-chain swap failure event not firing on src-chain (#33811)
- fix: max button was shown on native assets incorrectly causing invalid quotes (#34293)
- fix: migrate BSC network RPC from bsc-dataseed.binance.org to bsc infura (#33997)

## [12.22.3]

### Fixed

- fix: resolve infinite loading on spending cap when selected chain differs from dapp (#34355)
- fix: prevent frequent writes while the wallet UI is closed (#34413, #34465, #34506, #34473, #34474)

## [12.22.2]

### Fixed

- Fix crash on older browsers (#34255)

## [12.22.1]

### Fixed

- Display sent amounts from the active swap quote when showing approval warnings to prevent parsing non-numerical inputs (#34156)

## [12.22.0]

### Added

- New onboarding flow (#33704 and others)
- Added basic functionality banner in the carousel (#33095)
- New Multichain Accounts List Menu (#33657)
- Deep links feature (#33663 and others)
- Indicate enforced simulations are active through alternate copy and icon (#33699)
- Added trust signal indicators to the address petname component (#33670)
- Added Berachain, ApeChain and EDU Chain (#33587)
- Do not run trust signals middleware if the user has disabled security alert (#33747)
- Scan the dapp url for malicious behavior when eth_requestAccounts is called (#33627)
- Sync address book contacts (#32632)
- Hooks to enforce simulated balance changes in the future (#33531)
- Display amount of nested transaction in a batch confirmation (#33558)
- Onboard new users with Smart Account opted in by default (#33548)
- Enables Backup & Sync for all users through a migration (#33551)
- Return in wallet_getCapabilities of gasless is supported for an account (#33533)
- Added MultichainAccountTree component (#33647)
- Added support for unified UI (swapping and bridging on a singular page) (#33487)
- Added a base account details component (#33277)
- Added a selector for building new multichain accounts menu (#33606)
- Added provisional Ocap Kernel integration (#33545)
- Integrated the enabledNetworks state from the NetworkOrderController (#33478)
- Empowered the UI to display trust signals for the verifyingContract (#33573)
- Added multi-SRP EVM Account Syncing (#32951)
- Added option to hide SRP pill from account list item (#33544)
- Detect an updated Extension available and prompt for restart (#33381)
- Migration to remove permissions for deleted networks (#33484)
- Added Katana network logo (#33008)
- Bitcoin integration improvements (#33402)
- Added support for remote mode on activity list (#33157)
- Discover bitcoin accounts from SRP import (#33124)
- Prioritize Contentful slides to the start of the banner (#33271)
- Add the MultiTokenPeriod caveat to the send allowance delegation (#33155)
- Allow users to selectively enable specific networks while disabling others (#33114)
- Use the new afterAdd hook to update the transaction when remote mode is available (#33115)

### Changed

- Updated OP logo (#33399)
- Updated connection background and fixed design nits (#33100)
- Adapt the styles of the price chart loading and empty states (#33139)
- Removed snap confirmation page from Swap/Bridge page (#33778)
- Form text field margin and helptext (#33710)
- Updated the NetworkController to enable Base network by default (#33448)

### Fixed

- Update link to MetaMask CLA (#30940)
- Fixed a case where non-unique words in confirm seed phrase would break the SRP quiz (#33781)
- Display "Switch back" instead of "Switch" for smart accounts (#33724)
- Fixed `clipboardRead` permission request in Firefox (#33701)
- Set non-EVM networks to the bottom of the network list unless they are sorted by the user (#33644)
- Fixed migration 165 for the cronjob controller in the case where the previous state doesn't have an events property (#33652)
- Fixes a copy address issue (#33588)
- Fixed "Terms of Use"'s `Approve` button enablement on screens with sub-pixel scaling/scrolling (#33605)
- Remove bitcoin preferences migration (#33554)
- Allow all Bitcoin account types (#33516)
- Fixed performance and memory leak issues in the bridge amount input field and asset picker components (#33507)
- Fixed race condition in send flow validation for token balance check (#33172)
- Fixed max Solana bridge amount based on minimum balance for rent exemption v2 (#33353)
- Disabled non EVM networks on locked screen (#33481)
- Set Solana slippage to 'Auto' in the UI to match with the dynamic slippage that is set by default (#33254)
- Gracefully end sub-stream on port disconnect to prevent Premature close error (#33470)
- Fixed infinite loader in account modal due to not being able to load 7702 network information (#33472)
- Fixed migration for users who do not have tokenListController state (#33439)
- Fixed "max" option in send flow for L2 networks (#33171)
- Carousel slide improved validation for zero balance (#33243)
- Updated the UI to only display the $ symbol and amount after the token quantity has been entered (#33242)
- Fixed case of swapping from USDC on Solana via asset page (#33097)
- Open import SRP button in the existing popup instead of a new window (#33219)
- Provide fallback symbols for missing Solana images (#33206)
- Hide total fiat value when any approval simulation have "unlimited" approvals (#33168)
- Populate gas and gasPrice in requests to security alerts API and PPOMController (#33180)
- When displaying permit signature values as Unlimited, verify against the threshold after applying token decimals (#33194)
- Hide the backup srp reminders for first party snap accounts created from an imported SRP (#33047)
- Support upgrade on accounts imported from private key (#33170)
- Switch account option should not be available for hardware wallet account (#33569)
- Prompt for automated vault recovery from internal vault backup if corruption is detected (#32006)
- Improve useSnapAssetDisplay performance (#33138)

## [12.20.1]

### Changed

- This changelog was split off with 12.22.0
- All older changes can be found in [docs/CHANGELOG_older.md](https://github.com/MetaMask/metamask-extension/blob/main/docs/CHANGELOG_older.md)

[Unreleased]: https://github.com/MetaMask/metamask-extension/compare/v13.61.1...HEAD
[13.61.1]: https://github.com/MetaMask/metamask-extension/compare/v13.61.0...v13.61.1
[13.61.0]: https://github.com/MetaMask/metamask-extension/compare/v13.60.0...v13.61.0
[13.60.0]: https://github.com/MetaMask/metamask-extension/compare/v13.59.0...v13.60.0
[13.59.0]: https://github.com/MetaMask/metamask-extension/compare/v13.58.0...v13.59.0
[13.58.0]: https://github.com/MetaMask/metamask-extension/compare/v13.57.0...v13.58.0
[13.57.0]: https://github.com/MetaMask/metamask-extension/compare/v13.56.0...v13.57.0
[13.56.0]: https://github.com/MetaMask/metamask-extension/compare/v13.55.0...v13.56.0
[13.55.0]: https://github.com/MetaMask/metamask-extension/compare/v13.54.0...v13.55.0
[13.54.0]: https://github.com/MetaMask/metamask-extension/compare/v13.53.0...v13.54.0
[13.53.0]: https://github.com/MetaMask/metamask-extension/compare/v13.52.0...v13.53.0
[13.52.0]: https://github.com/MetaMask/metamask-extension/compare/v13.51.0...v13.52.0
[13.51.0]: https://github.com/MetaMask/metamask-extension/compare/v13.50.0...v13.51.0
[13.50.0]: https://github.com/MetaMask/metamask-extension/compare/v13.49.0...v13.50.0
[13.49.0]: https://github.com/MetaMask/metamask-extension/compare/v13.48.0...v13.49.0
[13.48.0]: https://github.com/MetaMask/metamask-extension/compare/v13.47.1...v13.48.0
[13.47.1]: https://github.com/MetaMask/metamask-extension/compare/v13.47.0...v13.47.1
[13.47.0]: https://github.com/MetaMask/metamask-extension/compare/v13.46.1...v13.47.0
[13.46.1]: https://github.com/MetaMask/metamask-extension/compare/v13.46.0...v13.46.1
[13.46.0]: https://github.com/MetaMask/metamask-extension/compare/v13.45.1...v13.46.0
[13.45.1]: https://github.com/MetaMask/metamask-extension/compare/v13.45.0...v13.45.1
[13.45.0]: https://github.com/MetaMask/metamask-extension/compare/v13.44.0...v13.45.0
[13.44.0]: https://github.com/MetaMask/metamask-extension/compare/v13.43.0...v13.44.0
[13.43.0]: https://github.com/MetaMask/metamask-extension/compare/v13.42.0...v13.43.0
[13.42.0]: https://github.com/MetaMask/metamask-extension/compare/v13.41.0...v13.42.0
[13.41.0]: https://github.com/MetaMask/metamask-extension/compare/v13.40.0...v13.41.0
[13.40.0]: https://github.com/MetaMask/metamask-extension/compare/v13.39.2...v13.40.0
[13.39.2]: https://github.com/MetaMask/metamask-extension/compare/v13.39.1...v13.39.2
[13.39.1]: https://github.com/MetaMask/metamask-extension/compare/v13.39.0...v13.39.1
[13.39.0]: https://github.com/MetaMask/metamask-extension/compare/v13.38.2...v13.39.0
[13.38.2]: https://github.com/MetaMask/metamask-extension/compare/v13.38.1...v13.38.2
[13.38.1]: https://github.com/MetaMask/metamask-extension/compare/v13.38.0...v13.38.1
[13.38.0]: https://github.com/MetaMask/metamask-extension/compare/v13.37.0...v13.38.0
[13.37.0]: https://github.com/MetaMask/metamask-extension/compare/v13.36.0...v13.37.0
[13.36.0]: https://github.com/MetaMask/metamask-extension/compare/v13.35.1...v13.36.0
[13.35.1]: https://github.com/MetaMask/metamask-extension/compare/v13.35.0...v13.35.1
[13.35.0]: https://github.com/MetaMask/metamask-extension/compare/v13.34.1...v13.35.0
[13.34.1]: https://github.com/MetaMask/metamask-extension/compare/v13.34.0...v13.34.1
[13.34.0]: https://github.com/MetaMask/metamask-extension/compare/v13.33.0...v13.34.0
[13.33.0]: https://github.com/MetaMask/metamask-extension/compare/v13.32.1...v13.33.0
[13.32.1]: https://github.com/MetaMask/metamask-extension/compare/v13.32.0...v13.32.1
[13.32.0]: https://github.com/MetaMask/metamask-extension/compare/v13.31.0...v13.32.0
[13.31.0]: https://github.com/MetaMask/metamask-extension/compare/v13.30.0...v13.31.0
[13.30.0]: https://github.com/MetaMask/metamask-extension/compare/v13.29.0...v13.30.0
[13.29.0]: https://github.com/MetaMask/metamask-extension/compare/v13.28.0...v13.29.0
[13.28.0]: https://github.com/MetaMask/metamask-extension/compare/v13.27.0...v13.28.0
[13.27.0]: https://github.com/MetaMask/metamask-extension/compare/v13.26.0...v13.27.0
[13.26.0]: https://github.com/MetaMask/metamask-extension/compare/v13.25.0...v13.26.0
[13.25.0]: https://github.com/MetaMask/metamask-extension/compare/v13.24.0...v13.25.0
[13.24.0]: https://github.com/MetaMask/metamask-extension/compare/v13.23.0...v13.24.0
[13.23.0]: https://github.com/MetaMask/metamask-extension/compare/v13.22.0...v13.23.0
[13.22.0]: https://github.com/MetaMask/metamask-extension/compare/v13.21.0...v13.22.0
[13.21.0]: https://github.com/MetaMask/metamask-extension/compare/v13.20.1...v13.21.0
[13.20.1]: https://github.com/MetaMask/metamask-extension/compare/v13.20.0...v13.20.1
[13.20.0]: https://github.com/MetaMask/metamask-extension/compare/v13.19.0...v13.20.0
[13.19.0]: https://github.com/MetaMask/metamask-extension/compare/v13.18.1...v13.19.0
[13.18.1]: https://github.com/MetaMask/metamask-extension/compare/v13.18.0...v13.18.1
[13.18.0]: https://github.com/MetaMask/metamask-extension/compare/v13.17.0...v13.18.0
[13.17.0]: https://github.com/MetaMask/metamask-extension/compare/v13.16.4...v13.17.0
[13.16.4]: https://github.com/MetaMask/metamask-extension/compare/v13.16.3...v13.16.4
[13.16.3]: https://github.com/MetaMask/metamask-extension/compare/v13.16.2...v13.16.3
[13.16.2]: https://github.com/MetaMask/metamask-extension/compare/v13.16.1...v13.16.2
[13.16.1]: https://github.com/MetaMask/metamask-extension/compare/v13.16.0...v13.16.1
[13.16.0]: https://github.com/MetaMask/metamask-extension/compare/v13.15.0...v13.16.0
[13.15.0]: https://github.com/MetaMask/metamask-extension/compare/v13.14.2...v13.15.0
[13.14.2]: https://github.com/MetaMask/metamask-extension/compare/v13.14.1...v13.14.2
[13.14.1]: https://github.com/MetaMask/metamask-extension/compare/v13.14.0...v13.14.1
[13.14.0]: https://github.com/MetaMask/metamask-extension/compare/v13.13.2...v13.14.0
[13.13.2]: https://github.com/MetaMask/metamask-extension/compare/v13.13.1...v13.13.2
[13.13.1]: https://github.com/MetaMask/metamask-extension/compare/v13.13.0...v13.13.1
[13.13.0]: https://github.com/MetaMask/metamask-extension/compare/v13.12.2...v13.13.0
[13.12.2]: https://github.com/MetaMask/metamask-extension/compare/v13.12.1...v13.12.2
[13.12.1]: https://github.com/MetaMask/metamask-extension/compare/v13.12.0...v13.12.1
[13.12.0]: https://github.com/MetaMask/metamask-extension/compare/v13.11.2...v13.12.0
[13.11.2]: https://github.com/MetaMask/metamask-extension/compare/v13.11.1...v13.11.2
[13.11.1]: https://github.com/MetaMask/metamask-extension/compare/v13.11.0...v13.11.1
[13.11.0]: https://github.com/MetaMask/metamask-extension/compare/v13.10.4...v13.11.0
[13.10.4]: https://github.com/MetaMask/metamask-extension/compare/v13.10.3...v13.10.4
[13.10.3]: https://github.com/MetaMask/metamask-extension/compare/v13.10.2...v13.10.3
[13.10.2]: https://github.com/MetaMask/metamask-extension/compare/v13.10.1...v13.10.2
[13.10.1]: https://github.com/MetaMask/metamask-extension/compare/v13.10.0...v13.10.1
[13.10.0]: https://github.com/MetaMask/metamask-extension/compare/v13.9.0...v13.10.0
[13.9.0]: https://github.com/MetaMask/metamask-extension/compare/v13.8.0...v13.9.0
[13.8.0]: https://github.com/MetaMask/metamask-extension/compare/v13.7.0...v13.8.0
[13.7.0]: https://github.com/MetaMask/metamask-extension/compare/v13.6.0...v13.7.0
[13.6.0]: https://github.com/MetaMask/metamask-extension/compare/v13.5.0...v13.6.0
[13.5.0]: https://github.com/MetaMask/metamask-extension/compare/v13.4.3...v13.5.0
[13.4.3]: https://github.com/MetaMask/metamask-extension/compare/v13.4.2...v13.4.3
[13.4.2]: https://github.com/MetaMask/metamask-extension/compare/v13.4.1...v13.4.2
[13.4.1]: https://github.com/MetaMask/metamask-extension/compare/v13.4.0...v13.4.1
[13.4.0]: https://github.com/MetaMask/metamask-extension/compare/v13.3.2...v13.4.0
[13.3.2]: https://github.com/MetaMask/metamask-extension/compare/v13.3.1...v13.3.2
[13.3.1]: https://github.com/MetaMask/metamask-extension/compare/v13.3.0...v13.3.1
[13.3.0]: https://github.com/MetaMask/metamask-extension/compare/v13.2.3...v13.3.0
[13.2.3]: https://github.com/MetaMask/metamask-extension/compare/v13.2.2...v13.2.3
[13.2.2]: https://github.com/MetaMask/metamask-extension/compare/v13.2.1...v13.2.2
[13.2.1]: https://github.com/MetaMask/metamask-extension/compare/v13.2.0...v13.2.1
[13.2.0]: https://github.com/MetaMask/metamask-extension/compare/v13.1.2...v13.2.0
[13.1.2]: https://github.com/MetaMask/metamask-extension/compare/v13.1.1...v13.1.2
[13.1.1]: https://github.com/MetaMask/metamask-extension/compare/v13.1.0...v13.1.1
[13.1.0]: https://github.com/MetaMask/metamask-extension/compare/v13.0.1...v13.1.0
[13.0.1]: https://github.com/MetaMask/metamask-extension/compare/v13.0.0...v13.0.1
[13.0.0]: https://github.com/MetaMask/metamask-extension/compare/v12.23.1...v13.0.0
[12.23.1]: https://github.com/MetaMask/metamask-extension/compare/v12.23.0...v12.23.1
[12.23.0]: https://github.com/MetaMask/metamask-extension/compare/v12.22.3...v12.23.0
[12.22.3]: https://github.com/MetaMask/metamask-extension/compare/v12.22.2...v12.22.3
[12.22.2]: https://github.com/MetaMask/metamask-extension/compare/v12.22.1...v12.22.2
[12.22.1]: https://github.com/MetaMask/metamask-extension/compare/v12.22.0...v12.22.1
[12.22.0]: https://github.com/MetaMask/metamask-extension/compare/v12.20.1...v12.22.0
[12.20.1]: https://github.com/MetaMask/metamask-extension/releases/tag/v12.20.1
