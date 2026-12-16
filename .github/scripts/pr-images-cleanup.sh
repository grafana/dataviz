#!/usr/bin/env bash
# Finds the image refs of PRs that have been closed for RETENTION_DAYS.
#
# `pr-images.mjs` and `canvas-shots.mjs --publish` push the images of a branch
# to `refs/pr-images/<branch>`. A ref is old enough when no PR of that branch is
# open, the last one closed more than RETENTION_DAYS ago, and its newest commit
# is that old too. A ref whose branch never had a PR is old enough when its
# newest commit is that old.
#
# This script only reads. It writes `refs=<JSON array of {ref, sha}>` to
# $GITHUB_OUTPUT, and a job of pr-images-cleanup.yml that checks out no code
# deletes each ref that is still at that commit.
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
failed=''

refs=$(gh api --paginate "repos/${REPO}/git/matching-refs/pr-images/" | jq -r '.[] | [.ref, .object.sha] | @tsv')

while IFS=$'\t' read -r ref sha; do
	# Never a branch or a tag, whatever the API returns.
	[[ "$ref" == refs/pr-images/* ]] || continue
	branch="${ref#refs/pr-images/}"

	# `</dev/null`: `gh` must not read the list of refs, which is the input of this loop.
	if ! prs=$(gh pr list --repo "$REPO" --head "$branch" --state all --limit 100 --json state,closedAt </dev/null); then
		failed="$ref"
		break
	fi
	if [ "$(jq 'any(.[]; .state == "OPEN")' <<<"$prs")" = true ]; then
		echo "Keep ${ref}: a PR is open."
		continue
	fi

	last=$(jq -r '[.[].closedAt | fromdateiso8601] | max // empty' <<<"$prs")
	# The commit date decides when there is no PR, and also when the last PR closed long ago: the name of
	# a merged branch can be used again, and its new images are published before the new PR opens.
	if [ -z "$last" ] || ((last <= cutoff)); then
		if ! last=$(gh api "repos/${REPO}/git/commits/${sha}" </dev/null | jq '.committer.date | fromdateiso8601'); then
			failed="$ref"
			break
		fi
	fi
	if ((last > cutoff)); then
		echo "Keep ${ref}: not closed for ${RETENTION_DAYS} days."
		continue
	fi

	echo "Old enough: ${ref}"
	# The commit goes with the ref: a publisher can push new images after this search, and the delete
	# job removes the ref only if it is still at this commit.
	expired+=("$ref" "$sha")
done <<<"$refs"

# A request can fail, for example at the request limit of the token. The refs found so far are still
# written: if they were not, nothing is deleted, the number of refs stays the same, and each later run fails too.
if [ -n "$failed" ]; then
	echo "::warning::A request to GitHub failed at ${failed}. The search stopped there. The next run continues."
fi

# `${expired[@]+...}`: bash 3.2 (macOS) fails on an empty array with `set -u`.
found=$(jq -cn '$ARGS.positional as $a | [range(0; $a | length; 2) | {ref: $a[.], sha: $a[. + 1]}]' \
	--args ${expired[@]+"${expired[@]}"})
echo "refs=${found}" >>"${GITHUB_OUTPUT:?GITHUB_OUTPUT is not set}"
