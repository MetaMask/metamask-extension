# Bugbot rules — MetaMask design system UI review (v1)

<!-- GENERATED FILE. Condensed from the MetaMask/skills UI guidance (see provenance
     below). Update the source skills in the MetaMask/skills repository, then refresh
     this file from them; do not hand-edit rules here without updating the source.
     The check script `node ui/.cursor/bugbot/check-rules.mjs` (yarn
     `skills:check-bugbot-design-rules`) fails when this file is out of date with the
     installed skills, and keeps this file within Bugbot's 30,000-character rule limit.
     Refresh flow: re-condense this body from the updated skills, then replace the
     provenance block with the output of
     `node ui/.cursor/bugbot/check-rules.mjs --print-header`, then run the check. -->

Provenance — condensed from MetaMask/skills:

- Source commit: 21c947c61b84c6cc418ac68231bcd49dea6ea45d (main, 2026-12-07),
  installed in this repo by the `@metamask/skills` npm 0.5.0 CLI (`yarn skills`).
- Source digests (sha256 of the installed composed copies under `.cursor/skills/`,
  which are per-machine generated and not tracked):
  - ui-development: 9932b5aeb5a58237a3cf88bba9774ac12291eceff2da9edfb5f3f63889d0b262
  - content-guidelines: 04ce0e5262c9d89e55a66e62bd144f0c3e5f7e0493ec4e8265aa970f6331a4c8
- Source files (plain-text paths, in the MetaMask/skills repo):
  - domains/ui/skills/ui-development/skill.md
  - domains/ui/skills/ui-development/repos/metamask-extension.md
  - domains/ui/skills/content-guidelines/skill.md
  - domains/ui/skills/content-guidelines/repos/metamask-extension.md
- These rules condense those files for Bugbot review. Where the installed types in
  `node_modules/@metamask/design-system-react` disagree with anything here, the
  installed types win.

Scope: changed UI code under `ui/` (React components, pages, styles, stories) and
user-facing strings in the diff. Report only findings on changed lines. Every
finding names file, line, evidence, and the suggested MMDS component, token, class,
or copy replacement. Custom UI without a recorded reason is a finding, not an
automatic failure.

## 1. Component choice: MMDS first

Source: MetaMask/skills domains/ui/skills/ui-development/skill.md, "Choosing a
component"; overlay section "Packages and paths".

- FLAG custom UI, a new feature component, or a legacy component-library component
  where an installed MMDS component (`@metamask/design-system-react`) covers the
  need. SUGGEST the MMDS component. The choice order is: MMDS component, then a
  non-deprecated legacy component-library component only when MMDS does not cover
  the need, then an existing feature component that already solves it, then custom
  UI composed from MMDS primitives and tokens with the reason recorded in the PR.
- FLAG invented components, props, variants, or enum values (a name that is not in
  the installed exports — verify in
  `node_modules/@metamask/design-system-react/dist/components/index.d.cts`; e.g.
  `ButtonHero` does not exist in MMDS React). SUGGEST the real component and props
  from the installed types. Never port an API from React Native or another UI
  library.
- FLAG single-select and multi-select patterns built with the wrong control
  (checkmark for multi-select, checkbox for single-select) and invented button or
  control chrome MMDS does not have. SUGGEST the MMDS pattern for the actual
  selection behavior.
- FLAG React Native guidance applied in this repo: `className` on React Native
  components, twrnc, `accessibilityRole`, or React Native-only components. This is
  web UI; SUGGEST the React web equivalent from `@metamask/design-system-react`.

## 2. Deprecated APIs

Source: MetaMask/skills domains/ui/skills/ui-development/skill.md, "Deprecated APIs".

- FLAG new usage of anything marked `@deprecated` — component, prop, or enum value —
  in the diff. SUGGEST the replacement its JSDoc or README names when the installed
  platform package exports it, even if the rest of the repository still uses the
  deprecated one. If no replacement is exported, keep existing usage and record the
  gap instead of inventing one.
- Check by searching the component's installed folder:
  `grep -rn @deprecated node_modules/@metamask/design-system-react/dist/components/<Name>/`.
  A non-empty `jsDocTags.deprecated` in the hosted manifest, or `@deprecated` in the
  README at the installed tag, is the same signal. An empty `jsDocTags` is not
  evidence that it is current.

## 3. Colors, spacing, radius: design tokens, not raw values

Source: MetaMask/skills domains/ui/skills/ui-development/skill.md, "Foundations";
overlay section "Styling surface".

