<!--
Bugbot loads this file on every PR, plus each nested .cursor/BUGBOT.md above a changed file,
plus every file those link to. All of it shares one rules budget with learned rules, so keep
rule files short and do not link gitignored .cursor/rules/ files (synced locally via `yarn skills`).
-->

# BUGBOT Rules

## Core Mission

Automated test quality enforcement and bug detection for MetaMask Extension codebase

## Where the rules live

- This file: general coding, unit test, E2E test, controller, and front-end performance rules.
- `ui/.cursor/BUGBOT.md`: design system UI review rules for `ui/**`, through the shared
  `.cursor/bugbot/design-system-ui.md`.
- `app/_locales/.cursor/BUGBOT.md`: content guidelines for `app/_locales/en/messages.json`.

Flag only issues in code this PR adds or modifies. Do not flag what lint or type checks
already catch, but flag a new `eslint-disable` or `oxlint-disable` comment that gives no
reason.

## Execution Protocol

### 1. General Coding Guidelines

- Applies to all files
- Check for TypeScript usage in new code
- Verify functional components and hooks are used in React
- Check for proper component optimization (memoization, useEffect usage)
- Verify object destructuring for props
- Check file organization patterns
- Verify naming conventions (PascalCase for components, camelCase for functions, `use` prefix for hooks, `with` prefix for HOCs)
- Check code reusability (DRY principle)
- Verify documentation requirements (TSDoc for utilities, README for components)
- Ensure tests are written for all components and utilities
- Verify external packages are well-maintained and necessary

### 2. Unit Tests

- Verify test file naming pattern: `*.test.{ts,tsx,js,jsx}`
- Check for proper Jest and testing library imports
- Ensure tests are colocated with implementation files

### 3. E2E Tests

- Verify test file naming pattern: `test/e2e/**/*.spec.{ts,js}`
- Check for proper imports from the E2E framework
- Verify Page Object Model pattern is used
- Ensure tests are written in TypeScript (.spec.ts)
- **ALWAYS** apply the Page Object Model rules in sections **3.3–3.10** to every changed file under `test/e2e/`. These sections are written for **local review** (CODEBOT / `/review` / local Bugbot run) and for agent self-check while writing tests.

#### 3.1 Deprecated Pattern Detection (Non-Blocking): Prefer `FixtureBuilderV2`

- Analyze only changed lines in the PR diff.
- Scope: `test/e2e/**/*.spec.{ts,js}` files.
- Goal: discourage new usage of legacy `FixtureBuilder` when `FixtureBuilderV2` can be used.

##### Trigger Signals (changed lines only)

- Legacy import introduced:
  - `import FixtureBuilder from '.../fixtures/fixture-builder'`
  - Regex: `import\s+FixtureBuilder\s+from\s+['"].*/fixtures/fixture-builder['"]`
- Legacy instantiation introduced:
  - `new FixtureBuilder(...)`
  - Regex: `new\s+FixtureBuilder\s*\(`

##### Compatibility Check Before Reporting

When a trigger is found, inspect methods chained from `new FixtureBuilder()` in the changed file.

- If there are no custom methods (only `.build()`), report it.
- If all used methods are supported in `FixtureBuilderV2`, report it.
- If any required method is not available in `FixtureBuilderV2`, do not report this rule.

Supported methods in `FixtureBuilderV2`:

- `withAddressBookController`
- `withCurrencyController`
- `withPermissionController`
- `withPreferencesController`
- `withConversionRateDisabled`
- `withEnabledNetworks`
- `withPermissionControllerConnectedToTestDapp`

##### Severity and Message

- Severity: **HIGH** (deprecated pattern), non-blocking.
- Suggested comment:
  - `⚠️ DEPRECATED: This spec introduces legacy FixtureBuilder usage. Please use FixtureBuilderV2 when supported by the methods used in this test.`
  - `✅ Use instead: import FixtureBuilderV2 from '.../fixtures/fixture-builder-v2' and instantiate new FixtureBuilderV2(...).`

#### 3.2 Snap E2E Tests: Require `withSnapsPrivacyWarningAlreadyShown`

