#!/usr/bin/env bash
# Finds the image refs of PRs that have been closed for RETENTION_DAYS.
#
# `pr-images.mjs` and `canvas-shots.mjs --publish` push the images of a branch
# to `refs/pr-images/<branch>`. A ref is old enough when no PR of that branch is
# open and the last one closed more than RETENTION_DAYS ago. A ref whose branch
# never had a PR is old enough when its newest commit is that old.
#
# This script only reads. It writes `refs=<JSON array>` to $GITHUB_OUTPUT, and
# a job of pr-images-cleanup.yml that checks out no code deletes those refs.
#
# Usage: REPO=<owner/name> RETENTION_DAYS=<days> GITHUB_OUTPUT=<file> pr-images-cleanup.sh
# Needs `gh` (with GH_TOKEN) and `jq`.
set -euo pipefail

: "${REPO:?REPO is not set}"
if ! [[ "${RETENTION_DAYS:?RETENTION_DAYS is not set}" =~ ^[0-9]+$ ]]; then
	echo "::error::RETENTION_DAYS must be a whole number of days."
	exit 1
fi
cutoff=$(($(date +%s) - RETENTION_DAYS * 86400))
expired=()

refs=$(gh api --paginate "repos/${REPO}/git/matching-refs/pr-images/" | jq -r '.[] | [.ref, .object.sha] | @tsv')

while IFS=$'\t' read -r ref sha; do
	# Never a branch or a tag, whatever the API returns.
	[[ "$ref" == refs/pr-images/* ]] || continue
	branch="${ref#refs/pr-images/}"

	# `</dev/null`: `gh` must not read the list of refs, which is the input of this loop.
	prs=$(gh pr list --repo "$REPO" --head "$branch" --state all --limit 100 --json state,closedAt </dev/null)
	if [ "$(jq 'any(.[]; .state == "OPEN")' <<<"$prs")" = true ]; then
		echo "Keep ${ref}: a PR is open."
		continue
	fi

	last=$(jq -r '[.[].closedAt | fromdateiso8601] | max // empty' <<<"$prs")
	if [ -z "$last" ]; then
		last=$(gh api "repos/${REPO}/git/commits/${sha}" </dev/null | jq '.committer.date | fromdateiso8601')
	fi
	if ((last > cutoff)); then
		echo "Keep ${ref}: not closed for ${RETENTION_DAYS} days."
		continue
	fi

	echo "Old enough: ${ref}"
	expired+=("$ref")
done <<<"$refs"

# `${expired[@]+...}`: bash 3.2 (macOS) fails on an empty array with `set -u`.
echo "refs=$(jq -cn '$ARGS.positional' --args ${expired[@]+"${expired[@]}"})" >>"${GITHUB_OUTPUT:?GITHUB_OUTPUT is not set}"
