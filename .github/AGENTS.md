# .github/AGENTS.md — CI workflows

Applies when editing `.github/workflows/`, `.github/scripts/` or CI config.
The `lint-workflows` job and
`.github/scripts/main-workflow-status-gate.test.mts` (every `main.yml` job must
be in `ci-status-gate.needs` or explicitly non-gating) catch the mechanical
mistakes. What they cannot catch:

- `workflow_run` workflows execute the YAML on the **default branch**; changes
  on a feature branch have no effect until merged.
- `merge_group` runs on temporary `gh-readonly-queue/{base}/pr-{N}-{sha}`
  branches and can behave differently from PR runs; verify both.
- Each standalone workflow costs ~2–4 min of runner startup. Fold short
  single-command checks into `repository-health-checks.yml` as a step with
  `if: ${{ !cancelled() }}` (add any needed `permissions` where `main.yml` calls
  it). Standalone workflows are for different triggers, runners, matrices, or a
  separate required status check.
- Keep caller `permissions` in `main.yml` explicit and least-privilege when a
  reusable workflow gains steps.
- `gh pr edit --add-label` can fail silently; use
  `gh api repos/{owner}/{repo}/issues/{n}/labels -f "labels[]=…"`.
- After pushing CI changes, offer to watch the run (`gh run watch`) and diagnose
  failures from `gh run view --log-failed`.
