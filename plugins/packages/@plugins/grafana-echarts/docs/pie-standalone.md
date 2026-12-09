# Standalone Pie panel

The standalone artifact uses the existing `grafana-echartsparttowhole-panel` identity and part-to-whole entry point. It includes the Pie and Funnel variants. The app retains its nested panel.

Run commands from `plugins/`:

```sh
pnpm --filter @plugins/grafana-echarts run package:standalone pie
GRAFANA_PORT=4015 GRAFANA_CONTAINER_NAME=pie-434-4015 GRAFANA_VERSION=13.1.0 pnpm --filter @plugins/grafana-echarts run server:standalone pie
```

Choose a free port and a unique container name. The stack provisions the part-to-whole demonstrations and only mounts the standalone build. Restart Grafana after manifest changes. Open the Pie parity dashboard and verify slices, legend, tooltip, and editor options. Build again before browser checks. Do not run app or Relations builds while this stack uses `dist`.

The archive contains one directory named after the plugin ID and a SHA-256 checksum. Packaging rejects an app or Relations build and missing required files.

## Release and signing

`src/modules/part-to-whole/package.json` owns the version. Release Please creates the independent `grafana-echartsparttowhole-panel/vVERSION` tag. The CI target in `plugin-ci.json` builds and validates the artifact. The release workflow is configured to sign, validate, and attach the plugin archive. Release completion is currently blocked: the validator exits with code 1 on a rule about `src/renderer/parseSpec.ts:71`, as reported in PR #470. The shared validator failure must be fixed before a Pie release can finish. Signing requires the configured release credentials and environment approvals; local development uses an unsigned build. Do not distribute a local unsigned build as a signed release.

For manual signing, build first, run the package sign script with the approved signing credentials, then run `archive:standalone pie` to include the signature. See `.github/actions/RELEASES.md` for release prerequisites. Catalog publication is not automatic for this panel. The panel has its own Release Please config, `release-please-config.part-to-whole.json`, so a `feat` or `fix` in shared code counts for its release.

## First release prerequisite

Before this PR merges, a maintainer must push the baseline tag `grafana-echartsparttowhole-panel/v0.1.0` on a commit of `main`. No GitHub release is required. This matches the Renderer baseline procedure in `.github/actions/RELEASES.md`. Without the tag, Release Please proposes `0.2.0` with historical directory commits in its notes; the hand-written `0.1.0` entry does not ship. The baseline marks previous history; it does not publish a `0.1.0` artifact.
