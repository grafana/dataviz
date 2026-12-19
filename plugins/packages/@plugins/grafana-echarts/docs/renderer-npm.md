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
spec. Targets order results and do not filter fields.

## Field presentation

Put field defaults directly on `spec`. Use `overrides` to change individual fields by name. This preview explores a change to [GVS ADR-0001](https://github.com/grafana/grafana-viz-spec/blob/7b62ccc0/docs/adr/0001-spec-is-structure-fieldconfig-is-presentation.md) proposed in ADR-0055.

Try this `spec` with the service traffic example.

```json
{
  "vizType": "line",
  "unit": "reqps",
  "thresholds": {
    "mode": "absolute",
    "show": "line+area",
    "steps": [
      { "value": null, "color": "green" },
      { "value": 100, "color": "red" }
    ]
  },
  "overrides": [
    { "field": "Search", "displayName": "Search traffic" },
    { "field": "Catalog", "visibility": { "legend": false } }
  ]
}
```

Defaults and overrides accept `unit`, `decimals` (0–15), `domain`, `color`, `thresholds`, and `mappings`. Use `noValue` for missing values except on graph, Sankey and chord charts. Mappings support exact values, ranges, regular expressions and special values.

Set `color` on the spec or a field override. The preview exposes these schemes without requiring a Grafana feature flag.

- `{"mode":"palette-categorical-next","assignment":"seriesName"}` keeps colors stable when series move. Also available are `palette-categorical-next-2`, `palette-categorical-next-3` and `palette-colorblind`. Categorical assignment accepts `seriesIndex`, `seriesName` or `value`. Value assignment hashes numeric inputs from the Grafana 13.3 color calculator into the base palette. It does not distinguish raw strings or generate extra shades.
- `{"mode":"continuous-viridis","reverse":true}` reverses the ramp. All continuous schemes accept `reverse`, including `continuous-magma`, `continuous-plasma`, `continuous-inferno` and `continuous-cividis`.
- For pie and donut, `{"mode":"gradient","fixedColor":"green","gradientColorTo":"red"}` assigns colors by descending slice rank, independently of display order.

Use `domain.min` and `domain.max` to supply explicit bounds. For missing bounds, `domain.infer` defaults to `"shared"` across numeric fields. Choose `"perField"` for independent calculations. An override inherits each omitted setting. This controls field ranges for values such as gauge fills and colors. Fields sharing a chart axis keep that axis.

```json
{
  "vizType": "gauge",
  "domain": { "min": 0, "infer": "perField" },
  "overrides": [{ "field": "Search", "domain": { "max": 500 } }]
}
```

Earlier preview documents must move `min` and `max` under `domain` and replace `fieldMinMax: true` with `domain.infer: "perField"` or `false` with `"shared"`. The Grafana import adapter converts these automatically. Channel-specific bounds such as `scales.y.softMax` stay in place.

The null step sets the base color. Percentage thresholds use the field range, so a step of `0.8` marks 80% of that range. Cartesian guides support `off`, `line`, `dashed`, `area`, `line+area` and `dashed+area`. A rule can set just `thresholds.show` to reuse existing steps. Set `color.mode` to `"thresholds"` for threshold-based coloring.

Only overrides accept literal `displayName` and `visibility`. Set `viz`, `legend` and `tooltip` independently. Rules use Grafana's by-name matcher in array order.

**Breaking preview change.** Earlier documents must move `fieldConfig.defaults` up to `spec` and convert matcher rules. Both npm entries export `fromGrafanaFieldConfig` for this migration. It rejects unsupported properties, duplicate property IDs and other matcher types. The renderer rejects embedded `fieldConfig`, even when supplied alone.

```ts
import { fromGrafanaFieldConfig } from '@grafana/viz-renderer/standalone';

const spec = { vizType: 'line', ...fromGrafanaFieldConfig(panel.fieldConfig) } as const;
```

## Chart settings

Start with `vizType`. In the playground, press Ctrl+Space inside `spec` to see
settings for that chart. Press Tab to accept a suggestion and format it in place.
With the menu closed, Tab indents as usual. The preview uses a single chart as shorthand for a
[GVS mark](https://github.com/grafana/grafana-viz-spec/blob/7b62ccc0/packages/viz-spec/schema/v0alpha1/spec.schema.json#L253).
View settings such as `legend` and `tooltip` and mark settings such as `sort` and
`displayLabels` sit beside `vizType`. The preview adds `options` for native panel settings.

Use `fill.opacity` for interiors or the area beneath a line. Use `stroke.width` (whole pixels), `stroke.opacity` and `stroke.style` (`solid`, `dashed`, `dotted`) for lines or outlines. Omitted settings retain chart defaults. Bar width stays under `options.bar.width`.

```json
{ "vizType": "bar", "fill": { "opacity": 0.8 }, "options": { "bar": { "width": 0.6 } } }
```

```json
{
  "vizType": "line",
  "stroke": { "width": 3 },
  "overrides": [{ "field": "Search", "fill": { "opacity": 0.2 }, "stroke": { "style": "dashed" } }]
}
```

**Preview migration.** Express opacity and percentages as fractions from 0 to 1. Divide earlier whole percentages by 100, including bar widths, fill opacities, pie radii and centers, funnel sizes, stream padding, map padding and percentage threshold steps. For example, 1 now means 100%. Already fractional values such as edge opacity and group width stay unchanged. Absolute thresholds, data values, angles and pixel sizes keep their original units.

Bar width spans 0.01–1 of a category band or histogram bucket, or 0.1–1 of a gauge radius. Stream boundary gaps accept 0–0.4. Histogram width leaves the bucket boundaries and
hover area unchanged. Point size uses pixels.

Use the displayed series or mark name for renderer-specific overrides.

- Line, bar, scatter, effect scatter, bubble, pie, donut, funnel, graph, radar, box plot and candlestick support both groups, including overrides.
- Box plot fill affects the box interior. Its outline, whiskers and median share a stroke. Mean and outlier markers stay unchanged. Candlestick paint applies to both rising and falling candles. Painted candles use individual shapes instead of the large-data line shortcut.
- Graph, Sankey and chord paint targets nodes. Links keep their own colors and opacity. On Sankey and chord, `fill.opacity` fades the entire node, including its outline. Use `stroke.width` and `stroke.style` for the outline.
- Histogram, state timeline and status history support fill opacity and stroke width, including overrides. Streamgraph supports those two settings globally. Parallel coordinates supports global strokes.

Move earlier `options.line.width`, `options.bar.borderWidth`, `options.pie.border.width` and `options.stream.borderWidth` to `stroke.width`. Move `fillOpacity` to `fill.opacity`, parallel line opacity to `stroke.opacity` and `options.line.style.fill` to `stroke.style` (rename `dash` to `dashed` and `dot` to `dotted`). Custom dash arrays have no equivalent in this preview.

For example, both pie and donut use the same family settings. Change just
`vizType` to switch between them.

```json
{ "vizType": "donut", "displayLabels": ["percent"], "options": { "pie": { "startAngle": 180 } } }
```

| Settings                                            | Chart types                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------ |
| `options.bar`                                       | bar, histogram, gauge                                              |
| `options.line`                                      | line, radar, parallel                                              |
| `options.point`                                     | line, scatter, effectScatter, radar, bubble (maxSize)              |
| `options.cartesian`                                 | line, bar, scatter, effectScatter, candlestick, boxplot            |
| `options.pie`                                       | pie, donut                                                         |
| `options.hierarchy`                                 | treemap, sunburst                                                  |
| `options.node`, `options.edge`, `options.relations` | graph, sankey, chord                                               |
| `options.force`                                     | graph                                                              |
| `options.heatmap`                                   | heatmap, matrix                                                    |
| `options.stream`                                    | streamgraph, bubble                                                |
| `options.timeline`                                  | stateTimeline, statusHistory                                       |
| `options.<vizType>`                                 | boxplot, chord, funnel, gauge, histogram, map, radar, sankey, stat |

The build uses the same catalog as `chart-options.json` to generate TypeScript
types and validators. Each chart accepts only its own settings within a family.
For example, `bucketCount` belongs to histograms. Flame graphs share hierarchy legend and tooltip settings. When changing charts, remove incompatible settings before rendering.
The playground keeps the last valid chart visible while you edit.

### Arrangement and histogram settings

Use `stacking` on line, bar and histogram charts. Choose `none`, `normal` or `percent`. Line stacking requires a time axis. Try this with Service traffic.

```json
{ "vizType": "line", "stacking": "normal" }
```

Use `orientation` on category bars, stat, funnel, Sankey and parallel charts. Each accepts `horizontal` or `vertical`. Bars and stat also accept `auto`. For parallel coordinates this replaces `options.parallel.layout`.

**Preview migration.** Move nested `stacking` and `orientation` directly onto `spec`. Move `bucketCount`, `bucketSize`, `bucketOffset` and `combine` from `options.cartesian` to `options.histogram`. Rename `options.timeline.colWidth` to `options.timeline.columnWidth` on status history.

```json
{ "vizType": "histogram", "options": { "histogram": { "bucketCount": 12 } } }
```

### Shorter setting names

Use `legend.mode` with `list`, `table` or `none`. This replaces both `showLegend` and `displayMode`. Both the legend and tooltip accept `{ "mode": "none" }`. Use `legend.facetedFilter` where available.

The preview translates these names to the existing Grafana panel settings. Earlier preview documents need to switch to the new paths.

| Earlier setting                                                                               | Current setting                        |
| --------------------------------------------------------------------------------------------- | -------------------------------------- |
| `axes.y.gridShow`, `axes.y.borderShow`                                                        | `axes.y.grid`, `axes.y.border`         |
| `scales.y.log`, `scales.y.centeredZero`                                                       | `scales.y.base`, `scales.y.centerZero` |
| `options.radar.radarShape`                                                                    | `options.radar.shape`                  |
| `options.cartesian.boxplotShowMean`                                                           | `options.boxplot.showMean`             |
| `options.heatmap.heatmapColorScheme`                                                          | `options.heatmap.color.scheme`         |
| `options.relations.relationsNodeSize`                                                         | `options.node.size`                    |
| `options.relations.relationsGravity`                                                          | `options.force.gravity`                |
| `options.relations.relationsSankeyLinkOpacity`, `options.relations.relationsChordLinkOpacity` | `options.edge.opacity`                 |

Pie and donut share label and border styling. Funnel uses `options.funnel.labels.position`. The editor lists the available keys for each chart.

```json
{
  "vizType": "pie",
  "options": {
    "pie": {
      "labels": { "position": "outside", "avoidOverlap": true },
      "border": { "width": 2, "radius": 4 }
    }
  }
}
```

### Axes, scales, performance and visibility

Set tick and label styling under `axes` and numeric ranges and distributions under `scales`. For example, use this `spec` with the line example to draw a right-hand log axis and turn off the whole legend and tooltip.

```json
{
  "vizType": "line",
  "axes": { "y": { "placement": "right", "label": "Requests" } },
  "scales": { "y": { "type": "log", "base": 10 } },
  "performance": { "downsampling": false },
  "legend": { "mode": "none" },
  "tooltip": { "mode": "none" }
}
```

**Preview migration.** Move `options.axes` and `options.scales` directly onto `spec`. Move `options.cartesian.performance.downsampling` to `spec.performance.downsampling` for lines. Omit it for other charts. Keep point visibility in `options.point.show`. Remove animation settings, including graph layout animation. Motion is reserved for a future extension.

Move Cartesian `xTickRotate` and `xTickLabelSpacing` to `axes.x.tickRotation` and `axes.x.tickSpacing`. Log bases can be 2 or 10. Histograms support only `softMax` on the count scale. Heatmaps and matrices can hide the color scale with `scales.color.placement` set to `"none"`.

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
