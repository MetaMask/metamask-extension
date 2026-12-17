# Audit autofix

Prepares a draft pull request that fixes the advisories in the open "Yarn Audit: new or newly blocking advisories" issues, then repairs that PR when CI goes red. A person always reviews and merges.

## How it works

1. `repository-health-checks.yml` audits `main` against the last good baseline and opens a tracking issue for new advisories. It then starts the autofix workflow, and posts to Slack.
2. `audit-autofix.yml` runs a sandboxed agent (Claude Code through LiteLLM) that edits only the dependency files. Scripts from `MetaMask/github-tools` (`.github/scripts/audit-autofix`) check the result (churn guard, install, tooling smoke test, a re-audit) and write the PR body. It pushes the `audit-autofix` branch, opens a draft PR and labels it `skip-release-validation`. The title carries one `cp-<version>` token for every `release/x.y.z` branch newer than `stable` (`audit-pr-title.mts`); a rolling run adds the token of a release cut since, unless a person edited the title. While that PR is open, later runs add a commit to it and rewrite its description for the whole PR.
3. `audit-repair.yml` runs after each `Main` run on `audit-autofix`. A first failure of test jobs is rerun once. Other failures get a deterministic repair (allow-scripts, dedupe, LavaMoat policy) or an agent repair, at most `REPAIR_CAP` rounds (3). A comment on the PR shows the rounds, the outcome and the LLM spend. It stops with `needs-human` when it cannot explain a failure.
4. The workflows reply in the Slack thread of the audit's post for the newest issue the PR covers: PR opened or updated, Main passing, or the loop stopped. A stopped loop pings `@metamask-extension-platform` (forks write the plain handle without pinging).

## Triggers

- The audit starts a run when it creates a new tracking issue.
- A daily sweep at 08:00 UTC picks up issues that arrived while another autofix PR was open.
- Manual: run **Audit autofix** with `issues` (numbers, or `open`). Numbers make a one-off: it fixes only the advisories those issues name (a new dev-only advisory in a named issue included, old dev-only ones not) and skips the dead-pin and unused-patch cleanup; `open` fixes every advisory and cleans up. `dry-run` defaults to on and does everything except push and open the PR.

## Files

| Path                                                                            | Purpose                                                           |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `.github/workflows/audit-autofix.yml`                                           | Triage and fix job, then the publish job (push, PR, Slack reply)  |
| `.github/workflows/audit-repair.yml`                                            | Repair loop and the status comment                                |
| `MetaMask/github-tools` `.github/actions/claude-sandbox-setup`                  | Installs Claude Code, its sandbox and the gateway key file        |
| `MetaMask/github-tools` `.github/actions/claude-sandbox-run`                    | Runs one prompt in the sandbox; shared by the fix and the repair  |
| `.github/scripts/audit-autofix/prompt.md`                                       | Agent prompt for the fix                                          |
| `.github/scripts/audit-autofix/repair-prompt.md`                                | Agent prompt for a repair                                         |
| `MetaMask/github-tools` `.github/scripts/audit-autofix`                         | Selection, checks, PR body, repair planner, status comment, Slack |
| `.github/scripts/audit-autofix/tooling-smoke.mts`, `lavamoat-apply-ci-diff.mts` | The checks that only make sense in this repository                |
| `.github/scripts/yarn-audit-*.mts`, `.github/scripts/shared/audit-*.mts`        | The audit and its Slack post, which start the autofix             |

## Secrets and variables

| Name                       | Used for                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `AI_ANALYZER_LITELLM_KEY`  | LiteLLM gateway for the agent                                                                                                 |
| `SLACK_BOT_TOKEN`          | The audit's Slack post and the thread replies                                                                                 |
| `vars.SLACK_AUDIT_CHANNEL` | A fork's channel. `MetaMask/metamask-extension` posts to `#metamask-extension` by default; a fork posts only when this is set |
| `vars.TOKEN_EXCHANGE_URL`  | Token exchange for the GitHub App token that pushes and reruns                                                                |

## Safety

- The agent runs in a sandbox with the workflow's network limited to the package registries and GitHub. Its gateway key is readable only by the helper outside the sandbox, and the key file is deleted as soon as the agent ends.
- No job that runs the agent holds a write token. The agent job hands over a patch and the PR text; a separate job on a checkout of the default branch applies the patch, pushes with an exchanged short-lived token and posts to Slack. The repair workflow works the same way.
- Before it pushes, that job checks the content with `audit-patch-guard.mts`, not only the paths: only `.yarn/patches/*.patch` and `lavamoat/webpack/**/policy.json` besides `package.json` and `yarn.lock`; `package.json` may change only in its dependency sections and `lavamoat.allowScripts`; new dependency values must be registry ranges, `npm:` aliases of the same package (or of one already aliased) or patches that exist; the lockfile may add only npm, patch and workspace resolutions; no package is newly allowed to run scripts. The content of a patch file is for the reviewer: the PR lists them, and no script can judge them.
- The description comes from the agent job, so the publish job rewrites it: a line that would close an issue is dropped unless it closes an open audit bot issue, and the job adds the age of every version the patch adds to the lockfile, taken from npm publish times (`audit-age-check.mts`), whatever the agent says it bypassed.
- Only issues posted by `github-actions[bot]` with the audit title are read, and only the bot's comments count as Slack threads or status comments.
- The scripts and actions run from a `MetaMask/github-tools` checkout (`TOOLS_REF` in each workflow), the prompts and this repository's own scripts from the commit the workflow came from, never from the PR branch a rolling run checks out. The agent cannot write either checkout: the sandbox makes them read-only for Bash and `Edit` deny rules cover the Write and Edit tools (`deny-write` of `claude-sandbox-run`).
- A churn guard rejects dependency changes that no selected advisory explains, and the workflow re-runs the lint check itself before it pushes an agent's lint repair. Other agent repairs are pushed after the install, dedupe and patch checks and rely on `Main` running again.
- Nothing merges itself. Review the PR description for what changed and what was left for a person.
