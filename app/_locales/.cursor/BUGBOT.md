<!--
Condensed from MetaMask/skills (content-guidelines base + metamask-extension overlay,
@metamask/skills@^0.6.0, source snapshot 442b252). That skill stays the source of truth;
update this file when its confirmed rules change.
Keep it link-free: Bugbot loads every linked file into its rules budget.
-->

# Content guidelines review rules (`app/_locales/`)

Review rules for user-facing English copy in `app/_locales/en/messages.json` (Chrome i18n
entries `{ "key": { "message": "...", "description"?: "..." } }` with `$1`, `$2`
placeholders). Skip other `app/_locales/*/messages.json` files (Crowdin-owned, including
`en_GB`), developer-only or debug strings (debug tabs, developer confirmation buttons),
and non-locale files (covered by root `.cursor/BUGBOT.md`). Flag only issues in `message`
strings this PR adds or modifies, and judge the string a person sees, not the key or
translator `description`.

## Grammar, articles, and sentence structure

- Write natural, grammatically complete English. Flag telegraphic phrasing that drops
  required articles ("a", "an", "the") in descriptions, body copy, and list items
  (for example, "Get physical item shipped to you" -> "Get a physical item shipped to
  you."; "List your item on secondary marketplace" -> "List your item on a secondary
  marketplace.").
- Use active voice and natural contractions ("We’re", "can’t", "couldn’t").
- Point of view: the user's things are **your** (never "my"), MetaMask is **we / our**
  (never I/me/my). First person is allowed only in a consent checkbox ("I understand
  that…").
- Do not write "(s)" for singular/plural; use separate singular and plural strings.
- Do not put `\n` inside a string, and do not split one sentence across multiple locale
  keys.
- American English spelling ("canceled", "authorizes"). Two words for the verb, one for
  the noun ("log in"/"login", "set up"/"setup", "back up"/"backup", "opt in"/"opt-in").
  "lockup"/"lockups" is one word.

## Punctuation

- **Curly apostrophes and quotes:** Use curly apostrophes (`’`) and curly quotes (`“ ”`)
  in UI strings, not straight `'` or `"` (for example, `couldn’t`, not `couldn't`).
- **Periods (full stops):** End every full sentence in body text, descriptions, list-item
  sentences, error messages, toasts, and tooltips with a period, even when it is a single
  sentence. When a string has multiple sentences, end every sentence with a period. Do not
  put a period on fragments, short statuses ("Order placed"), headers, titles, labels,
  buttons, menu items, tabs, tags, placeholders, or "Learn more".
- **Exclamation points:** Only for major celebrations (finishing onboarding, creating a
  wallet, rare major announcements). Never in errors, alerts, warnings, security
  instructions, or routine successes.
- **Ellipsis:** Only for shortened addresses (`0x0000...0000`). Never on loading strings
  ("Loading your tokens", not "Loading your tokens..." or "…") or fillers ("Hang tight",
  "Please wait").
- **Ampersands, commas, colons, dashes:** Use "and", not `&` or `+` (except "P&L"). Use
  the Oxford comma in lists of three or more. No colons on labels or headings. Use a real
  em dash (`—`) with no spaces, not `--`. No question marks on buttons or toggles.
- **Emoji:** Never in errors, warnings, or confirmations.

## Capitalization

- **Default: sentence case** for titles, buttons, menus, labels, headers, tags, and
  feature names. No all-caps headlines.
- **Title case exceptions:** `Secret Recovery Phrase`, `Private Key`, `MetaMask`,
  `MetaMask Card`, `MetaMask Money`, `Metal Card`, `Virtual Card`, `MetaMask Snaps`
  (first mention) / `Snaps`, `Perps`, `Predictions`, `Rewards` (product names; generic
  nouns are lowercase), `Terms of Use`, `Privacy Policy`, `Settings` (the screen;
  sub-screens are sentence case), proper nouns (`Hyperliquid`, `X`, `Ledger`, `Pix key`),
  network names (`Ethereum Mainnet`), and abbreviations (`NFT`, `API`, `DAO`, `DeFi`,
  `ETH`, `P&L`, `Gwei`).

## Words, buttons, errors, and terminology

- **Avoid:** "please", "sorry", "unfortunately" (in routine errors), "successfully" /
  "was successful" / "has been" (use past participle: "Order placed"), "click here" (name
  the control, e.g. "Connect your Ledger"), "Tap to…" (mobile-only phrasing), "above/
  below/left/right" (name the control), "fiat" (name the currency, or "local currency" for
  the setting), "dApp"/"DAPP"/"ÐApps" ("site" in consumer UI, "dapp" for technical),
  "native currency" ("network currency"), "coins" ("tokens", except Perps market screens),
  "cryptocurrency" ("crypto"), "chain"/"on-chain" for a network ("network"; "Chain ID"
  for the field), "erase"/"delete wallet" ("reset wallet"), "seed phrase"/"SRP"/"mnemonic"
  ("Secret Recovery Phrase"), "allowance"/"spend limit"/"token allowance" ("spending cap",
  including Tron daily resources), "cashback"/"cash back" for mUSD payouts ("mUSD back").
- **Fees:** Use `Network fee`, `MetaMask fee`, `Provider fee` (or partner name). Retire
  "gas", "gas fee", "transaction fee" in default flows; `Gas limit`, `Max base fee`,
  `Priority fee`, and `Gwei` belong only in the advanced editor ("Advanced network fee").
  Use "Paid by MetaMask" only for sponsored fees MetaMask pays, never for a $0 or waived
  MetaMask fee.
- **Wallet vs account:** Wallet = everything under one Secret Recovery Phrase; Account =
  one address (including imported or hardware accounts).
- **MetaMask Money:** Never say "interest" (use earn/APY language; "Open interest" on
  Perps stays) and never promise "Withdraw anytime" / "withdraw at any time".
- **Buttons and links:** Sentence case, no punctuation, 1–3 words (up to 5 with a
  variable), verb-first. Use `Continue` (not Proceed/Submit/Accept; `Next` only in
  numbered steps), `Confirm` (not Sign, for signature requests, transactions, and final
  review), `Approve` (spending caps/permissions), `Got it` (not OK/Understood), `Not now`
  (not Maybe later/No thanks), `Try again` (not Retry, and only when retrying can work),
  `Cancel` (do not add new `Reject` buttons, e.g. do not copy `QRHardwareSignRequestCancel`),
  `See all` (not View all/Show all), `Learn more` (no period), `Add funds` (not Deposit,
  except activity type).
- **Activity descriptions:** Add the amount, counterparty, or reason. Do not repeat the
  title ("Buy failed" / "Buy failed") and do not leave `activity_*_failed_description`
  strings empty.
- **Errors and warnings:** Errors state what happened plus one next step; no "Error:",
  "Failed to…", "Unable to…", "An unexpected error occurred", or bare "Something went
  wrong" without a specific body. Warnings omit "Warning:", "Alert", "Heads up!", "Note:".
  Destructive confirmations state the action ("Remove this token") and repeat the verb on
  the button, not "Are you sure?" with Yes/No.

## Do not enforce (proposed or pending)

- Do not flag hyphen vs en dash in numeric ranges.
- Do not demand blanket rewrites of existing `Enable`/`Disable` to `Turn on`/`Turn off`,
  existing `Reject` buttons (such as `QRHardwareSignRequestCancel`) on signature/permission
  requests to `Cancel`, or dropping "your" from onboarding titles.
- Do not require a translator `description` field on every new or touched key (proposed
  draft, not yet confirmed).

## Finding format

Report file, line, the current string, the rule violated, and the exact replacement
string.
