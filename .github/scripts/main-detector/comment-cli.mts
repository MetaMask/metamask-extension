/**
 * Usage: node .github/scripts/main-detector/comment-cli.mts --pr N --head SHA --base SHA --run-url URL
 *          [--result result.json] [--verdict identical|no-build|no-base] [--post]
 * Writes the performance test result on a pull request, updating the
 * comment the request created. --head and --base are what the request
 * asked for (the PR head and the base commit its build contains), which the comment's marker
 * records. Without --post it prints the comment instead (a dry run).
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { REPOSITORY } from './build-source.mts';
import {
  buildPullRequestComment,
  explain,
  type ResultFile,
} from './comment.mts';
import { upsertComment } from './pr-comments.mts';
import { parseMarker } from './pr-request.mts';

const readJson = (file: string | undefined) =>
  file && fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : undefined;

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pr: { type: 'string' },
      head: { type: 'string' },
      base: { type: 'string' },
      'run-url': { type: 'string', default: '' },
      result: { type: 'string' },
      verdict: { type: 'string' },
      post: { type: 'boolean', default: false },
    },
  });
  const { pr, head, base } = values;
  if (!pr || !head || !base) {
    throw new Error('--pr, --head and --base are required');
  }
  const repository = process.env.GITHUB_REPOSITORY ?? REPOSITORY;

  // A later request may have posted a newer comment; this run edits the one for its own commits.
  const ownRun = (text: string) => {
    const marker = parseMarker(text);
    return marker?.head === head && marker?.base === base;
  };
  const result: ResultFile | undefined = readJson(values.result);
  const body = buildPullRequestComment({
    repository,
    runUrl: values['run-url'],
    marker: { head, base },
    result,
    ...(result ? {} : explain(values.verdict)),
  });

  if (values.post) {
    upsertComment(repository, pr, body, ownRun);
    console.log(`Updated the performance test comment on #${pr}.`);
  } else {
    console.log(body);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
