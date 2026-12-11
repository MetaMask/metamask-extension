# Developer Guide

This guide helps you set up the MetaMask browser extension locally, find your way around the codebase, and build, test, lint and debug your changes.

If you want to contribute, also read [CONTRIBUTING.md](./CONTRIBUTING.md). Many topics below have a more detailed page; this guide links to them instead of repeating them.

## Table of contents

- [Local setup](#local-setup)
- [Folder and code structure](#folder-and-code-structure)
- [Environment variables](#environment-variables)
- [Building](#building)
- [Testing](#testing)
- [Linting and formatting](#linting-and-formatting)
- [Debugging tips](#debugging-tips)
- [Further reading](#further-reading)

## Local setup

### Prerequisites

- [Node.js](https://nodejs.org) at the version in [`.nvmrc`](./.nvmrc). With [nvm](https://github.com/nvm-sh/nvm#installing-and-updating), run `nvm use` in the project root.
- [Corepack](https://github.com/nodejs/corepack), which provides the Yarn version set in the `packageManager` field of `package.json`. Do not install Yarn globally.
- An [Infura API key](https://docs.infura.io/networks/ethereum/how-to/secure-a-project/project-id). You can [create an account for free](https://app.infura.io/register).

### First-time setup

```bash
# 1. Select the right Node.js version
nvm use

# 2. Enable Corepack (manages Yarn)
npm install -g corepack
corepack enable

# 3. Create your local configuration and add your Infura key
cp .metamaskrc{.dist,}
#    then edit .metamaskrc and set INFURA_PROJECT_ID

# 4. Install dependencies
yarn install

# 5. Optional: install the git hooks
yarn githooks:install

# 6. Start a development build (Chromium, Manifest V3)
yarn start
```

Then load the unpacked build from `./dist/` in your browser:

- [How to add a custom build to Chrome](./docs/add-to-chrome.md)
- [How to add a custom build to Firefox](./docs/add-to-firefox.md)

Prefer not to build locally? See [GitHub Codespaces quickstart](./README.md#github-codespaces-quickstart) or use the [dev container](./.devcontainer).

### Common setup issues

| Issue                            | Solution                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `command not found: yarn`        | Run `corepack enable`                                                                                             |
| Invalid Infura key error         | Check `INFURA_PROJECT_ID` in `.metamaskrc`                                                                        |
| Build fails with policy errors   | Run `yarn lavamoat:auto` (see [Changing dependencies](./README.md#changing-dependencies))                         |
| Anvil won't start                | Make sure port 8545 is free and run `yarn foundryup` to install the binary                                        |
| Git hooks not working in VS Code | Follow the [Husky troubleshooting](https://typicode.github.io/husky/troubleshooting.html#command-not-found) guide |

## Folder and code structure

The extension is split into a **background** process (controllers, state, network access) and a **UI** (React + Redux), which talk to each other over streams. Code shared by both lives in `shared/`.

| Path                                      | Contents                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `app/`                                    | Extension entry points and static assets                                                                        |
| `app/scripts/`                            | Background code: `background.ts`, `metamask-controller.js`, content script, inpage provider, offscreen document |
| `app/scripts/controllers/`                | Background controllers (most extend `BaseController` from `@metamask/base-controller`)                          |
| `app/scripts/migrations/`                 | State migrations, run when the extension updates                                                                |
| `app/_locales/`                           | Translation strings (see [translating guide](./docs/translating-guide.md))                                      |
| `app/build-types/`                        | Assets and overrides for each build type (`main`, `beta`, `flask`, `experimental`)                              |
| `ui/`                                     | React front end                                                                                                 |
| `ui/pages/`                               | Full-page views and routes                                                                                      |
| `ui/components/`                          | Reusable components, including the component library in `ui/components/component-library/`                      |
| `ui/ducks/`, `ui/selectors/`, `ui/store/` | Redux reducers, selectors, and actions that call the background                                                 |
| `ui/hooks/`                               | Shared React hooks                                                                                              |
| `shared/`                                 | Constants, types and helpers used by both the background and the UI                                             |
| `test/`                                   | Test helpers, fixtures, integration tests (`test/integration/`) and end-to-end tests (`test/e2e/`)              |
| `development/`                            | Build tooling (`development/webpack/`), lint scripts and other developer utilities                              |
| `lavamoat/`                               | [LavaMoat](https://github.com/LavaMoat/LavaMoat) policy files that restrict what each dependency can do         |
| `.storybook/`                             | [Storybook](https://storybook.js.org/) configuration                                                            |
| `docs/`                                   | Extension-specific documentation                                                                                |
| `builds.yml`                              | Build types, features and default build-time environment variables                                              |

Unit tests are colocated with the code they test (for example `foo.ts` and `foo.test.ts`). New code should be written in TypeScript.

For an overview diagram, see [Architecture](./README.md#architecture).

## Environment variables

Local build-time configuration lives in a `.metamaskrc` file in the project root. Create it from the template with `cp .metamaskrc{.dist,}`; it is git-ignored. Defaults for every variable are set in [`builds.yml`](./builds.yml), and [`.metamaskrc.dist`](./.metamaskrc.dist) documents the full list. You can also set a variable for a single command, for example `ENABLE_WHY_DID_YOU_RENDER=true yarn start`.

Rebuild (restart `yarn start`) after changing a value.

The most commonly used variables:

| Variable                           | Purpose                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `INFURA_PROJECT_ID`                | **Required.** Your Infura API key                                                                                               |
| `INFURA_STORYBOOK_PROJECT_ID`      | Infura key used by Storybook stories that read on-chain data                                                                    |
| `PASSWORD`                         | Development wallet password, filled in automatically on unlock                                                                  |
| `TEST_SRP`                         | Secret Recovery Phrase used by `yarn start:with-state` (together with `PASSWORD`)                                               |
| `SEGMENT_WRITE_KEY`                | Needed to debug MetaMetrics (see [Segment](./development/README.md#segment))                                                    |
| `SENTRY_DSN_DEV`                   | Sentry project for local error reporting (see [Sentry](./development/README.md#sentry)). Do not use `SENTRY_DSN` in development |
| `METAMASK_REACT_REDUX_DEVTOOLS`    | Set to `true` to enable [Redux DevTools](#redux-devtools)                                                                       |
| `ENABLE_SETTINGS_PAGE_DEV_OPTIONS` | Set to `true` to show the Developer Options page in Settings                                                                    |
| `ENABLE_WHY_DID_YOU_RENDER`        | Set to `true` to enable [why-did-you-render](https://github.com/welldone-software/why-did-you-render). Never in production      |
| `MANIFEST_OVERRIDES`               | Path to a JSON file merged into `manifest.json`, e.g. to override remote feature flags                                          |
| `SELENIUM_HEADLESS`                | Set to `1` to run e2e tests in a headless browser                                                                               |

Never commit secrets such as API keys, DSNs or SRPs.

## Building

| Command                                  | Output                                                           |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `yarn start`                             | Development build for Chromium (MV3), rebuilds on file changes   |
| `yarn start:mv2`                         | Development build for Firefox (MV2)                              |
| `yarn start:flask`                       | Development build of [Flask](https://metamask.io/flask/)         |
| `yarn start:with-state`                  | Development build with a preloaded wallet (`--help` for options) |
| `yarn dist` / `yarn dist:mv2`            | Production build with LavaMoat for Chromium / Firefox            |
| `yarn build:test` / `yarn start:test`    | Test builds for e2e tests (`start:test` skips LavaMoat)          |
| `yarn download-builds --build-type test` | Downloads prebuilt test builds instead of building them          |

Uncompressed builds are written to `./dist/`, zipped builds to `./builds/`. `yarn start` is backed by Webpack; see the [Webpack README](./development/webpack/README.md) for advanced options.

## Testing

```bash
yarn test                    # Lint + unit tests
yarn test:unit               # Unit tests (Jest)
yarn test:unit path/to/file.test.ts   # A single test file
yarn test:unit:watch         # Watch mode
yarn test:unit:coverage      # With coverage report
yarn test:integration        # Integration tests
```

End-to-end tests need a test build first (`yarn build:test`, `yarn start:test` or `yarn download-builds --build-type test`):

```bash
yarn test:e2e:chrome         # All e2e tests on Chrome
yarn test:e2e:firefox        # All e2e tests on Firefox
yarn test:e2e:single test/e2e/tests/account-menu/account-details.spec.js --browser=chrome --leave-running
```

See [Running E2E Tests](./README.md#running-e2e-tests), the [Playwright README](./test/e2e/playwright/README.md) and the [testing docs](./docs/testing.md) for details, including feature flags and benchmarks.

## Linting and formatting

```bash
yarn lint                    # All linters (formatting, ESLint, TypeScript, styles, ...)
yarn lint:fix                # Fix everything that can be fixed automatically
yarn lint:changed            # Lint only files you changed (faster)
yarn lint:changed:fix        # Fix only files you changed
yarn lint:tsc                # TypeScript type check
yarn circular-deps:check     # Check for circular dependencies
```

Code is formatted with [oxfmt](https://oxc.rs/docs/guide/usage/formatter.html); Prettier is only used for JSON files. Run `yarn lint:changed:fix` before every commit. The optional git hooks (`yarn githooks:install`) run quick checks for you.

## Debugging tips

### Background and UI consoles

- **Background (MV3 service worker):** open `chrome://extensions`, enable Developer mode, and click the **service worker** link on the MetaMask card to open its DevTools.
- **Background (Firefox MV2):** open `about:debugging#/runtime/this-firefox` and click **Inspect** next to MetaMask.
- **UI:** right-click inside the popup or full-screen view (`chrome-extension://<id>/home.html`) and choose **Inspect**. Opening the UI as a full tab keeps DevTools attached while you work.

### Redux DevTools

Set `METAMASK_REACT_REDUX_DEVTOOLS=true` in `.metamaskrc`, then follow [Redux DevTools](./README.md#redux-devtools) to inspect UI state with `yarn devtools:redux`.

### Reproducing a wallet state

- Use `yarn start:with-state` to start with preloaded accounts and fixtures instead of onboarding by hand.
- To inspect a user's state, see [How to take a state dump](./docs/state_dump.md).

### Unit and e2e tests

- Debug Jest tests with the Node.js inspector: see the [Jest debugging guide](./docs/tests/jest.md).
- Pass `--leave-running` to `yarn test:e2e:single` to keep the browser open after a failure, and `--debug` to log each driver action.
- For Playwright specs, `PWDEBUG=1` opens the Playwright Inspector.

### Performance and rendering

- Enable `ENABLE_WHY_DID_YOU_RENDER=true` to log avoidable React re-renders.
- Use the React DevTools Profiler on the full-screen UI.

### Errors, metrics and production builds

- Sentry setup and debugging: [Developing on MetaMask - Sentry](./development/README.md#sentry)
- MetaMetrics (Segment) debugging, including a mock Segment API: [Developing on MetaMask - Segment](./development/README.md#segment)
- Debug production builds with source maps: [Source Maps](./development/README.md#source-maps)

### Test dapps

Use the [hosted test dapp](https://metamask.github.io/test-dapp/) or run it locally with `yarn dapp` (port 8080). `yarn anvil` starts a local chain on port 8545.

## Further reading

- [README](./README.md)
- [CONTRIBUTING.md](./CONTRIBUTING.md)
- [Coding guidelines](./.github/guidelines/CODING_GUIDELINES.md)
- [Extension docs](./docs/README.md)
- [Developing on MetaMask](./development/README.md)
- [MetaMask Contributor Docs](https://github.com/MetaMask/contributor-docs)