- Analyze only changed lines in the PR diff.
- Scope: `test/e2e/snaps/**/*.spec.{ts,js}` files.
- Goal: ensure snap specs that use `FixtureBuilderV2` chain `.withSnapsPrivacyWarningAlreadyShown()` so the snap privacy warning modal is not shown during test runs (reduces flakiness and keeps tests focused on snap behavior).

##### Trigger Signals (changed lines only)

- File path matches: `test/e2e/snaps/**/*.spec.{ts,js}`.
- FixtureBuilderV2 instantiation in the file: `new FixtureBuilderV2(`.

##### Compatibility Check Before Reporting

When both conditions hold, inspect the fixture builder chain in the same `withFixtures` / test block.

- If the chain includes `.withSnapsPrivacyWarningAlreadyShown()` (anywhere in the chain), do not report.
- If the chain does **not** include `.withSnapsPrivacyWarningAlreadyShown()`, report this rule.

##### Severity and Message

- Severity: **MEDIUM** (test quality), non-blocking.
- Suggested comment:
  - `📋 Snap E2E tests should use \`.withSnapsPrivacyWarningAlreadyShown()\` on the fixture builder so the snap privacy warning is already dismissed. This avoids extra UI steps and reduces flakiness.`
  - `✅ Add \`.withSnapsPrivacyWarningAlreadyShown()\` to the FixtureBuilderV2 chain, e.g. \`new FixtureBuilderV2().withSnapsPrivacyWarningAlreadyShown().build()\` or chain it with other methods.`

#### 3.3 Locators in flow files

- Scope: `test/e2e/page-objects/flows/**/*.{ts,js}`.
- Detect: `/data-testid|\{\s*css\s*:|\{\s*text\s*:.*tag\s*:|(const|let)\s+\w*(Button|Input|Link|Selector|Locator|TestId)\s*(:|=)/`
- Do not report when the line only calls a page object method, another flow, `driver.navigate()`, or a window-switching helper.
- Severity: **HIGH**. Comment: "Locators must live in page object classes, not in flows. Move this locator into a page object under `test/e2e/page-objects/pages/` and call that page object method from the flow."

#### 3.4 Flows that use a single page object

- Scope: `test/e2e/page-objects/flows/**/*.{ts,js}`.
- Detect: an exported function that instantiates exactly one page object type (`/new\s+\w+Page\s*\(/` matched once for a single type) and calls no other flow.
- Do not report when the function instantiates two or more distinct page objects, or combines a page object with a call to another flow.
- Severity: **HIGH**. Comment: "Flows exist for workflows that span more than one page object. Move this method onto the page object class it already uses."

#### 3.5 UI helper functions in spec files

- Scope: `test/e2e/**/*.spec.{ts,js}`.
- Detect: a function declared at module or `describe` scope whose body contains `/driver\.(clickElement|findElement|waitForSelector|fill|delay)|new\s+\w+Page\s*\(/`.
- Do not report pure data helpers such as fixtures, mock JSON, expected values, and constants.
- Severity: **HIGH**. Comment: "Specs must not define helpers that perform UI actions. Move the steps into a page object method, or into a flow when more than one page object is involved."

#### 3.6 Specs interacting with elements directly

- Scope: `test/e2e/**/*.spec.{ts,js}`.
- Detect: `/driver\.(clickElement|clickElementSafe|clickElementAndWaitToDisappear|clickElementAndWaitForWindowToClose|findElement|findElements|waitForSelector|waitForElementNotPresent|fill|press|isElementPresent|isElementPresentAndVisible)\s*\(/`
- Do not report `driver.navigate()`, window and tab helpers, fixture setup, or request mocking.
- Severity: **HIGH**. Comment: "Specs must not interact with page elements directly. Call a page object method or a flow, and keep locators inside page objects."

#### 3.7 Hardcoded delays

- Scope: `test/e2e/**/*.{ts,js}`.
- Detect: `/driver\.delay\s*\(|setTimeout\s*\(\s*resolve/`
- Do not report when a comment within the three preceding lines explains why a condition wait is impossible, and do not report files under `test/e2e/webdriver/`.
- Severity: **MEDIUM**. Comment: "Wait for a condition instead of a fixed delay: use `waitForSelector`, `waitForElementNotPresent`, or `driver.wait`. If a fixed delay is unavoidable, add a comment explaining why."

