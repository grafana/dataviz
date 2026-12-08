---
name: externalize-panel
description: Migrate or externalize a Grafana core panel into dataviz as a standalone drop-in replacement, including identity, parity, packaging, and integration evidence. Use for requests such as "let's migrate this panel" or "externalize a panel"; resolve the named panel from current sources rather than assuming a particular visualization.
---

# Externalize a panel

Carry the named panel from discovery through a tested, reviewable implementation.
A panel name is enough to begin the investigation. Infer paths and conventions
from the repository and upstream sources; ask only about decisions that cannot be
resolved from existing requirements. Do not start a different panel from an example.

Read [AGENTS.md](../../../AGENTS.md), package-local guidance, and
[migration notes](references/migration-notes.md). Use existing parity docs and
issues as the panel's working record instead of creating a second tracker.

## 1. Establish the panel and baseline

Find the core panel by its actual `plugin.json`, not by converting its display
name into a directory name. Find its dataviz module or existing external package,
if any. Distinguish three situations:

- Externalize core implementation into an independent package.
- Promote an existing ECharts implementation into a core-compatible replacement.
- Import an already independent plugin repository. Only this case calls for
  [the history-preserving import procedure](../../commands/import-external-plugin.md).

Inspect current Grafana main and the intended supported release, recording commit
SHAs and source links. Check the core manifest, entry point, defaults, option and
field schemas, migrations, suggestions, interactions, and shared dependencies.
For replacement behavior, inspect Grafana's current plugin loader and configuration,
not only the plugin repository. Use the current Canvas implementation as a worked
example, not as a fixed template that is always correct for other panels.

Find the relevant epic, child issues, prior PRs, and release blockers. Establish a
short panel profile in the existing panel doc or issue:

| Item | Record |
| --- | --- |
| Baseline | Core source paths, commit SHA, intended Grafana version |
| Identity | Core ID, current external/nested IDs, intended emitted ID |
| Implementation | Source package/module and build target |
| Compatibility | Known consumers and required saved-dashboard behavior |
| Delivery | Manifest, version source, release component, catalog policy |
| Integration | How core is disabled/replaced in the test instance |
| Evidence | Tests, demonstrations, blockers, and owning issues |

Reuse decisions already made for this panel. Do not generalize a statement that
one experimental ID has no consumers to every other panel.

## 2. Decide identity before wiring builds

For Canvas-style externalization, the standalone manifest uses the core panel's
ID. The repository or npm package name need not equal that ID. The ID controls
lookup and dashboard references; name, description, and workflow labels do not.
Verify the intended loader behavior on the supported Grafana version before
claiming drop-in compatibility. A custom alias field in `plugin-ci.json` has no
runtime effect unless build and Grafana integration code explicitly consume it.

Keep user-facing metadata in the emitted `plugin.json`. `targets.id` is the expected
build identity; `publish.name` is an operator label. Avoid independent copies of
the same metadata that can drift. Use `targets.manifest` name/description overrides when app and standalone products
need different metadata. The shared resolver combines these with `targets.id`
before webpack so public paths, banner, and copied manifest agree. Preserve source
identity for existing app and renderer contracts; do not rewrite only the ZIP.

If replacing an unused experimental identity, a single canonical ID is preferable
to an unnecessary legacy alias. If consumers exist, define their migration first.
Inspect both the standalone build and the app's nested plugin output: do not ship
a second core-ID panel inside the app alongside the built-in plugin. Excluding the
replacement from the app is one option; retaining a distinct app product requires
an explicit reason and its own identity.

An ID transition affects more than the manifest. Audit target discovery, archive
validation, build/public asset paths, version sources, release components/tags,
renderer/chart registries, suggestions, provisioning, docs, tests, and catalog
configuration. Search both the old ID and ID-format assumptions. Check emitted manifests against resolved registry metadata; source manifests may
retain a distinct app/protocol identity. Never infer catalog/signing eligibility
from a successful local build.

## 3. Establish parity and compatibility

Build a concise acceptance map: implemented and verified, implemented but unproven,
missing, or an accepted deviation. Cover defaults, reductions, field selection,
formatting, colors, labels, legend and tooltip interactions, links, suggestions,
empty/error states, resize behavior, accessibility, and relevant performance limits.
Do not import unrelated enhancements merely because the local implementation offers
them; define the standalone panel's intended surface.

Use saved core dashboards to test panel lookup and option/migration compatibility.
The same plugin ID does not prove options or field overrides mean the same thing.
Test reload/save round trips and supported schema versions. Preserve known-good
behavior and document intentional deviations rather than claiming parity from
screenshots alone. Follow the repository's testing and canvas snapshot guidance.

## 4. Integrate with the existing build and release system

Read [DEVELOPING.md](../../../DEVELOPING.md) for package and standalone conventions,
[plugin metadata guidance](../../commands/plugin-metadata.md) for catalog metadata,
and [RELEASES.md](../../../.github/actions/RELEASES.md) for release mechanics.

Prefer the discovered target model over a panel-specific workflow. For ECharts,
use `plugin-ci.json` and its standalone generator; for independent packages use
workspace discovery and package scripts. Verify that the current generator can
represent the target's identity and manifest path before relying on it. Fix a
specific unsupported assumption rather than adding an unrelated abstraction.

Wire the component's own version, changelog, source paths, shared release inputs,
and publishing adapter through `plugin-ci.json`. Add `release` metadata and run
`sync-releases.mjs` when GitHub releases are ready to be enabled; build discovery and manual
catalog publishing can exist without that registration. Generate static choices and adapters using
the repository scripts, then run their drift checks. Keep catalog publication and
provisioned rollout explicit. A new core replacement is not automatically ready
for broad rollout merely because its packaging works.

Validate the actual archive, its ID/version, assets and checksums, not just routing
metadata or a webpack exit code. Include ID rejection tests when changing package
identity rules. Exercise installation and core replacement in a dedicated test
instance using the package's browser-testing instructions. Do not alter the user's
running Grafana instance as a side effect of a build or rename.

## 5. Deliver and hand off

Keep implementation, compatibility evidence, and release operations distinct.
Use small PRs with relevant issue links. Use closing keywords only when every
acceptance criterion is met; retain non-closing references for partial work.
Record validation, outstanding blockers, and the next concrete step in the panel's
existing doc/issue. Recheck upstream before final release sign-off.

Use [release-plugin](../release-plugin/SKILL.md) for release preparation, status,
publishing, and recovery. A request to migrate a panel does not by itself authorize
publishing, enabling replacement on shared stacks, or deleting releases/tags.
Before an authorized identity cleanup, inventory exact tags, draft/assets, and
catalog entries per environment. Prefer transitioning release configuration before
cleanup so automation cannot recreate the old identity. Never delete historical
artifacts based solely on their name; preserve existing authorization boundaries.
