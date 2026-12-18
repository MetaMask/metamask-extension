# AGENTS.md — E2E tests

Specs (`test/e2e/tests/`) only orchestrate page objects
(`test/e2e/page-objects/pages/`, which own locators and UI actions) and flows
(`test/e2e/page-objects/flows/`, workflows spanning several page objects).
ESLint enforces the boundaries (`development/eslint-rules/e2e-pom.js`):
no driver element calls or UI helpers in specs, no locators or single-page
flows, no page objects instantiating page objects, no `try`/`catch` in page
objects or flows, no unexplained fixed delays. Pre-existing violations are
baselined in `eslint-suppressions.json`; do not add to it.

Not lint-checkable:

- When a new page object covers a full screen with its own route, map it in
  `route-registry/route-registry.ts` (use `NOT_A_SCREEN` for redirect/action
  routes). Modals and components are not mapped.
- E2E needs a test build (`yarn build:test`, or faster `yarn start:test`).
  Driver API: `webdriver/README.md`. Selenium → Playwright migration:
  `playwright/README.md`. When E2E runs in CI: `.github/guidelines/E2E_DECISION_TREE.md`.
