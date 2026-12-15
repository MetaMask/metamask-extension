<!--
Condensed from MetaMask/skills (ui-development base + metamask-extension overlay,
@metamask/skills@0.6.0). Loaded by ui/.cursor/BUGBOT.md. Keep it link-free: Bugbot
loads every linked file into its rules budget.
-->

# Design system UI review rules (v1)

Review rules for UI changes in MetaMask Extension (React web). The MetaMask Design
System (MMDS, `@metamask/design-system-react`) is the default for product UI.
Applies to UI: components, pages, modals, popovers, styles, tokens, themes. Skip
these rules for files with no UI surface: tests, constants, types, selectors, ducks,
non-UI helpers. Flag only issues introduced or worsened by this PR's changes — never
demand a repo-wide migration.

## Exempt: do not flag

- When new code uses something marked `@deprecated`, do not flag the deprecation
  itself. Instead name the replacement its JSDoc or README gives, when the installed
  MMDS package exports one. If none is exported, say so instead of inventing one.

## Component choice: align with MMDS or explain why

When changed code builds custom UI that looks like an installed MMDS component, flag
it, name the component and its import path, and ask the author to align with the
design system or reply with the reason the custom version is needed. For example:
"This custom component looks like the MMDS `BannerAlert`
(`@metamask/design-system-react`). Align with the design system, or reply with why
this needed to be custom." Typical cases: selection controls, buttons, banners,
badges, avatars, modals/popovers, headers, text links, and raw HTML elements where
MMDS has an equivalent.

- Prefer, in order: an installed MMDS component (`@metamask/design-system-react`);
  an existing non-deprecated component in `ui/components/`; a new component composed
  from MMDS primitives (`Box`, `Text`) and tokens.
- `ui/components/component-library/` is legacy: flag new components added there, and
  flag new usage of a legacy component-library component when `@metamask/design-system-react`
  exports an equivalent.
- When an MMDS component covers the need only partially, compose from MMDS primitives
  rather than forcing the wrong component, with the reason recorded.
- Never invent a component, prop, or variant, and never apply React Native APIs
  (`twrnc`, `accessibilityRole`, `testID`, `StyleSheet.create`, or React Native-only
  components) to Extension.

## Styling

- Use preset Tailwind classes first (from `@metamask/design-system-tailwind-preset`
  configured in `tailwind.config.js`): color, type, shadows, motion, spacing (`p-4`,
  `gap-2`), and radius (`rounded-lg`, `rounded-xl`, `rounded-2xl`, `rounded-full`).
  Do not use default Tailwind palette colors or add safelist workarounds.
- Where Tailwind does not apply (style objects, third-party components, charts,
  animations), use a semantic token CSS variable from `@metamask/design-tokens`.
- Flag arbitrary radius, text, and color classes or hand-written values that bypass
  the preset or tokens: `rounded-[16px]`, `text-[14px]`, `bg-[#...]`,
  `borderRadius: 16`. Fixed `h-[..]`, `w-[..]`, and `size-[..]` values are allowed
  when the design calls for a specific dimension. ESLint already covers hex colors
  (`color-no-hex`) and the 4px spacing grid (`spacing-grid`).
- Use MMDS `Box` as the default for layout (either `Box` utility props or `className`
  is fine).
- Do not add new SASS or SCSS files or rules. When a PR replaces or removes UI that
  leaves SCSS rules, files, or `@import` lines unused, flag the dead SCSS for
  deletion.

## Typography and text

- Set type with the MMDS `Text` component (`@metamask/design-system-react`) and the
  variants the installed types expose.
- Font-size Tailwind utilities do not exist in Extension's Tailwind config; flag
  `text-[14px]` and hand-set `fontSize` / `lineHeight` / `fontWeight` styles where
  MMDS `Text` covers the need.

## Legacy imports

- Import MMDS components and enums from `@metamask/design-system-react`. Flag enum
  imports from `@metamask/design-system-shared`.
- When a file imports the same name from a legacy module (such as
  `ui/components/component-library/`) and from `@metamask/design-system-react`,
  suggest migrating the remaining usages in the file to MMDS if the overhead is
  small. Otherwise, alias the legacy import with a `Legacy` prefix and keep the MMDS
  import on the plain name (same for clashing enums):

  ```tsx
  import { Component, EnumName } from '@metamask/design-system-react';
  import { Component as LegacyComponent } from '../../<legacy-component-module>';
  import { EnumName as LegacyEnumName } from '../../../<legacy-enum-module>';
  ```

- Flag a `Legacy` prefix on the MMDS import, an aliased legacy name that MMDS does
  not export, and a legacy import left unaliased while both names are present.
  Similar but different names do not clash — do not alias them.

## Accessibility

- Every input and search field has a persistent label. A placeholder is not a label.
- Meaningful icons and icon-only buttons have an accessible name (`aria-label` or
  component label prop); decorative icons next to visible text are hidden from
  assistive tech (`aria-hidden="true"`).
- Clickable elements use native `<button type="button">` for actions and `<a>` for
  navigation (for example via `Box` `asChild`). Flag `onClick` on a `div` or `span`,
  and flag nested interactive controls.
- Expandable controls expose `aria-expanded`; toggles and tabs expose their selected
  or pressed state (`aria-selected`, `aria-pressed`, `aria-checked`).
- Announce async errors and status with `role="alert"` or `aria-live="polite"` on a
  container that is already mounted before its text changes.
- Do not communicate state with color or animation alone; respect reduced motion.
- Never put a Secret Recovery Phrase (or any secret) in an `aria-label`.

## Finding format

Report each finding with file, line, evidence, and a concrete fix that names the MMDS
component (with its import path), token, prop, or `TextVariant` to use. For
accessibility findings, cite the WCAG reference when clear (1.1.1, 2.1.1, 2.4.7,
4.1.2, 4.1.3) and say what the assistive-tech user loses. Report only issues visible
in code, and say when runtime behavior is unverified. Do not invent issues, flag
design taste, or flag localization.
