#!/usr/bin/env bash
# Fails when a PR title is not a Conventional Commit. A squash merge uses the
# PR title as the commit message, and release-please skips a commit it cannot
# parse, so the change would be released with no changelog entry.
#
# The types are the ones in release-please-config.json's changelog-sections.
# The title is never printed: a line that starts with `::` is a workflow command.
#
# Usage: PR_TITLE=<title> BYPASS=<true|false> pr-title.sh
set -euo pipefail

if [ "${BYPASS:-false}" = true ]; then
	echo "::notice::The no-changelog label is set, so the PR title is not checked. release-please may leave this change out of the changelog."
	exit 0
fi

# feat and fix need a scope: a panel changelog shows only some scopes, so a
# feat or fix with no scope would be in no panel changelog.
pattern='^((feat|fix)\([^()]+\)|(docs|style|refactor|perf|test|build|ci|chore|revert)(\([^()]+\))?)!?: [^ ]'
if [[ "${PR_TITLE:?PR_TITLE is not set}" =~ $pattern ]]; then
	echo "The PR title is a Conventional Commit."
	exit 0
fi

echo "::error::The PR title is not a Conventional Commit, so release-please would leave this change out of the changelog. Rename the PR to 'type(scope): summary', for example 'fix(relations): keep the legend order'. Allowed types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert. A feat or fix title needs a scope, because a panel changelog shows only some scopes. Then squash-merge, which uses the PR title as the commit message. To leave the change out of the changelog on purpose, add the no-changelog label. See .github/actions/RELEASES.md."
exit 1
