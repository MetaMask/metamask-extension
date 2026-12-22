# Main performance detector

Posts to Slack when one commit on `main` changes startup performance. It is not
a merge gate and never blocks anything.

## What it does

When the `Main` workflow finishes for a push to `main`, `main-detector.yml`:

1. Finds the head commit's build and the nearest earlier first-parent commit
   with a build (the base), from the `builds-from-run` commit statuses.
2. Stops with "no change" if both builds are the same: equal `build-source-hash`
   statuses, the same donor run, or zips with the same file names, sizes, CRCs
   and manifest (ignoring `build_id`). Only the `plan` job runs, in seconds. One
   in ten identical pairs runs anyway as an A/A canary: base and head are the
   same build, so any ping is a false alarm.
3. Otherwise runs 5 jobs per browser for each of five presets,
   `startupStandardHome`, `startupPowerUserHome` and the three Useful Screen
   Ready presets `startupUsefulScreenReadyHome`, `startupUsefulScreenReadyUnlock`
   and `startupUsefulScreenReadyConfirmation` (50 jobs per batch). Each job runs
   the base and head build alternately in one session on one runner, so runner
   and browser differences cancel out.
4. Scores the shift of head over base, in ms, for `uiStartup` and `load` in
   Chrome and Firefox, for each startup preset on its own, and for the one
   `usefulScreenReady*` series of each Useful Screen Ready preset (`usefulScreenReadyHome`,
   `usefulScreenReadyUnlock`, `usefulScreenReadyConfirmation`). If the first
   batch looks suspicious in any preset, a second independent batch of every
   preset confirms it.

## Reading a ping

A ping is only sent when the second batch confirms it: the pooled jobs, the
first batch alone and the second batch alone must each pass the same rule, in
the same direction. A finding in any preset raises the ping, and the ping
is as loud as its loudest finding; every finding names its preset, and for a
Useful Screen Ready preset the screen. The message
shows the pooled shift with its 95% bounds, the per-job shifts, and a breakdown (`loadScripts`,
`setupStore`, `firstReactRender`, `longTaskTotalDuration`) to point at the phase.

| Shift, in ms | Chrome load | Chrome uiStartup | Firefox load | Firefox uiStartup |
| ------------ | ----------- | ---------------- | ------------ | ----------------- |
| Quiet ping   | 13.5 ms     | 16.1 ms          | 34.9 ms      | 41.5 ms           |
| Loud ping    | 45.1 ms     | 53.7 ms          | 87.2 ms      | 103.8 ms          |

Both startup presets use these numbers, but `DEFAULT_CONFIG.floors` keys them by preset
so they can diverge. The power-user preset has no calibration of its own: 68 of
68 unthrottled A/A runs of it on these floors raised no ping, and 7 of 7 runs
with 147 ms injected into the head were loud.

A page load that got 40 ms slower in Chrome pings, quietly. Each job measures
the shift in ms, as the head's mean less the base's, and the batch pools those
shifts. The floors are in ms, not percent, because noise has a part that does
not scale with the series: 1.5% of a 30 ms step is below timer jitter.

The floors come from the 100 A/A runs of 2026-11-20, where base and head are
the same build. The standard deviation of one batch's mean shift was 4.8 ms
(Chrome load), 5.2 ms (Chrome uiStartup), 15.6 ms (Firefox load) and 22.6 ms
(Firefox uiStartup), so a quiet floor is 2.8, 3.1, 2.2 and 1.8 of them. A loud
ping is 5% of those series' base medians (902, 1073, 1744 and 2075 ms). The
bound and the second batch are what keep false pings rare: none of the 100 A/A
runs pinged. A new series gets its own floor from its own A/A runs, at about 2
to 3 of those standard deviations and above timer resolution; a metric with no
floor in `DEFAULT_CONFIG.floors`, such as the breakdown, never pings.

Each Useful Screen Ready series has a quiet floor of 33 ms in both browsers,
two frames at 60 Hz, which is the least δ_block the Benchmark Admission Gate ADR (ADR 0072) gives a time-valued
series, and is loud from 66 ms, twice that and the size its stage 4 injects.
Those floors have no A/A runs of their own behind them.

