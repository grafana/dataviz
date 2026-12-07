---
name: release-plugin
description: Guide dataviz plugin and renderer release status, preparation, catalog publishing, and draft recovery using the repository's release metadata and workflows. Use for release operations, not chart implementation or parity sign-off.
---

# Release plugin

Help the operator choose the right target and operation, then use the existing
scripts and workflows. Release-please owns version bumps, changelogs, tags, and
release PRs. Do not implement a second release process or select the repository's
latest tag across unrelated components.

Read [AGENTS.md](../../../AGENTS.md) and the relevant sections of
[RELEASES.md](../../../.github/actions/RELEASES.md). Run repository scripts from
the Git root and pnpm commands from `plugins/`.

For source migration or core-panel replacement work, use
[externalize-panel](../externalize-panel/SKILL.md). This skill handles release operations.

## Resolve the request

| Request | Work to perform | External effect |
| --- | --- | --- |
| Status or readiness | Discover targets; inspect release PRs, tags, assets, checks, and failed runs | Read-only |
| Prepare a release | Validate metadata, assess shared impact, inspect the release-please PR | Local changes only unless the user authorized more |
| Publish to a catalog | Select plugin, source ref, and enabled environment | Catalog publication; main can also roll out |
| Recover a draft | Verify existing tag and full expected SHA; use recovery workflow | Builds and publishes the GitHub release, without catalog publication or deployment |

If “release Pie” leaves the operation or environment unclear, inspect status
first and ask only for the missing decision. Do not interpret it as permission
to merge a release PR, publish a draft, publish to every catalog, or deploy.
Honor authorization already given for the specific operation; do not ask again.

## Discover the target and policy

From the repository root:

```bash
bash .github/actions/discover-plugins/discover.sh plugins/packages/@plugins
```

Resolve the requested ID or display name against this output. Include non-plugin
`artifacts`, such as the Renderer, when checking releases. They do not use plugin
catalog publishing. An entry without `publish` is not catalog-enabled.

For catalog operations, validate the adapters and resolve repo-relative publishing
directories with the existing script:

```bash
set -o pipefail
bash .github/actions/discover-plugins/discover.sh plugins/packages/@plugins |
  node .github/scripts/publish-targets.mjs
```

Read `release-please-config.json` to find the target's component path and
`.release-please-manifest.json` for release-please's recorded version. Inspect the
component's version source and `<component>/v<version>` tags. Do not assume the
manifest's recorded version is already published or deployed. An absent component
is not enabled for GitHub releases. Do not add it automatically to satisfy a release
request: inspect readiness and obtain the missing release decision. A build target
or manual catalog policy does not opt it into Release Please; `publish.automatic: false`
only disables automatic catalog rollout, not release PRs or GitHub releases.

Read the current workflow inputs and target policy rather than maintaining a
plugin list here. Inspect the workflows on remote `main` before dispatch: a
workflow added only on a feature branch is not yet available for this procedure.
Keep the local branch intact; fetch and inspect refs without switching away from
uncommitted work.

## Status and preparation

Resolve the repository from its remote. Use `gh pr list`, `gh release view`, and
`gh run list/view` to inspect the selected component and its actual run. Search
release PRs by component and verify their changed paths; do not select a PR by
version number alone.

Check independently:

- Version source, release PR, tag, and tag commit.
- Draft versus published GitHub release, expected archive/checksum or artifact
  files, build validation, signing, and provenance results.
- Catalog publication and rollout jobs for each requested environment. A GitHub
  release with assets does not prove either succeeded.

Read `release` and package-level `releaseShared` metadata in `plugin-ci.json`.
For an authorized preparation change, run from the repository root:

```bash
node .github/scripts/release-impact.mjs --write --base <full-base-sha> --title '<squash PR title>'
```

Review and commit `.release-plan.json` and `.releases/<id>/impact.json` with the
change. CI uses `--check` against the PR base and title. Tests, docs, formatting,
and comment-only changes do not request releases. Ordinary panel labels are hints,
not authoritative selections. For ambiguous shared changes, use `--targets <id,id>`
(or `none`) with `--reason '<reviewed explanation>'`. Explicit `release/only/<id>`
or `release/none` labels also select targets, but differing inference still needs
a committed reason. Regenerate after substantive changes or a title/base change.

