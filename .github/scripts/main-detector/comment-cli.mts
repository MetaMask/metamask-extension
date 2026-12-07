/**
 * Usage: node .github/scripts/main-detector/comment-cli.mts --pr N --head SHA --base SHA --run-url URL
 *          [--result result.json] [--skip skip.json] [--unmeasured unmeasured.json] [--post]
 * Writes the performance test result on a pull request, updating the
 * comment the request created. --head and --base are what the request
 * asked for (the PR head and its merge base), which the comment's marker
 * records. Without --post it prints the comment instead (a dry run).
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { REPOSITORY } from './build-source.mts';
import {
  buildPullRequestComment,
  type CommentInput,
  type ResultFile,
} from './comment.mts';
import { findBotComment, upsertComment } from './pr-comments.mts';
import { parseMarker } from './pr-request.mts';

const readJson = (file: string | undefined) =>
  file && fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : undefined;

// The detector writes a label for runs that decided without measuring.
function explain(
  skip: { label?: string } | undefined,
  unmeasured: { label?: string } | undefined,
): Pick<CommentInput, 'outcome' | 'note'> {
  if (skip) {
    return {
      outcome: {
        icon: ':white_check_mark:',
        title: 'no change (identical builds)',
        final: true,
      },
      note: 'The head builds the same as the base, so no jobs ran and there is nothing to compare.',
    };
  }
  if (unmeasured?.label?.includes('no-base')) {
    return {
      outcome: {
        icon: ':grey_question:',
        title: 'no base build',
        final: false,
      },
      note: 'No build was found for the base commit or any recent commit before it, so there is nothing to compare with.',
    };
  }
  if (unmeasured) {
    return {
      outcome: { icon: ':grey_question:', title: 'no build yet', final: false },
      note: 'No build was found for the pull request head. The `Main` workflow has to finish building this commit first; ask again after its run has finished.',
    };
  }
  return {
    outcome: { icon: ':x:', title: 'the run failed', final: false },
    note: 'The run did not produce a result. The CI run below has the details.',
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pr: { type: 'string' },
      head: { type: 'string' },
      base: { type: 'string' },
      'run-url': { type: 'string', default: '' },
      result: { type: 'string' },
      skip: { type: 'string' },
      unmeasured: { type: 'string' },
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
  // The request already counted itself in the running comment.
  const existing = findBotComment(repository, pr, ownRun);
  const earlier = existing ? parseMarker(existing.body) : undefined;
  const result: ResultFile | undefined = readJson(values.result);
  const body = buildPullRequestComment({
    repository,
    runUrl: values['run-url'],
    marker: {
      head,
      base,
      day: earlier?.day ?? new Date().toISOString().slice(0, 10),
      count: earlier?.count ?? 1,
    },
    result,
    ...(result
      ? {}
      : explain(readJson(values.skip), readJson(values.unmeasured))),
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
