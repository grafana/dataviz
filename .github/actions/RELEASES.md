# Plugin releases

Each configured component has its own version, release PR, tag, and changelog.
`release-please.yml` creates draft releases from merged release PRs. It calls
`release-target.yml` once per component. Each call builds the tagged commit,
checks the version, signs plugin packages, validates them, attests the files,
and uploads them before publishing the GitHub release.

Plugin targets come from discovery. Non-plugin artifacts, such as the Renderer,
use the same release routing without plugin signing or validation. Renderer
releases track `src/renderer`, not the repository root. Existing component tags
and versions are unchanged by that path choice.

## Catalog publishing and failure isolation

Targets opt in through `publish` in `plugin-ci.json`. Only Relations currently
publishes release tags automatically to dev and ops with provisioned rollout.
Pie is manual-only. One component's failed build cannot block another component's
upload or catalog publishing. Automatic publishing waits for that component's
successful build and validation. GitHub assets and catalog assets are still built
separately from the same commit by the two existing pipelines.

`plugin-publish.yml` offers generated plugin choices and preserves Relations as
the default. Main can roll out according to the target's provisioned policy.
Branch builds publish only to the catalog with the existing commit suffix.
Catalog versions cannot be overwritten. No workflow publishes to prod.

## Shared changes and independent versions

Use a conventional squash title: `fix`, `feat`, or a breaking-change title asks
for a release. Other titles defer their changes to the next release.

Each target can declare package-relative `releaseImpact` paths in `plugin-ci.json`.
The shared workspace lockfile, toolchain files, and shared packages affect every
configured release. For a releasable PR, CI requires the diff to also touch each
affected component's release directory. A direct component change already does
that. For shared changes, generate markers from the repository root:

```bash
node .github/scripts/release-impact.mjs --write --base <full-base-commit-sha>
```

Commit the generated `.release-impact` files with the change. They make
release-please attribute the same conventional commit to each affected component.
The components still get independent versions and release PRs. The check mode
writes nothing. Add shared source/build inputs to `releaseImpact` when adding a
new target. Ordinary one-package plugins need no extra paths for their own code.

## Recovery

Never publish drafts by hand. Immutable releases cannot accept missing assets.
For an interrupted release, re-run failed jobs or run **Recover release** from
main with the existing tag and its expected full commit SHA. Recovery checks
that the tag resolves to that SHA and belongs to main history. It rebuilds only
that component, validates and attests its assets, then uploads and publishes its
draft. It creates no tags and never publishes to catalogs or deploys.

A published release with assets is a no-op. A published release without assets
requires a new version. Existing drafts can be rebuilt even after the original
run can no longer be re-run. Catalog recovery remains a separate operation;
a successful GitHub release does not imply that its catalog publication succeeded.

Only Relations is marked GitHub's repository-wide Latest. Find other components
by their `<component>/v<version>` tags. Prerelease policy remains in release-please
configuration. Release notes for artifact peer dependencies are appended on upload;
if a failed upload is retried, check for a duplicate peer note.

## What it reuses

As much as possible comes from `grafana/plugin-ci-workflows`, which uses release-please for its own
releases and recommends it to plugin repos. Where its pieces assume one plugin per repo, they are copied
into local actions with the same interface plus only what the monorepo needs, so they can be upstreamed:

| local action | from plugin-ci-workflows | adds |
|---|---|---|
| `release-please` | `actions/plugins/release-please` | inputs for the GitHub App and config files; all of release-please's outputs as one JSON output; no checkout |
| `plugin-package` | `actions/internal/plugins/package` (sign + zip) | universal zip only (no backends here); `@grafana/sign-plugin` from the workspace lockfile, not `npx` |
| `plugin-validator` | the validator step in `ci.yml` | packaged as an action, with the same image, arguments and default config; `source-version` for a plugin whose version is not in its source `package.json` (relations) |

