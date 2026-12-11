# Standalone Pie panel

The standalone artifact uses the core `piechart` identity and the part-to-whole entry point. It includes the Pie and Funnel variants. The app retains its distinct nested panel identity. This identity change does not establish option compatibility or enable core replacement.

Run commands from `plugins/`:

```sh
pnpm --filter @plugins/grafana-echarts run package:standalone pie
GRAFANA_PORT=4015 GRAFANA_CONTAINER_NAME=pie-434-4015 pnpm --filter @plugins/grafana-echarts run server:standalone pie
```

Choose a free port and a unique container name. The stack mounts the standalone build and enables it through the mounted Grafana ini file. The stack defaults to Grafana 13.3.0. Set `GRAFANA_VERSION` to override it. Open the **Standalone Pie** dashboard and inspect its Pie and Donut panels. Verify slices, legend, tooltip, and editor options. Build again before browser checks. Do not run app or Relations builds while this stack uses `dist`.

The archive contains one directory named after the plugin ID and a SHA-256 checksum. Packaging rejects an app or Relations build and missing required files.

## Identity and releases

`plugin-ci.json` declares the standalone distribution ID `piechart` and its name and description overrides. Webpack resolves that manifest before selecting public paths, banners, and copied metadata. The shared source manifest retains its original identity for the app and renderer contract. Never rewrite only the manifest in a completed ZIP.

`src/modules/part-to-whole/package.json` owns the standalone version. Release Please uses the `piechart` component and watches `.releases/piechart` impact records rather than the source module. Version metadata alone is excluded from release attribution; catalog publishing and provisioned rollout are separate policies. Release validation must still pass before assets are published. No release, signing operation, or deployment is performed by changing this configuration.

For a releasable Pie change, include a Markdown file outside `.releases/piechart/metadata/` in the same conventional commit as the source change. For example, a `fix(pie): preserve slice colors` commit can add `.releases/piechart/preserve-slice-colors.md` with the text “Preserve slice colors after a data refresh.” Release Please uses the changed path to attribute the commit and the commit message to determine the bump.

The previous standalone tag is `grafana-echartsparttowhole-panel/v0.3.0`. Check that the first `piechart` release exceeds 0.3.0 before merging its release PR.
