# @grafana/viz-renderer

Render a Grafana viz spec in a browser. Supply a panel and its query data in the
[Grafana viz contract](https://github.com/grafana/viz-contract) format.
The renderer does not query a datasource.

## Experimental input

The panel format will change. Persist the `Visualization` resource with its
`apiVersion`. Its `spec` is the panel configuration. Keep query results and
the time range separate. Pin the package version during this preview.

This package follows Grafana's dashboard resource conventions. The proposed
`Visualization` kind is local to the renderer. It has no Grafana API endpoint.
Optional `metadata` is ignored. The renderer selects the internal contract
version. An unsupported `apiVersion`, wrong `kind`, or missing `spec` throws
a `TypeError` before the chart changes.

## Standalone

Install the package with `npm install @grafana/viz-renderer`. Use a browser bundler.
For server-rendered apps, import the module after the element mounts in the browser.

```js
import { render } from '@grafana/viz-renderer/standalone';

export function mountChart(element, panel, context) {
  element.style.height = '360px';
  const resource = { apiVersion: 'visualization.grafana.app/v0alpha0', kind: 'Visualization', spec: panel };
  return render(element, resource, context, { onState: console.log });
}
```

Pass `{ timeRange: { from, to }, capturedAt, data }` as the context.
Use Unix milliseconds for all three timestamps. Set `data` to a Grafana
[`DataFrame[]`](https://grafana.com/developers/plugin-tools/key-concepts/data-frames).
For example, use `data: panelData.series`. Give each frame a `refId` for
panels with multiple targets. Without a frame ID, the renderer uses the
only target's ID or `A` when there are no targets.

Use `data: []` for no frames. Pass query failures separately, for example
`errors: { B: 'Query timed out' }`. The context also accepts `theme`,
`timeZone`, and `notices`.

Call `chart.update(nextContext)` with a complete new snapshot on refresh.
Use `chart.update(nextContext, nextResource)` to replace the saved panel too.
Call `chart.destroy()` on unmount.

This entry includes React, Grafana UI, and the icon cache. It uses a read-only
text view for table cell inspection. It does not load Grafana fonts.

## Share host packages

Import `render` from `@grafana/viz-renderer` to use the host's React, React DOM,
`@grafana/ui`, `@grafana/data`, and `@emotion/css`. Install all five packages
in the ranges in `peerDependencies`. npm treats them as optional for standalone users.
Configure the bundler for Grafana UI CSS and extensionless imports.
For offline use, preload `@grafana/viz-renderer/icons.json` into the same
`react-inlinesvg` cache as Grafana UI before rendering.

The renderer manifest describes the shared bundle only.
