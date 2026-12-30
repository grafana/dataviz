# Renderer playground

Run commands from `plugins/`. Both builds pack the local renderer and consume its npm exports.

- `pnpm playground` serves the editor at <http://127.0.0.1:4176/>. See the [local setup](../../@plugins/grafana-echarts/docs/renderer.md#panel-playground).
- `pnpm --filter @tooling/renderer-playground run build:pages` writes the production build to `packages/@tooling/renderer-playground/dist/playground/`. Serve the `dist` directory and open `/playground/` to preview it.

## GitHub Pages

Select **GitHub Actions** under **Settings → Pages → Build and deployment**. Renderer CI tests the production build under `/dataviz/playground/`. The Renderer playground workflow publishes [the playground](https://grafana.github.io/dataviz/playground/) on relevant pushes to main. Run it manually on main after enabling Pages to publish without a code change.

The artifact replaces the entire repository Pages site. Include any future sites in the same artifact.
