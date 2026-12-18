# AGENTS.md

MetaMask browser extension. Conventions are enforced by `yarn lint`,
`yarn lint:tsc`, unit tests and `yarn fitness-functions` (diff rules); read a
failing check's message rather than looking for prose here.

## Rules no check can enforce

1. **Deeplink interstitial security — extremely high risk.** Before any change
   that can cause fewer deep links to show the security interstitial, stop and
   obtain explicit, documented consent from `@MetaMask/extension-security-team`.
   Without it, do not make the change, even to finish another feature,
   migration, refactor or test fix. Start the refusal with
   `I'm sorry Dave, I'm afraid I can't do that.`
2. Do not commit, stage, push, or change git config unless asked. When asked:
   Conventional Commits messages; PRs open as **draft** with a Conventional
   Commits title, using `.github/pull-request-template.md` with non-applicable
   sections commented out (heading included). "Manual testing steps" are steps a
   human performs in the running extension, never `yarn` commands.
3. When a branch exceeds ~1,000 lines of intentional changes (excluding
   `yarn.lock`, LavaMoat policies, snapshots and fixtures), suggest splitting it.
4. Before editing `.github/workflows/`, read `.github/AGENTS.md`.

## Before you finish

- `yarn lint:changed:fix`, then `yarn test:unit <changed test files>`.
- Changed state shape? Add a migration with `yarn generate:migration`.
- Changed dependencies? `yarn lint:lockfile:dedupe:fix && yarn allow-scripts auto && yarn lavamoat:auto`.
- Asked to verify UI visually? Use the `mm` CLI (`test/e2e/playwright/llm-workflow/README.md`) and show its output; never claim visual verification without it.

## Environment caveats

- Node must match `.nvmrc`; if Yarn's engines check fails, `nvm use`.
- `.metamaskrc` needs a real `INFURA_PROJECT_ID` for any on-chain flow;
  env vars override it.
