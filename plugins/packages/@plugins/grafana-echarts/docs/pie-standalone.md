# Standalone Pie panel

The standalone artifact uses the core `piechart` identity and the part-to-whole entry point. It includes the Pie and Funnel variants. The app retains its distinct nested panel identity. This identity change does not establish option compatibility or enable core replacement.

Run commands from `plugins/`:

```sh
pnpm --filter @plugins/grafana-echarts run package:standalone pie
GRAFANA_PORT=4015 GRAFANA_CONTAINER_NAME=pie-434-4015 GRAFANA_VERSION=13.1.0 pnpm --filter @plugins/grafana-echarts run server:standalone pie
```

Choose a free port and a unique container name. The stack mounts the standalone build, but its provisioned demonstrations retain the app identity. For core-replacement testing, use an isolated instance, opt into `as_external` as described below, and adapt a test dashboard to panel type `piechart`. Verify slices, legend, tooltip, and editor options. Build again before browser checks. Do not run app or Relations builds while this stack uses `dist`.

The archive contains one directory named after the plugin ID and a SHA-256 checksum. Packaging rejects an app or Relations build and missing required files.

## Identity and releases

`plugin-ci.json` declares the standalone distribution ID `piechart` and its name and description overrides. Webpack resolves that manifest before selecting public paths, banners, and copied metadata. The shared source manifest retains its original identity for the app and renderer contract. Never rewrite only the manifest in a completed ZIP.

`src/modules/part-to-whole/package.json` owns the standalone version. Release Please uses the `piechart` component and watches `.releases/piechart` impact records rather than the source module. Version metadata alone is excluded from release attribution; catalog publishing and provisioned rollout are separate policies. Release validation must still pass before assets are published. No release, signing operation, or deployment is performed by changing this configuration.

The old experimental standalone tags were retired. Do not recreate them or merge old-ID release PRs such as [#638](https://github.com/grafana/dataviz/pull/638). Review the first release under the new component and its baseline before merging it.

The app's provisioned examples retain their source plugin identity. Testing the standalone core replacement requires an isolated instance with the external artifact installed and `[plugin.piechart] as_external = true`, using dashboards whose panel type is `piechart`. This repository change does not enable that setting. See [Grafana configuration](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#as_external). Restart Grafana after manifest or configuration changes.
