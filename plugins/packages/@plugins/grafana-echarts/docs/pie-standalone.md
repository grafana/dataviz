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

The dedicated `release-please-config.part-to-whole.json` tracks Pie and shared ECharts code. A `feat` or `fix` commit that touches an included path counts toward the Pie release. Release Please updates `src/modules/part-to-whole/package.json` and creates tags named `piechart/vVERSION`.

The dedicated manifest starts at 0.3.0, the version of the previous standalone tag, `grafana-echartsparttowhole-panel/v0.3.0`. The Pie configuration uses that tag’s commit as its bootstrap SHA so the first release notes start after 0.3.0. When the identity change lands, close the old [release PR #793](https://github.com/grafana/dataviz/pull/793) without merging it.

For manual signing, build first, run the package sign script with the approved signing credentials, then run `archive:standalone pie` to include the signature. See [release prerequisites](../../../../../.github/actions/RELEASES.md).
