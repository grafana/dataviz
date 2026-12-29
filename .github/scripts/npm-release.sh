#!/usr/bin/env bash
# Run "prepare" at the repo root, then "pack" in plugins/ after workspace setup.
set -euo pipefail

# Only enable a package once its build and trusted publisher are ready.
case "$PACKAGE" in
  @grafana/table)
    component=grafana-table
    workspace=$PACKAGE
    directory=packages/@grafana/table
    required=(dist/index.js dist/index.d.ts)
    ;;
  *) echo "::error::Unsupported npm package"; exit 1 ;;
esac

case "$1" in
  prepare)
    # HEAD is main at dispatch. Never build an arbitrary ref or substitute a
    # newer main commit when retrying a tagged release.
    manifest="plugins/$directory/package.json"
    if [[ -n $TAG ]]; then
      if [[ ! $TAG =~ ^${component}/v([0-9]+\.[0-9]+\.[0-9]+)$ ]]; then
        echo "::error::Expected a $component/vX.Y.Z tag"
        exit 1
      fi
      version=${BASH_REMATCH[1]}
      sha=$(git rev-parse --verify "refs/tags/$TAG^{commit}")
      if ! git merge-base --is-ancestor "$sha" HEAD; then
        echo "::error::The release is not on main"
        exit 1
      fi
      git switch --detach "$sha"
    else
      version=$(jq -er .version "$manifest")
      if [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
        echo "::error::Expected a stable package version"
        exit 1
      fi
    fi
    jq -e --arg name "$PACKAGE" --arg version "$version" \
      '.name == $name and .version == $version' "$manifest"
    printf 'workspace=%s\nversion=%s\n' "$workspace" "$version" >> "$GITHUB_OUTPUT"
    ;;
  pack)
    # Use build:npm because Turbo runs a dependency's build before each plugin
    # build. Plugins read src/ directly and do not need the dist/ files.
    pnpm --filter "$workspace" run test:ci
    pnpm --filter "$workspace" run type-check
    pnpm --filter "$workspace" run build:npm

    # pnpm applies publishConfig so the packed entry points refer to dist/.
    out="$RUNNER_TEMP/npm-pack"
    mkdir "$out"
    (cd "$directory" && pnpm pack --pack-destination "$out")
    archives=("$out"/*.tgz)
    if [[ ${#archives[@]} != 1 || ! -f ${archives[0]} ]]; then
      echo "::error::Expected exactly one package tarball"
      exit 1
    fi
    archive=${archives[0]}
    tar -xOzf "$archive" package/package.json | jq -e --arg name "$PACKAGE" --arg version "$EXPECTED_VERSION" '
      .name == $name and .version == $version and .private != true and
      (.repository.url | sub("^git\\+"; "") == "https://github.com/grafana/dataviz.git")
    '
    # pnpm pack succeeds even if dist/ is missing.
    files=$(tar -tzf "$archive")
    for file in "${required[@]}"; do
      grep -qxF "package/$file" <<<"$files" || { echo "::error::Missing $file"; exit 1; }
    done
    ;;
  *) exit 1 ;;
esac
