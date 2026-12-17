# BUGBOT Rules — Design system UI (v1)

Scope: changed files under `ui/`. These rules enforce the MetaMask Design System (MMDS) and MetaMask content standards on UI changes. They are v1 of the design system quality gates and are condensed from the MetaMask/skills UI guidance (version recorded in the linked file's header).

- **ALWAYS** load and apply [design-system-ui-review-rules](bugbot/design-system-ui-review-rules.md) to every changed file under `ui/`, and to user-facing strings in the diff (English source: `app/_locales/en/messages.json`).
- Report only findings on changed lines, each with file, line, evidence, and the suggested MMDS component, token, class, or copy replacement from that file.
- Custom UI without a recorded reason is a finding, not an automatic failure. Rules marked "Not yet decided — do not flag" in that file are not findings.