The one-sided 95% bound applies to each test on its own. A commit has up to
twenty-eight first-stage tests (2 startup presets, 2 browsers, 2 metrics and 2
directions make 16, and 3 Useful Screen Ready presets, 2 browsers, 1 metric and
2 directions make 12), so
the second batch is what keeps false pings rare, and the canary pings measure the rate.

Faster is reported too. A large speed-up can mean the metric stopped timing
what it should, so check that first. A breakdown metric that moves by more than
100% is flagged, because the commit probably changed what it measures.

## Triage

1. Open the commit and PR in the message. If the range is more than one commit,
   the cause could be any of them.
2. Re-run for the same commit: Actions, `Main performance detector`, Run
   workflow, set `head_sha`. A real change repeats; most false alarms do not.
3. For a suspected harness or metric change (the breakdown moves by orders of
   magnitude, or one browser only), compare the artifacts `detector-b1-*` and
   `detector-b2-*` (named `detector-b<batch>-<preset>-<browser>-s<shard>`),
   which hold the raw per-session samples.
4. The A/A canary message ("a false alarm on the A/A canary") means the detector fired on
   identical builds. Note it, and do not investigate the commit.

## Operating it

- Slack: posted with the bot token (`chat.postMessage`, as in
  `slack-rc-notification.mts`). The workflows pass the repository secret
  `SLACK_BOT_TOKEN` as `SLACK_BOT_TOKEN`. The channel is the repository
  variable `SLACK_MAIN_DETECTOR_CHANNEL`. `MetaMask/metamask-extension` falls
  back to `#metamask-performance` (`post-slack.mts`) when it is unset; a fork
  posts nowhere without it. The bot must be a member of the channel. Without a token, `slack-cli.mts` prints the message instead of posting
  it, except on `workflow_run` and `schedule` runs, where a missing token
  fails the run.
- Message sections: a slowdown is `:red_circle:` (large) or
  `:large_yellow_circle:` (medium); a speed-up is `:star2:` (large) or `:star:`
  (medium). A commit can have both. A message with only speed-ups has a star
  headline and never tags anyone.
- Team tags: on a large slowdown from a real commit (not a canary or an
  injected run), the message tags the teams that own the commits in the
  range. The `report` job reads the `team-*` labels of their PRs
  (`teams-cli.mts`), maps them through `topology.json` in `MetaMask-planning`,
  and finds each team Slack group with `usergroups.list`. The Slack bot token
  needs the `usergroups:read` scope; without it, or for a team with no Slack
  group, the team is named in plain text. At most three teams are named. The
  planning token comes from the token exchange, which only grants it to
  `main-detector.yml` on `main`. On any other ref, or if a step fails, the steps
  are allowed to fail and the message posts without team tags.
- A dispatch without `head_sha` measures the tip of `main` and is titled
  `latest-main`; neither the heartbeat nor the re-run check counts it.
- Manual runs: `workflow_dispatch` with `head_sha`, `mode=aa` for a canary,
  `mode=noop` for a negative control, and `post_slack` to post. `inject_head_ms`
  adds a busy-wait to the head build for a positive control. `mode=noop`
  measures a head against a base built in a different `Main` run whose files
  are the same (`compare-builds-cli.mts --zips` must say so), and it rejects
  `inject_head_ms`.
- One preset: `preset` (default `all`) restricts a dispatch to one benchmark
  preset. Only that preset's jobs run, its name is added to the run title, and
  the plan carries it, so the other presets are neither scored nor listed as
  unmeasured. The heartbeat does not count such a run as checking the commit.
  Runs from `workflow_run` and the PR check always measure every preset.
- Failures: the run fails, and the heartbeat reports it, when a batch could not
  be measured, when a successful `Main` run left no build, or when the secret
  is missing on a `workflow_run` or `schedule` run. A `Main` re-run is ignored
  for a commit that an earlier `workflow_run` detector run already decided
  (artifact `detector-result` or `detector-skip`) or is still deciding; a run
  that could not measure leaves `detector-unmeasured` and does not count. `head_sha` must be
  a full 40-character SHA.