When registry metadata changes, run `sync-releases.mjs` and
`sync-publish-inputs.mjs` under `.github/scripts/`; for ECharts standalone adapters
run `plugins/packages/@plugins/grafana-echarts/scripts/sync-standalone.mjs`.
Their `--check` modes detect drift without writing files. Release registration
creates version metadata, not an impact record or a release request.

Keep release-please's normal flow. A manual `release-please.yml` run can process
all configured components, not just the selected one. Inspect pending release
work before considering that dispatch. Merging a release PR can also trigger
its automatic catalog publication and provisioned rollout; explain the target's
policy before an authorized merge. Do not manually create tags, edit version
files to simulate a release, or publish a draft outside the asset-upload workflow.

## Catalog publishing

Read [plugin-publish.yml](../../../.github/workflows/plugin-publish.yml). Resolve
`plugin` to the current dispatch choice, `branch` to the requested source ref,
and `environment` to one allowed by both metadata and workflow.

Before an authorized dispatch, state the plugin ID, source ref and resolved SHA,
version behavior, environment, and whether provisioned rollout will run. The
workflow executes from `main`; the `branch` input selects the source to publish.
An omitted input must not silently select Relations, main, or dev for the user.

- The exact `branch` value `main` uses the release version and permits rollout
  when the target's `provisioned` policy enables it.
- Other source refs use the workflow's commit-suffixed catalog version and do
  not roll out. A SHA resolving to main is still not the input string `main`.
- Automatic release-tag publishing is handled separately by `release-target.yml`.
  Do not assume entering a release tag in the manual workflow gives identical
  version behavior.
- Catalog versions cannot be overwritten. A conflict is a reason to inspect the
  existing version and run, not repeatedly dispatch or change versions ad hoc.
- Manual catalog publishing currently disables plugin-validator. Passing it is
  not evidence that the release archive passed validation or Pie parity checks.

Use `gh workflow run plugin-publish.yml --ref main` with explicit `-f plugin=...`,
`-f branch=...`, and `-f environment=...` only within the authorized scope. Capture
the dispatch time, identify the matching run by actor/ref/time, and inspect its
inputs before monitoring it. Do not report the most recent unrelated run as this
operation's result.

## Recover a draft

Read [release-recover.yml](../../../.github/workflows/release-recover.yml) and
[recover-release.mjs](../../../.github/scripts/recover-release.mjs). Inspect the
existing release and failed run before choosing recovery over a failed-job rerun.

Resolve the exact tag to a full commit SHA and confirm it belongs to main history.
Stop on a tag/SHA mismatch or an untrusted commit. If the user supplied an expected
SHA, never replace it silently. Check that the target still has a compatible build
mapping and is registered for releases in both current main and the tagged source.
Recovery rejects a currently disabled component even if its old tag was registered;
it must not bypass a release hold. Recovery uses current discovery and builds the
tagged source.

For an authorized recovery, use `gh workflow run release-recover.yml --ref main`
with explicit `-f tag=...` and `-f sha=...`. It creates no tag and performs no catalog
publication or deployment, but a successful run publishes the draft GitHub release.
A published release with assets is a no-op; missing or incomplete immutable assets
require investigation and a new version, not rewriting the published release.

If validation or packaging still fails, stop and report that failure. Recovery is
not a bypass. Do not disable validation, publish the draft by hand, or repeatedly
rerun a deterministic failure. Catalog recovery is a separate operation and needs
its own scope. Check artifact peer notes for duplicates after an upload retry.

## Report evidence

Report the resolved target, version, ref/SHA, requested environment, relevant PR
and run links, and observed outcome. Distinguish **configured**, **built**,
**GitHub release published**, **catalog published**, and **rollout completed**.
Name pending or failed steps and the concrete next action. Never claim a plugin
is deployed from a successful dispatch or upload alone.