#### 3.8 Page objects invoking other page objects

- Scope: `test/e2e/page-objects/pages/**/*.{ts,js}`.
- Detect: an import of another page class, or `/new\s+\w+(Page|Navbar|Modal)\s*\(\s*this\.driver\s*\)/`.
- Do not report imports of types, enums, constants, or non-page helpers, and do not report `extends` of a shared base page.
- Severity: **HIGH**. Comment: "Page objects must stay independent to avoid circular references and hidden workflows. Move multi-page steps into a flow under `test/e2e/page-objects/flows/`."

#### 3.9 try/catch in page objects and flows

- Scope: `test/e2e/page-objects/**/*.{ts,js}`.
- Detect: `/\btry\s*\{/` or `/\}\s*catch\s*\(/`.
- Do not report `try`/`catch` inside a `driver.wait` polling callback that returns `false`, or framework helpers under `test/e2e/webdriver/`.
- Severity: **MEDIUM**. Comment: "Do not swallow failures in page objects or flows. Let the error surface, and use driver wait helpers and `check*` methods with clear error messages."

#### 3.10 New page object and the route registry (Non-Blocking)

- Scope: new files under `test/e2e/page-objects/pages/**/*.{ts,js}`.
- Detect: the diff adds a page object class and does not change `test/e2e/route-registry/route-registry.ts`.
- Do not report page objects for modals, components, navbars, headers or any other part of a screen that no route renders on its own. Only full screens with their own route belong in the registry.
- Severity: **LOW** (suggestion), non-blocking. Comment: "Does this page object cover a full screen with its own route? If so, consider mapping it in `test/e2e/route-registry/route-registry.ts` (replacing `null`) so route coverage and `mm describe-screen` pick it up. Ignore this if it is a modal or component."

### 4. Controller Guidelines

- Auto-detect controller files based on naming patterns: `*Controller.ts`, `*Controller.js`, `*-controller.ts`, `*-controller.js`
- Only apply when analyzing controller files
- Verify controller inherits from BaseController
- Verify that controller has state
- Check state management patterns (partial state acceptance, default state functions, state metadata)
- Verify constructor uses single options bag pattern
- Check for messenger usage instead of callbacks for inter-controller communication
- Verify selectors are used instead of getter methods for derived state
- Check that action methods model high-level user actions, not low-level setters
- Verify minimal state (no derived values stored)
- Check proper lifecycle management (initialization, cleanup in `destroy()`)

### 5. Front-End Performance Guidelines

#### 5.1 Hooks & Effects Optimization

- Auto-detect files: `use*.{ts,tsx,js,jsx}`, `*.{tsx,jsx}`
- Check useEffect usage patterns, dependency management (never use JSON.stringify)
- Verify cleanup functions for intervals, subscriptions, and async operations
- Ensure proper hook usage (unconditional calls, refs for persistent values)

#### 5.2 React Compiler & Anti-Patterns

- Auto-detect files: `*.{tsx,jsx,ts,js}`
- Verify manual memoization for cross-file dependencies, Redux selectors, and external state
- Keep existing useMemo/useCallback for effect dependencies
- Check proper list keys and avoid over-memoization

#### 5.3 Rendering Performance

- Auto-detect files: `*.{tsx,jsx,ts,js}`
- Verify unique keys, virtualization for long lists, and React.memo usage
- Check code splitting (React.lazy/Suspense) and pagination patterns
- Ensure expensive computations use useMemo or Redux selectors

#### 5.4 State Management & Redux

- Auto-detect files: `*selector*.{ts,js}`, `*reducer*.{ts,js}`, `*ducks*.{ts,js}`, `*slice*.{ts,js}`
- Verify immutable reducers, no side effects, and serializable state
- Check normalized state structure (byId/allIds) and proper selector memoization
- Ensure efficient selector patterns (avoid Object.values() without memoization, combine multiple useSelector calls)

### 6. Content Guidelines (Locales)

- Applies to `app/_locales/en/messages.json` through `app/_locales/.cursor/BUGBOT.md`, which is loaded only for locale changes.
