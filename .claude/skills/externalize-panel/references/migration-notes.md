# Externalization lessons and migration handoff

These notes distinguish durable rules from dated observations. Recheck live state
before using an observation to justify a change or deletion.

## Mechanism and sources

- [Canvas's external manifest](https://github.com/grafana/grafana-canvas-panel/blob/main/src/plugin.json)
  uses `id: canvas`. The repository name is not the runtime plugin ID.
- Grafana's [`as_external` configuration](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#as_external)
  selects an installed external implementation in place of a core plugin. Inspect
  the current [loader filter](https://github.com/grafana/grafana/blob/main/pkg/services/pluginsintegration/pipeline/steps.go)
  and [external-plugin check](https://github.com/grafana/grafana/blob/main/pkg/services/pluginsintegration/pluginexternal/check.go)
  for the supported version. Do not assume a generic alias mechanism is equivalent.
- `plugin-ci.json` is repository automation input. Runtime identity and presentation
  come from the built plugin manifest. A name/description change cannot redirect
  dashboards that reference a different ID.
- App and standalone builds can share source and a manifest. Changing that manifest
  can change both products. Check nested plugin discovery, copy patterns, and the
  resulting app archive, not only the standalone entry point.
- Packaging support and release-policy configuration are not proof of semantic
  parity, successful signing, validator acceptance, installation, or deployment.

## Pie handoff — observed 2026-12-07

User decisions:

- No dashboards or other consumers currently rely on the experimental
  `grafana-echartsparttowhole-panel` ID. Do not add a legacy alias solely for it.
- Replacement identity is the core ID `piechart`. The standalone build, archive command, and target registry use it.
  Source metadata, app examples, and the renderer retain the original nested ID.
  Validated `manifest` overrides generate standalone metadata before webpack;
  the app continues to include its distinct nested panel.
- No authorization was given to enable Pie replacement or deploy it as part of
  this guidance work.

Confirmed cleanup:

- Deleted remote `grafana-echartsparttowhole-panel/v0.1.0` tag (previous commit
  `4f0f9662e7d03bbe0a67af23b7712b634a1e58f0`).
- Deleted remote `grafana-echartsparttowhole-panel/v0.2.0` tag (previous commit
  `9c5f1d41a7393227a0a9ed5dfcbb94836da21348`) and its empty draft release.
- Public catalog lookup returned 404. Dev/ops catalog entries were not verified
  or deleted. Do not report the old identity as absent from every registry.

The package remains at version 0.2.0. No new baseline tag or release was created.
Pie is registered under `.releases/piechart`; registration and its version mirror
alone do not request a release. Substantive changes generate reviewed target
impact records. Tests, docs, comments, and unrelated panels do not. Old-ID release
PRs such as [#638](https://github.com/grafana/dataviz/pull/638) remain obsolete.
Do not restore retired baseline tags. See `docs/pie-standalone.md` for isolated
core-replacement testing; no replacement has been activated by this work.

`package-panel.mjs` derives permitted panel IDs from the registry. Tests iterate
registered targets; adding another core ID needs metadata, not an ID exception.

The renderer retains the `grafana-echartsparttowhole-panel` wire identifier owned
by `@grafana/viz-contract`, matching the preserved source manifest. No protocol
alias is needed. Changing that protocol requires a separate contract update.

Track Pie work through [epic #432](https://github.com/grafana/dataviz/issues/432),
[dashboard migration #435](https://github.com/grafana/dataviz/issues/435),
[validator blocker #516](https://github.com/grafana/dataviz/issues/516), and
[release readiness #449](https://github.com/grafana/dataviz/issues/449).
The release-tooling PRs provide infrastructure; they do not close those behavioral
or release-validation requirements. New panels must discover their own issues.
