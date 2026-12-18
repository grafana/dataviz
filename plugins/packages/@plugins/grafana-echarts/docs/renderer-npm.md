# @grafana/viz-renderer

Render charts in a browser. The host supplies Grafana data frames.
This preview has no datasource client or dependency on a separate Viz Spec checkout.

## Experimental input

Save the resource with its API version. Keep the data and time range separate.
The schema will change. Pin the package version during this preview.

`VisualizationSpec` describes what a host can save. It accepts either an
`ExplicitSpec` with a required `vizType` or an `IntentSpec` with a `task` and optional
`vizType`. The preview renders only `ExplicitSpec`. Both `render` and `update` throw
a `TypeError` for any spec containing `task`, even with an explicit chart type.
Hosts can check `'task' in resource.spec` and preserve the document until the
intent extension is available.

Choose a `vizType` that matches the supplied frames. Each panel uses its own field conventions.

| `vizType`                        | Example input                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------- |
| `line`                           | Time and numeric series                                                             |
| `bar`                            | String categories or time and numeric series                                        |
| `scatter`, `effectScatter`       | Time and numeric series drawn as points                                             |
| `histogram`                      | Numeric samples for bucket counts                                                   |
| `candlestick`                    | Time and numeric fields named `open`, `high`, `low`, `close`                        |
| `boxplot`                        | Categories and numeric fields named `min`, `q1`, `median`, `q3`, `max`              |
| `pie`, `donut`, `funnel`         | String categories and one numeric value per row                                     |
| `treemap`, `sunburst`            | String fields for path levels and a numeric weight                                  |
| `flamegraph`                     | Depth-first rows with `level`, `label`, `value` and `self`                          |
| `radar`, `parallel`, `matrix`    | Row labels and numeric columns (at least three for radar)                           |
| `graph`, `sankey`, `chord`       | String `source` and `target` with numeric `value`. Use an acyclic graph for Sankey. |
| `heatmap`                        | Time and numeric bucket counts                                                      |
| `map`                            | Numeric latitude and longitude for markers                                          |
| `streamgraph`, `bubble`          | Time and numeric series                                                             |
| `gauge`, `stat`                  | Numeric fields, reduced to one value per field                                      |
| `stateTimeline`, `statusHistory` | Time and one or more state fields                                                   |

New numeric series can appear on refresh.
There is no field selection,
general planner or extension support. Unsupported spec properties and choices
throw a `TypeError` before the current chart changes.