- FLAG raw palette values, hex values, and arbitrary values for padding, margin,
  gap, color, border radius, or typography: `bg-[#...]`, `p-[15px]`, `gap-[10px]`,
  `rounded-[16px]`, `text-[14px]`, `borderRadius: 16`, inline `color: '#...'` /
  `rgba(...)`, and hardcoded SCSS values. SUGGEST preset Tailwind classes from the
  MMDS preset (`p-4`, `gap-2`, `rounded-lg`, `rounded-xl`, `rounded-2xl`,
  `rounded-full`) and, outside Tailwind, semantic tokens read as CSS variables from
  the installed `@metamask/design-tokens` package.
- FLAG default Tailwind palette colors (`bg-white`, `text-black`, `text-gray-500`,
  and similar): `tailwind.config.js` uses `@metamask/design-system-tailwind-preset`
  and removes the default palette and font sizes, so those classes are not
  generated. SUGGEST a color class the preset generates, or a semantic token. If a
  class is in doubt, check the preset source or built CSS; do not invent one or add
  a safelist entry.
- Fixed `h-[..]`, `w-[..]`, and `size-[..]` values are allowed when the design calls
  for a specific dimension. Do not flag those.
- FLAG adding SASS or SCSS (new `.scss` files, new style rules, new `@import`
  lines) where preset classes or tokens cover the need, and SCSS that this change
  made unused but left behind. SUGGEST Tailwind classes or tokens, and deleting the
  dead SCSS.
- FLAG layouts that clip or overlap with longer translated strings, fixed-width
  text boxes, and hard-coded left/right assumptions that break RTL. SUGGEST fluid
  layout with the spacing scale.

## 4. Typography: MMDS Text

Source: MetaMask/skills domains/ui/skills/ui-development/skill.md, "Typography";
overlay section "Styling surface".

- FLAG hand-set typography: font-size utilities (`text-[14px]` and similar — they do
  not exist in this config), inline `fontSize` / `lineHeight` / `fontWeight`, and
  raw `<span>` or `<div>` text where the MMDS `Text` component applies. SUGGEST the
  `Text` component with the font family and variant options the installed types
  expose.
- Amount inputs have no settled typography pattern. Do not flag their typography
  choice as long as it uses the installed family/variant options; FLAG invented
  dedicated amount styles.

## 5. Layout and imports

Source: MetaMask/skills domains/ui/skills/ui-development/skill.md, overlay sections
"Styling surface" and "Incremental migration paths".

- `Box` is the default for layout; either `Box` utility props or `className` is
  fine. FLAG new hand-rolled layout wrappers (a `div`/`span` carrying inline flex or
  grid styles) where `Box` with utility props or preset classes would do.
- FLAG importing components or enums from `@metamask/design-system-shared` in
  product code. That package exists only so its classes are generated in the
  Tailwind `content` globs. SUGGEST importing from `@metamask/design-system-react`.
- When a file imports the same name from a legacy module and from
  `@metamask/design-system-react`, alias the LEGACY import with a `Legacy` prefix
  and keep the MMDS import on the plain name (same for clashing enums). FLAG the
  reverse (the prefix on the MMDS import) and FLAG both imports left on the plain
  name. Legacy names MMDS does not export keep their plain names. Finishing a
  migration means deleting the `Legacy*` import and its usages — FLAG a `Legacy*`
  import whose legacy source is no longer referenced.

## 6. Accessibility floor

Source: MetaMask/skills domains/ui/skills/ui-development/skill.md, "Accessibility";
overlay section "Extension accessibility mechanics".

- FLAG inputs without a persistent visible label (a placeholder is not a label) and
  search fields without an input label. SUGGEST the accessible-name or label prop
  declared on the component's installed types.
- FLAG icon-only buttons and meaningful icons without an accessible name, and
  decorative icons that are exposed to assistive tech instead of hidden.
- FLAG state shown by color alone (error/success/active) and state not exposed to
  assistive tech. SUGGEST a text or icon cue plus the state attribute.
- FLAG nested interactive controls (a button inside a button or link).
- FLAG async errors and status changes that are not announced. SUGGEST
  `role="alert"` or `aria-live="polite"` on a container that is already mounted
  before its text changes.
- FLAG expandable controls missing `aria-expanded`, and toggles or tabs missing
  their selected or pressed state.