It also reuses this repo's `discover-plugins`, `setup-workspace` and `scripts/build-target.sh`, which checks
that the built `plugin.json` carries the tagged version. `scripts/release-matrix.sh` matches each released
package to its build target: a package's `component` in `release-please-config.json` is its plugin id (or
the id of a `plugin-ci.json` release, for the Renderer). The
draft release and its notes come from release-please. Attaching the zip uses `softprops/action-gh-release`,
as `cd.yml`'s GitHub release job does; it keeps release-please's notes and the draft state. The next step
publishes the release with `gh release edit --draft=false`, and refuses if the release has no files.

**Adding a plugin:** a package entry in `release-please-config.json` (`release-type: node`, `component` = the
plugin id), its current version in `.release-please-manifest.json`, and a `CHANGELOG.md` next to its
`package.json`. If the new plugin is a new package directory, also add that directory to the `exclude-paths` of
the Renderer package (`.`). Without it, each `feat` and `fix` of the new plugin opens a Renderer release.

## The Renderer

The Renderer of `grafana-echarts` (`docs/renderer.md` in that package) is an ES module, not a plugin. It is
released as `grafana-echarts-renderer`, with tags like `grafana-echarts-renderer/v0.1.0`, so that
grafana/mcp-grafana can pin a version and download it. The release assets are the files of `dist-renderer/`.
The release is not signed, not zipped and not validated as a plugin, and it is not published to a catalog.

**Version.** `src/renderer/version.txt` holds the version. release-please writes it in the release PR
(`release-type: simple`), and the build puts it in the bundle, the manifest and the built `package.json`.
The changelog is `src/renderer/CHANGELOG.md`.

**Which commits count.** The Renderer bundles `src/renderer`, `src/lib` and every module in `src/modules`,
and it changes with the lockfile. One package directory cannot cover all of that (see the shared code
caveat above). So its release-please package is the repo root, `.`, which gets every commit, and
`exclude-paths` removes the directories that cannot change the bundle. This has two results:

- A change in `src/lib` or in `src/modules/relations` counts for the Renderer with no extra file to touch.
- A commit is removed only when all its files are in excluded directories. A `feat` or `fix` of an excluded
  package that also changes a file outside the list, for example `plugins/pnpm-lock.yaml` for a new
  dependency, still opens a Renderer release. That release has a bundle that differs only in its version.
  This is accepted, because a missed release is worse than an extra one.