The optional `title` and `targets` (query reference IDs only) belong to the saved
spec. Targets order results and do not filter fields. Following [GVS ADR-0001](https://github.com/grafana/grafana-viz-spec/blob/7b62ccc0/docs/adr/0001-spec-is-structure-fieldconfig-is-presentation.md),
keep field presentation in `fieldConfig`. The preview stores this object inside
the saved panel spec. GVS panel models place it alongside `options.spec`.

Both `fieldConfig.defaults` and `byName` override properties accept `unit`,
`decimals` (0–15), `min`, `max`, `fieldMinMax`, `color`, `thresholds` and `mappings`.
Use `fieldMinMax: true` to calculate a separate range for each numeric field.
Use `noValue` for missing values except on graph, Sankey and chord charts.
Mappings support exact values, ranges, regular expressions and special values.

For example, add this to `spec.fieldConfig.defaults` to label zero values.

```json
{ "mappings": [{ "type": "value", "options": { "0": { "text": "Offline" } } }] }
```

To color the regional
orders bars by value, add this to `spec.fieldConfig.defaults`.

```json
{
  "color": { "mode": "thresholds" },
  "thresholds": {
    "mode": "absolute",
    "steps": [
      { "value": null, "color": "green" },
      { "value": 40, "color": "red" }
    ]
  }
}
```

The null step sets the base color. Percentage thresholds use the field range.
For a fixed color use `"color": { "mode": "fixed", "fixedColor": "#5794F2" }`.

Use `displayName` only in a `byName` override. For example, add this to
`spec.fieldConfig` in the latency example to rename one series. Other series
keep their automatic labels. The renderer treats the string literally.
[Template interpolation is tracked separately](https://github.com/grafana/dataviz/issues/1120).

```json
{
  "overrides": [
    {
      "matcher": { "id": "byName", "options": "p95" },
      "properties": [{ "id": "displayName", "value": "95th percentile" }]
    }
  ]
}
```

## Chart settings

Start with `vizType`. In the playground, press Ctrl+Space inside `spec` to see
settings for that chart. The preview uses a single chart as shorthand for a
[GVS mark](https://github.com/grafana/grafana-viz-spec/blob/7b62ccc0/packages/viz-spec/schema/v0alpha1/spec.schema.json#L253).
View settings such as `legend` and `tooltip` and mark settings such as `sort` and
`displayLabels` sit beside `vizType`. The preview adds `options` for native panel settings.

Style each mark under its own key. Multiple groups can be used together.

```json
{ "vizType": "bar", "options": { "bar": { "width": 60 } } }
```

```json
{ "vizType": "line", "options": { "line": { "width": 3 }, "point": { "size": 6 } } }
```

Bar width is a percentage of a category band or histogram bucket (1–100), or
of a gauge radius (10–100). Histogram width leaves the bucket boundaries and
hover area unchanged. Line width and point size use pixels. Use
`options.line.style.fill` for solid, dashed (`dash`) or dotted (`dot`) lines.
Earlier preview documents must move `options.cartesian.barWidth` to
`options.bar.width`, `lineWidth` to `options.line.width` (or `options.bar.borderWidth`
on bars), and `pointSize` to `options.point.size`.

For example, both pie and donut use the same family settings. Change just
`vizType` to switch between them.

```json
{ "vizType": "donut", "displayLabels": ["percent"], "options": { "pie": { "startAngle": 180 } } }
```

| Settings            | Chart types                                                        |
| ------------------- | ------------------------------------------------------------------ |
| `options.bar`       | bar, histogram, gauge                                              |
| `options.line`      | line, radar, parallel                                              |
| `options.point`     | line, scatter, effectScatter, radar, bubble (maxSize)              |
| `options.cartesian` | line, bar, scatter, effectScatter, histogram, candlestick, boxplot |
| `options.pie`       | pie, donut                                                         |
| `options.hierarchy` | treemap, sunburst                                                  |
| `options.relations` | graph, sankey, chord                                               |
| `options.heatmap`   | heatmap, matrix                                                    |
| `options.stream`    | streamgraph, bubble                                                |
| `options.timeline`  | stateTimeline, statusHistory                                       |
| `options.<vizType>` | funnel, gauge, map, parallel, radar, stat                          |

The build uses the same catalog as `chart-options.json` to generate TypeScript
types and validators. Each chart accepts only its own settings within a family.
For example, `bucketCount` belongs to histograms. Flame graphs share hierarchy legend and tooltip settings. When changing charts, remove incompatible settings before rendering.
The playground keeps the last valid chart visible while you edit.

### Axes, scales and visibility

Set tick and label styling under `options.axes` and numeric ranges and distributions under `options.scales`. For example, use this `spec` with the line example to draw a right-hand log axis and turn off the whole legend and tooltip.

```json
{
  "vizType": "line",
  "options": {
    "axes": { "y": { "placement": "right", "label": "Requests" } },
    "scales": { "y": { "type": "log", "log": 10 } }
  },
  "legend": { "showLegend": false },
  "tooltip": { "mode": "none" }
}
```

Move Cartesian `xTickRotate` and `xTickLabelSpacing` to `options.axes.x.tickRotate` and `options.axes.x.tickLabelSpacing`. Log bases can be 2 or 10. Histograms support only `softMax` on the count scale. Heatmaps and matrices can hide the color scale with `options.scales.color.placement` set to `"none"`.

For individual series, add a rule to `fieldConfig.overrides`. Only overrides accept `custom.hideFrom`. Set any of `viz`, `legend` and `tooltip` independently. This rule hides Search from the legend while keeping its line visible.

```json
{
  "matcher": { "id": "byName", "options": "Search" },
  "properties": [{ "id": "custom.hideFrom", "value": { "legend": true } }]
}
```

## Standalone

Install the local tarball with `npm install <path-to-tarball>`. Use a browser
bundler. Import the module after the document body exists. Save only `resource`.
The resource has no Grafana API endpoint. Optional metadata is ignored.

```js
import { render } from '@grafana/viz-renderer/standalone';

const container = document.createElement('div');
container.style.height = '360px';
document.body.append(container);

// Persist this resource.
const resource = {
  apiVersion: 'visualization.grafana.app/v0alpha0',
  kind: 'Visualization',
  spec: { vizType: 'line' },
};

// Supply a fresh snapshot for each query run.
const to = Date.now();
const from = to - 5 * 60_000;
const times = Array.from({ length: 6 }, (_, i) => from + i * 60_000);
const frame = {
  length: times.length,
  fields: [
    { name: 'Time', type: 'time', config: {}, values: times },
    { name: 'Search', type: 'number', config: {}, values: [32, 41, 38, 55, 48, 62] },
    { name: 'Checkout', type: 'number', config: {}, values: [12, 18, 15, 22, 19, 28] },
    { name: 'Catalog', type: 'number', config: {}, values: [45, 38, 51, 44, 61, 54] },
  ],
};

const context = {
  timeRange: { from, to },
  capturedAt: to,
  data: [frame],
};
const chart = render(container, resource, context);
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