- FLAG actions wired to `onClick` on a `div` or `span`. SUGGEST a native
  `<button type="button">` for actions and `<a>` for navigation (for example through
  `Box`'s `asChild`), with preset state classes such as `hover:bg-hover
  active:bg-pressed`.
- FLAG changed UI that misses WCAG AA contrast (normal text 4.5:1, large text and UI
  graphics 3:1) in light or dark mode, ignores `prefers-reduced-motion` for new
  animation, or changes keyboard behavior (focus order, how popovers and modals
  close) from the component README.

## 7. Copy and content rules

Source: MetaMask/skills domains/ui/skills/content-guidelines/skill.md and its
`repos/metamask-extension.md` overlay. English source strings live in
`app/_locales/en/messages.json` (flat Chrome i18n entries, placeholders `$1`, `$2`).
Edit the English source only; never hand-edit other `app/_locales/` folders,
including `en_GB`. A thrown `Error` message that can surface in the UI follows the
same rules.

### Capitalization

- Default is sentence case for titles, buttons, menus, settings labels, section
  headers, tags, and feature names. FLAG Title Case UI labels such as "Turn on
  Device Authentication", "Connect Hardware Device", "Smart Account", "Date of
  Birth"; SUGGEST "Turn on device authentication", "Connect your hardware wallet",
  "Smart account", "Date of birth".
- Title case is correct only for: Secret Recovery Phrase, Private Key, MetaMask
  product names (MetaMask, MetaMask Card, MetaMask Money, Metal Card, Virtual Card,
  Snaps, Perps, Predictions, Rewards), legal documents (Terms of Use, Privacy
  Policy), the Settings screen name, proper nouns (Ethereum, OpenSea, Ledger, Apple,
  Google, Consensys, Hyperliquid, X — never "Twitter" or "HyperLiquid"), network
  names (Ethereum Mainnet, Polygon Mainnet, Arbitrum One), and abbreviations (NFT,
  API, DAO, DeFi, ETH, BTC, SOL).
- FLAG all-caps headlines; SUGGEST sentence case ("Predict and win", not "PREDICT
  AND WIN").
- First mention of the platform in a page or flow is "MetaMask Snaps", then "Snaps".
  "A Snap" is one installed instance.

### Words to avoid (flag and suggest)

- gas, gas fee, transaction fee → network fee. Only the advanced gas editor keeps
  "Gas limit", "Max base fee", "Priority fee", "Gwei" as control labels (never
  "GWEI", "gas price"); its title and entry point are "Advanced network fee".
- seed phrase, SRP, mnemonic → Secret Recovery Phrase (always spelled out; groups
  are "Secret Recovery Phrase 1", not "SRP #1").
- allowance, spend limit, token allowance → spending cap (also never "allowance" for
  Tron daily resources).
- dApp, DAPP, ÐApps → site in consumer UI ("dapp" for a technical audience).
- fiat → the currency's name (USD, EUR); "local currency" only for the setting that
  picks one. native currency → network currency.
- cryptocurrency → crypto; coins → tokens ("coin" only on Perps market screens).
- delete wallet, erase, erase wallet → reset wallet.
- please → name the action ("Enter a limit price."). sorry, unfortunately → say what
  happened, then the next step.
- successfully, "was successful", "has been" on a success → past participle ("Order
  placed", "{{name}} added").
- click here → name the control. "Tap to…" is mobile only — never in this repo.
- above, below, left, right to point at something on screen → name the control.

### Buttons and actions

- Sentence case, no punctuation, 1–3 words (up to 5 with a variable), verb first
  except "Got it", "Not now", "Learn more", and "Back".
- FLAG "Sign" as the primary button on transactions, signatures, and final review;
  SUGGEST "Confirm" (body copy may still say sign for a hardware device).
- FLAG "Submit", "Proceed", "Accept"; SUGGEST "Continue" or "Confirm" ("Next" only
  in a numbered step).
- Spending caps and permissions use "Approve" (e.g. "Approve {{symbol}} spending
  cap"); never "Confirm", "spend limit", or "allowance" in that label.
- FLAG "Retry"; SUGGEST "Try again", offered only when retrying can work. Never
  "Please try again".
- FLAG "OK", "Ok", "Understood" → "Got it"; "Maybe later", "No thanks" → "Not now";
  "View all", "Show all", "See more" → "See all"; "Exit" → "Back".
- Do not add new "Reject" buttons; the default decline label is "Cancel". Do not
  flag existing "Reject" labels for replacement (that migration is not decided).
- "Learn more" takes no period; "Learn more about [topic]" only when the
  destination is ambiguous.

### Errors and warnings

- Pattern: "[Thing] [state]. [One action]." — "Your password is incorrect. Try
  again." "We couldn't…" only when the system itself failed. In a tight space such
  as a toast, the fix alone is acceptable if it says what happened or what to do.
- FLAG "Error:" prefixes, raw backend text, "Failed to…", "Unable to…", "An
  unexpected error occurred" as openers, and "Something went wrong" anywhere but a
  title with a specific body under it. SUGGEST the state-plus-action pattern.
- Do not claim the wallet or funds are safe unless the product has verified it.
- No exclamation points in errors, alerts, or routine success. Warnings name the
  risk in the title; FLAG "Warning:", "Alert", "Heads up!", "Important!" prefixes —
  severity comes from the component, not the words.
- Destructive confirmations: title names the action as a statement ("Remove this
  token"), body says what will happen and what will not, buttons repeat the verb
  ("Remove" / "Cancel"). FLAG "Are you sure?", "Do you really want to…", "Would you
  like to…".

### Punctuation and strings

- A full sentence in body text, descriptions, errors, toasts, and tooltips ends with
  a period — even a single sentence. No period on fragments, headers, titles, menu
  items, labels, buttons, tags, tabs, placeholders, or "Learn more".
- FLAG ellipses ("Loading your tokens...") except a shortened address
  (`0x0000...0000`). SUGGEST animation or a present participle ("Loading your
  tokens"). FLAG filler ("Hang tight", "Please wait").
- FLAG `&` where "and" works and `+` instead of "and". Use the Oxford comma. No
  colon on a label or heading.
- Use curly apostrophes and quotes (’ and “ ”) and a real em dash (—) with no
  spaces.
- FLAG "(s)" plurals ("{{count}} position(s)") — SUGGEST separate singular and
  plural strings. FLAG a newline inside one string and one sentence split across
  two keys — SUGGEST one string per sentence or label.
- No question mark on a button, toggle, or most calls to action.

### Numbers, dates, currency

- Dates and clock times: "Jun 16 at 6:30 am". FLAG ordinals ("16th"), 24-hour time,
  and hardcoded EST/EDT (show local time, or "ET"). Months: Jan, Feb, Mar, Apr, May,
  Jun, Jul, Aug, Sep, Oct, Nov, Dec.
- Thousands separator comma in the English source ("100,000", no exception for gas
  units). Abbreviate large amounts with a capital letter ($500K, $20M, $100B).
- Prices and labels drop ".00" on whole amounts; balances, totals, and confirmations
  keep two decimals ("$28" label, "$28.00 USDC" balance, "$28.00, $28.50" in one
  list format).

### Empty states, success, consent

- First-time empty states: warmth tied to the feature plus a verb-first next-step
  button. Search/filter empty states: plain — say what didn't match and what to try.
  FLAG empty states that blame the person ("You don't have any…"), apologize, or
  promise returns or safety.
- Success titles are past participles ("Order placed", "Card added to Apple
  Wallet"). FLAG "successfully", "was successful", and exclamation points there.
- Loading uses animation, or a present participle with no ellipsis, announced to
  assistive tech.
- Consent reads "By continuing, you agree to [partner]'s Terms of Use." — real
  document name, one string, link inline, not split across keys. "I understand
  that…" is allowed only in a consent checkbox.

### Not yet decided — do not flag

- Numeric ranges (hyphen vs en dash), "Reject" → "Cancel" on existing signature or
  permission requests, dropping "your" from shipped onboarding titles, Enable/Disable
  → Turn on/Turn off everywhere, and adding a translator `description` on new locale
  keys. These are proposed or pending checks; do not rewrite existing copy for them.

## 8. Final checklist

- MMDS used wherever it covers the need; anything past MMDS has a recorded reason;
  no invented components, props, or variants; no deprecated usage added.
- Preset Tailwind classes first; semantic tokens from `@metamask/design-tokens`
  outside Tailwind; no raw hex, palette, or arbitrary values for color, spacing,
  radius, or typography; no default Tailwind colors or font sizes; no new SCSS.
- `Box` for layout; `Text` for type; components and enums imported from
  `@metamask/design-system-react`; clashing legacy imports aliased `Legacy*`.
- Accessibility floor holds: labels, accessible names, announced status and errors,
  state attributes, native buttons and links, AA contrast in both themes, keyboard
  behavior preserved.
- Copy follows the sentence-case, word-choice, button, error, and punctuation rules
  above, sourced from `app/_locales/en/messages.json`.
