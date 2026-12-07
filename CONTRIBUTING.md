# Contributing to MetaMask

Thanks for your interest in contributing to the MetaMask browser extension! This guide explains how to get your changes from an idea to a merged pull request.

By participating in this project, you agree to abide by our [Code of Conduct](./CODE_OF_CONDUCT.md).

For organization-wide conventions that apply to every MetaMask repository, see the [MetaMask Contributor Docs](https://github.com/MetaMask/contributor-docs). For setting up and working with this codebase, see [DEVELOPER.md](./DEVELOPER.md).

## Table of contents

- [Finding the right project](#finding-the-right-project)
- [Fork and clone the repository](#fork-and-clone-the-repository)
- [Branch naming](#branch-naming)
- [Commit messages](#commit-messages)
- [Submitting a pull request](#submitting-a-pull-request)
- [Pull request review process](#pull-request-review-process)
- [Reporting security issues](#reporting-security-issues)

## Finding the right project

Before taking the time to code and implement something, feel free to open an issue and discuss it! There may even be an issue already open, and together we may come up with a specific strategy before you take your precious time to write code.

There are also plenty of open issues we'd love help with. Search the [`good first issue`](https://github.com/MetaMask/metamask-extension/contribute) label to get started.

If you're picking up an existing issue, feel free to ask clarifying questions on the issue as you go about your work.

## Fork and clone the repository

External contributors cannot push branches to `MetaMask/metamask-extension`, so work happens on a fork:

1. [Fork the repository](https://github.com/MetaMask/metamask-extension/fork) to your GitHub account.
2. Clone your fork and add the upstream repository as a remote:

   ```bash
   git clone https://github.com/<your-username>/metamask-extension.git
   cd metamask-extension
   git remote add upstream https://github.com/MetaMask/metamask-extension.git
   ```

3. Keep your fork up to date with `main` before starting new work:

   ```bash
   git fetch upstream
   git checkout main
   git merge upstream/main
   ```

4. Follow [DEVELOPER.md](./DEVELOPER.md) to install dependencies and build the extension.

## Branch naming

Create a new branch from an up-to-date `main` for each change. Use a short, descriptive, kebab-case name, ideally prefixed with the [Conventional Commits](#commit-messages) type of the change:

```text
<type>/<short-description>
```

Examples:

- `feat/nft-tab-sorting`
- `fix/send-flow-gas-estimate`
- `docs/contributing-guide`

Avoid branch names starting with `trigger-ci-`: that prefix is reserved for running CI without a pull request (see [Test and iterate on GitHub Actions more quickly](./README.md#test-and-iterate-on-github-actions-more-quickly)).

## Commit messages

Use the [Conventional Commits specification](https://www.conventionalcommits.org) for commit messages and pull request titles:

```text
<type>[optional scope]: <description>
```

Example: `feat(parser): add ability to parse arrays`

Available types:

- `feat`: A new feature
- `fix`: A bug fix
- `docs`: Documentation only changes
- `style`: Changes that do not affect the meaning of the code (white-space, formatting, missing semi-colons, etc.)
- `refactor`: A code change that neither fixes a bug nor adds a feature
- `perf`: A code change that improves performance
- `test`: Adding missing tests or correcting existing tests
- `build`: Changes that affect the build system or external dependencies
- `ci`: Changes to our CI configuration files and scripts
- `chore`: Other changes that don't modify src or test files
- `revert`: Reverts a previous commit

Pull requests are squash-merged, so the **pull request title** becomes the commit message on `main`. Make sure it follows the format above.

## Submitting a pull request

When you're done with your project / bugfix / feature and ready to submit a PR, there are a couple guidelines we ask you to follow:

- [ ] **Make sure you followed our [coding guidelines](./.github/guidelines/CODING_GUIDELINES.md)**: These guidelines aim to maintain consistency and readability across the codebase. They help ensure that the code is easy to understand, maintain, and modify, which is particularly important when working with multiple contributors.
- [ ] **Test it**: For any new programmatic functionality, we like unit tests when possible. Unit tests are colocated with the code they test (e.g. `my-component.test.tsx` next to `my-component.tsx`). See [DEVELOPER.md](./DEVELOPER.md#testing) for how to run them.
- [ ] **Lint it**: Run `yarn lint:changed:fix` before pushing.
- [ ] **Meet the spec**: Make sure the PR adds functionality that matches the issue you're closing. Sometimes design or implementation details are included in the conversation, so read carefully!
- [ ] **Close the issue**: If this PR closes an open issue, fill out the "Related issues" section with `Fixes: #$ISSUE_NUMBER`. Ex. For closing issue 418, include the line `Fixes: #418`. If it doesn't close the issue but addresses it partially, just include a reference to the issue number, like `#418`.
- [ ] **Keep it simple**: Try not to include multiple features in a single PR, and don't make extraneous changes outside the scope of your contribution. All those touched files make things harder to review ;)
- [ ] **PR against `main`**: Submit your PR against the `main` branch. This is where we merge new features so they get some time to receive extra testing before being pushed to `stable` for production. If your PR is a hot-fix that needs to be published urgently, you may submit a PR against the hotfix release branch (created from `stable`), but this PR will receive tighter scrutiny before merging.
- [ ] **Fill out the template**: Complete the [pull request template](./.github/pull-request-template.md), including the changelog entry and manual testing steps.
- [ ] **Ensure the PR is correctly labeled**: More detail about PR labels can be found in the [labeling guidelines](./.github/guidelines/LABELING_GUIDELINES.md). Not required for external contributors.
- [ ] **PR title**: Must adhere to the [Conventional Commits specification](#commit-messages).

## Pull request review process

1. **Open the PR as a draft.** Do not mark it as "Ready for review" until the template has been completely filled out and PR status checks have passed at least once.
2. **CI runs automatically.** CI on pull requests from forks may need a maintainer's approval before it starts.
3. **Dependency changes need extra steps.** If you add, remove or update dependencies, follow [Changing dependencies](./README.md#changing-dependencies). For forks, a MetaMask team member can help update the LavaMoat policy files.
4. **Get reviewed by MetaMask Internal Developers.** All PRs require 2 approvals from MetaMask Internal Developers before merging. Reviewers are assigned automatically based on [CODEOWNERS](./.github/CODEOWNERS).
5. **Address feedback.** Push follow-up commits to the same branch rather than opening a new pull request.
6. **Merge.** Once approved and all required checks pass, the PR is merged into `main` through the merge queue.

## Reporting security issues

Please **do not** open public issues for security vulnerabilities. Follow the [MetaMask security policy](https://github.com/MetaMask/metamask-extension/security/policy) instead.

And that's it! Thanks for helping out.
