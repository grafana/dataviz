# Renderer playground

Run commands from `plugins/`. Both builds pack the local renderer and consume its npm exports.

- `pnpm playground` serves the editor at <http://127.0.0.1:4176/>. See the [local setup](../../@plugins/grafana-echarts/docs/renderer.md#panel-playground).
- `pnpm --filter @tooling/renderer-playground run build:pages` writes the production build to `packages/@tooling/renderer-playground/dist/playground/`. Serve the `dist` directory and open `/playground/` to preview it.

## GitHub Pages

Select **GitHub Actions** under **Settings → Pages → Build and deployment**. Renderer CI tests the production build under `/dataviz/playground/`. The Renderer playground workflow publishes [the playground](https://grafana.github.io/dataviz/playground/) on relevant pushes to main. Run it manually on main after enabling Pages to publish without a code change.

The artifact replaces the entire repository Pages site. Include any future sites in the same artifact.

## Chart profiles

The **Chart profiles** scenarios show where each ECharts chart uses CPU time in Grafana. The table below the flame graph links each function of the plugin to its source at the recorded commit. A function that the compiler adds, such as `_object_spread`, has no link. The profiles come from CI runners with different speeds, so do not use them to compare the speed of two commits.

The Chart profiles workflow records the charts each day and uploads the `chart-profiles` artifact. Then it runs the Renderer playground workflow, which adds the latest artifact from main to the site. Without an artifact, the playground has no profiles. If the download fails, the deployment stops and the site keeps the profiles that it has.

To see your own profiles, [record them](../../@plugins/grafana-echarts/lgtm/README.md#cpu-and-memory-profiles-of-the-charts) with `PROFILE_DIR=../../@tooling/renderer-playground/profiles`, then run `pnpm playground`. Git ignores this directory.