- A file in the repo root cannot be excluded: `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `DEVELOPING.md`, `README.md`, `renovate.json` and the
  release-please files. A CI change usually changes `DEVELOPING.md` too, so a `feat(CI)` or `fix(CI)` commit
  usually opens a Renderer release PR. Leave that PR open until a change of the bundle arrives.

`exclude-paths` entries are directories, relative to the repo root. A file cannot be excluded.
`bump-minor-pre-major` is set, so before `1.0.0` a breaking change in any package that counts bumps the minor version, not the major one.

**Build.** The package declares the release in its `plugin-ci.json` (`releases`, see the Plugin CI section of
[README.md](README.md)). The `build-artifact` job runs its `script`, `check:renderer`, at the tagged commit
with `EXPECT_VERSION` set to the tag version. The script builds the bundle and fails if the manifest has
another version, or if `dist-renderer/` does not have exactly the release files. The job then attests the
provenance of each file, and the `attach` job uploads them to the draft release and publishes it.

**Root outputs.** release-please-action gives the outputs of the root package with no path prefix
(`tag_name`, `sha`, `version`), and the outputs of every other package as `<path>--tag_name`.
`scripts/release-matrix.sh` reads both forms, and fails if a released package has no tag.

**Peer ranges.** The App gives the peer packages, so a changed range can break a consumer.
`scripts/peer-range-notes.sh` compares the `peerDependencies` of the build with those of the previous
Renderer tag, and the `attach` job appends each changed range to the release notes. With no previous
Renderer tag, the note lists every peer. The baseline tag below is a previous tag, so with it the first
release names only the ranges that changed since that tag, or has no note. The full list is always in the
`package.json` of the release. If the `attach` job runs again, it appends the note again: remove the copy
from the release notes.

**Baseline tag.** release-please finds the previous release of a package by its tag. With no
`grafana-echarts-renderer/v*` tag, the first release notes list every `feat` and `fix` since `bootstrap-sha`.
To start the notes from a known commit, a maintainer pushes the tag `grafana-echarts-renderer/v0.0.1` on a
commit of `main` before the first run of this configuration. It needs no GitHub release.

**Use a release.** `docs/renderer.md` in the echarts package gives the commands to download a release and
to check its attestation and hash. A draft release is visible only with write access, so a consumer can
download it after the `attach` job publishes it.

## Publishing to dev or ops

Every release does this for dev and ops automatically (`release-please.yml`, `publish` job). It passes the tag
as `cd.yml`'s `branch` with a `release-reference-regex` matching it, so `cd.yml` publishes the exact tagged
commit with no `+<commit>` suffix, even if `main` has moved on. If that job fails, re-run it from the Actions
run; don't re-publish `main` by hand while the catalog already has that version.

`plugin-publish.yml` publishes any target with `publish` metadata to the **dev** or **ops** plugin catalog when run by
hand (**Actions → Publish plugin → Run workflow**, pick the plugin and catalog). Each catalog takes the same version
once, so publishing 0.1.1 to ops after dev is not a conflict. A new plugin needs a stub on grafana.com (prod)
first; `cd.yml` then creates the dev or ops stub itself. It calls `grafana/plugin-ci-workflows`' `cd.yml`, as
`grafana-canvas-panel` does: `cd.yml` builds, tests, signs and validates the plugin, uploads the zip to GCS
and publishes it. It creates no tag or GitHub release.

- **Publishing `main` deploys to Grafana Cloud.** The plugin is provisioned on every dev and ops stack.
  After the catalog publish, `cd.yml` starts Grafana's internal rollout (`trigger-argo`,
  `grafana-cloud-deployment-type: provisioned`), which moves dev and ops onto the new version with no
  further approval.
- **A branch publish only reaches the catalog.** The rollout is off for any ref but `main`, so a
  `<version>+<commit>` build never rolls out to every stack. Maintainers can try it on a single stack.

- **`cd.yml` is pinned to a tag, not a hash**, the one such `uses:` in this repo. `cd.yml` fails a caller
  that pins it to a hash, and the Google workload identity in [Credentials](#credentials) trusts it only at
  `main` or a semver tag. To bump it, change the `ci-cd-workflows/vX.Y.Z` tag and the commit noted above it.

- **From `main`** the catalog version is the one in `plugin.json`. Any other ref publishes
  `<version>+<commit>`, so a branch can be tried in dev before it merges. The catalog takes each version
  once: publishing `main` again without a version bump fails as a conflict.
- **`cd.yml` builds from a plugin directory** by running `lint`, `typecheck`, `test:ci` and `build` there and
  reading `dist/`. For relations that directory is `src/modules/relations`, whose `package.json` scripts pass
  the work to the echarts package, and whose `build` copies the standalone build into `dist/` there. It also
  carries the `packageManager` and `.nvmrc` that `cd.yml` reads, synced to the workspace root. The app build
  leaves that `dist/` and `package.json` out.
- **`cd.yml`'s plugin validator is off.** It compares the zip with the plugin directory's source, and that
  directory has only the delegating scripts, so it fails. Releases validate the same build against the echarts
  source instead.

## Design rules

- **The job that writes to the release builds nothing.** Building and signing run in a job that can only
  read the repo. A separate job holding `contents: write` only downloads that job's artifact, attaches
  it and publishes the release, the same split as the PR-comment jobs in Plugin CI.
- **The signing token comes from Vault**, the same secret `plugin-ci-workflows` uses, never from a repo
  secret. See [Credentials](#credentials).
- **Release PRs and tags are made with a GitHub App token**, as upstream's action does, so they trigger CI
  and their commits are signed, which the repo requires on every branch.

## Credentials

Every credential is short-lived and obtained through the job's GitHub OIDC token (`id-token: write`); there are
no repo secrets. Each login checks different claims of that token, which matters because **dataViz uses
GitHub's immutable OIDC subject**: its `sub` claim is `repo:grafana@7195757/dataViz@1301820546:…`, not
`repo:grafana/dataViz:…` (`gh api repos/grafana/dataViz/actions/oidc/customization/sub`).

The numbers in that subject are IDs, not secrets:

| part | meaning | check it with |
|---|---|---|
| `repo:` | fixed prefix for a repository subject | |
| `grafana@7195757` | org name `@` the `grafana` org's numeric ID | `gh api orgs/grafana --jq .id` |
| `dataViz@1301820546` | repo name `@` dataViz's numeric ID | `gh api repos/grafana/dataViz --jq .id` |
| `:…` | the rest, filled in per run, e.g. `ref:refs/heads/main` for a push to `main` | |

GitHub uses this format for repositories created, renamed or transferred after July 15, 2026
([immutable subject claims](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims)).
Names can be reused: a later repository with the same name would get the same `repo:grafana/dataViz:…`
subject, while IDs are never reused, so a binding on the IDs trusts only this repository. The GitHub App
grant is bound to `repo:grafana@7195757/dataViz@1301820546:*`; the trailing `*` does not widen it, because
the grant also requires `workflow_ref` (the workflow file on `main`) and `event_name`.

| credential | used by | obtained through | OIDC claims checked |
|---|---|---|---|
| GitHub App token (contents, pull-requests, issues write) | `release-please.yml`, release-please job: release PRs, tags, draft releases | `grafana/shared-workflows` `create-github-app-token` | `sub` (the immutable form), `workflow_ref` (`.github/workflows/release-please.yml` on `main`), `event_name` (`push`, `workflow_dispatch`) |
| Plugin signing token | `release-please.yml` build job (Sign and package); `plugin-publish.yml`, inside `cd.yml`'s CI | `grafana/shared-workflows` `get-vault-secrets`, shared by every `grafana` repo | `sub` matches `repo:grafana/*` or `repo:grafana@7195757/*` (both forms) |
| Catalog publish token | `plugin-publish.yml`, inside `cd.yml`'s publish job | same as the signing token | same as the signing token |
| Google credentials (GCS upload, dev and ops catalog APIs) | `plugin-publish.yml`, inside `cd.yml` | Google workload identity | `repository_owner` is `grafana`, and attributes such as `repository_id` and `job_workflow_ref`; not `sub` |
| `GITHUB_TOKEN`, `contents: write` | `release-please.yml` attach job (upload to the draft release, then publish it) | GitHub | none |

Only the GitHub App token checks `sub` against a value set for this repo, so it is the only credential the
immutable subject affects. A token-step failure with `claim "sub" does not match any associated bound claim
values` means the grant's subject is missing or wrong; `role … could not be found` means the grant is not
applied yet.

## Before it can run

- **Squash merge**, with the PR title as the commit message, so each PR is one changelog entry.
- **The GitHub App grant** described under [Credentials](#credentials), bound to the immutable subject.
- **The GitHub App installed on this repo**, or the App token step fails even with the grant.

## Add a catalog target

Add `publish` to the target in its package's `plugin-ci.json` (see DEVELOPING.md).
Run `node .github/scripts/sync-publish-inputs.mjs` from the repository root and commit
its generated dispatch choices. CI rejects stale choices and invalid publishing
adapters. The default remains Relations. Targets with `automatic: true` publish
release tags to their configured environments; other targets require a manual run.
Pie is manual-only. Main and release tags honor `provisioned`; branches never roll out.