- Stop it: disable the workflow in the Actions tab. Nothing else depends on it.
- Local checks: `slack-cli.mts --result result.json` prints the message
  (a dry run); `resolve-cli.mts`, `compare-builds-cli.mts` and `score-cli.mts` are
  the same steps the workflow runs.

## PR check on request

Comment `@metamaskbot test-performance` on a pull request to measure it.
`test-performance.yml` (an `issue_comment` workflow, so it runs from the
default branch and never checks out PR source) checks that the commenter has
write access, that the pull request is open and from this repository, and that
it has not been measured at this head and base already. It then calls
`main-detector.yml` with `head_sha`, `base_sha` (the base branch commit the
head's build contains) and `pr_number`.

Trust boundary: the PR's built extension does run, in a browser on the runner
that has `INFURA_PROJECT_ID`. The build comes from the PR's own `Main` run, so
the protection is who can start it: a commenter with write access, on a branch
of this repository. Comments from other people never get a runner, because
the job only starts for `OWNER`, `MEMBER` and `COLLABORATOR` comments, and the
script then checks the repository permission. A refused stranger gets a
reaction, not a reply.

- It uses the same paired jobs, scoring and thresholds as the main detector, but
  compares the PR head with the base branch commit its build contains: `Main`
  builds a pull request as `refs/pull/N/merge`, so the base is the first parent
  of the merge commit the head's build run recorded, not the merge base (which
  would count every `main` commit merged since as the PR's change). If that
  commit has no build yet, it says so and does not use an older one; ask again
  once its `Main` run has finished. It does not run an A/A of the base.
- Each accepted request posts a new comment at the bottom of the pull request,
  which the run edits into the result, and collapses the previous result as
  outdated (it stays as a one-line summary). A hidden marker in the comment
  ties it to its commits. It looks like the Slack message. It never posts to
  Slack, never looks up teams, and is not a merge gate.
- Repeats: a request for the same head and base, finished or still running
  (for up to two hours), gets a thumbs-up and its request comment is
  collapsed. Different heads run in parallel; the same head runs one at a
  time. A result that is still running is never collapsed by a later request.
  Requests are checked one at a time per pull request, so two comments posted
  together cannot both start the same measurement.
- A manual dispatch with `pr_number` needs `head_sha` and `base_sha`, both full
  SHAs.
- The reason for measuring nothing (identical builds, no build for the head,
  no base build) travels as the `verdict` output of the `plan` job, not as an
  artifact.
- `gh` reactions are a courtesy: a failure to react only logs a warning.
- Only `issue_comment` events from the default branch's workflow file count, so
  changes to these workflows take effect after they merge.

## Heartbeat

`main-detector-heartbeat.yml` runs daily at 14:17 UTC. It takes the Main runs
on `main` that finished in the 24 hours that end 3 hours before the scheduled
time (the 3 hours let the detector finish; the window is anchored to 14:17 UTC,
however late the run starts), drops cancelled ones, and checks that each commit
has a detector run. It posts to the same channel only when a commit has no
detector run or none of its runs succeeded (failed, cancelled, timed out);
A/A and injection dispatches do not count. A day with no Main runs (weekends,
holidays) says nothing. It fails on `schedule` when the secret is missing; a
manual dispatch without the secret prints the message instead. It cannot
notice its own death:
scheduled workflows are disabled after 60 days without repository activity, and
GitHub emails the last person to edit the schedule when one fails.

## Known limits

- It uses the harness on the default branch, not the head commit's harness.
- Firefox hides work in early scripts, so some Firefox changes are not visible.
- A `Main` run that failed before building leaves no build; the detector skips
  it without failing, and a later re-run of `Main` for that commit is measured.
  After a successful `Main` run, a missing build fails the run.
- A job's score is the ratio of the mean session times, so one slow session
  moves its job. The thresholds were calibrated with this statistic; changing
  it needs a new calibration.
