#!/usr/bin/env bash
# HEAD is the main commit selected by workflow_dispatch. Never run a build
# from an arbitrary input ref, or substitute a newer main for the release.
set -euo pipefail

if [[ ! $TAG =~ ^grafana-table/v([0-9]+\.[0-9]+\.[0-9]+)$ ]]; then
  echo "::error::Expected a grafana-table/vX.Y.Z tag"
  exit 1
fi
version=${BASH_REMATCH[1]}
sha=$(git rev-parse --verify "refs/tags/$TAG^{commit}")
if ! git merge-base --is-ancestor "$sha" HEAD; then
  echo "::error::The Table release is not on main"
  exit 1
fi
git switch --detach "$sha"
jq -e --arg version "$version" '.name == "@grafana/table" and .version == $version' plugins/packages/@grafana/table/package.json
