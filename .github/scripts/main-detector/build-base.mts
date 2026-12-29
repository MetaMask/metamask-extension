/**
 * Finds the base branch commit a pull request head's build contains. main.yml
 * builds a pull request as refs/pull/N/merge (the head merged onto the base
 * branch tip when CI ran), so the build holds every base branch commit up to
 * that tip, which can be newer than the merge base.
 */
import { ghApi } from '../shared/gh-api.mts';

type BuildRun = {
  event: string;
  headSha: string;
  workflows: { path: string; sha: string }[];
};

/**
 * @param repository - owner/repo.
 * @param head - The pull request head.
 * @returns The base branch commit the head's build contains, or undefined when
 * the head has no build or its run does not say.
 */
export function findBuiltOnto(
  repository: string,
  head: string,
): string | undefined {
  const run = ghApi(`repos/${repository}/commits/${head}/status`, {
    jq: '.statuses[] | select(.context == "builds-from-run") | .description',
  }).trim();
  if (!/^\d+$/u.test(run)) {
    return undefined;
  }
  const build: BuildRun = JSON.parse(
    ghApi(`repos/${repository}/actions/runs/${run}`, {
      jq: '{event, headSha: .head_sha, workflows: [(.referenced_workflows // [])[] | {path, sha}]}',
    }),
  );
  // The build was reused from a push to the base branch, so it holds that commit.
  if (build.event === 'push') {
    return build.headSha;
  }
  if (build.event !== 'pull_request') {
    return undefined;
  }
  // The workflows of a pull request run come from the merge commit it built.
  const merge = build.workflows.find(({ path }) =>
    path.includes('/run-build.yml@'),
  )?.sha;
  if (!merge) {
    return undefined;
  }
  const parent = ghApi(`repos/${repository}/commits/${merge}`, {
    jq: '.parents[0].sha',
  }).trim();
  return /^[0-9a-f]{40}$/u.test(parent) ? parent : undefined;
}
