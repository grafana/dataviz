# Known traps

Each item here cost time to find, fails with no error, and is not written in the code. Read the applicable section
before you change that area.

Other traps are written where they apply. Read these first:

| Area                                                  | Where                                              |
| ----------------------------------------------------- | -------------------------------------------------- |
| Canvas snapshots, Advanced options, `source`/`target` | [AGENTS.md](../AGENTS.md), "Silent failures"       |
| `showSymbol` and LTTB sampling                        | [performance.md](performance.md)                   |
| `series.labelLayout` needs the `LabelLayout` feature  | `src/lib/echarts/echarts.ts`                       |
| Graph edge labels: pan, zoom, and overlap             | `src/lib/echarts/relations/edgeLabels/register.ts` |
| Graph link color keywords                             | `src/lib/echarts/relations/options/linkColor.ts`   |
| Axis-aligned graph edges that move off their nodes    | `src/lib/echarts/relations/options/layout.ts`      |
| Hover emphasis and the pinned tooltip                 | `src/lib/components/tooltip/useEChartsTooltip.ts`  |
| Ad hoc filter buttons in the tooltip                  | `src/lib/echarts/tooltip/types.ts`                 |

## ECharts

### A chord `gradient` ribbon uses the geometry of the previous render

In ECharts 6.1.0, `ChordEdge.updateData` calls `applyEdgeFill` before `graphic.updateProps(el, { shape })` on each
render after the first. The gradient branch of `applyEdgeFill` reads the shape of the ribbon. Thus, the gradient axis
comes from the previous geometry.

After a resize, the axis can be outside the ribbon. The full ribbon then shows one end color.

The `source` and `target` colors do not have this problem. `ChordEdge` reads them from the final node color when it
draws.

Source: `node_modules/echarts/lib/chart/chord/ChordEdge.js`.

### Do not delay the hover focus

Do not add a throttle, a debounce, or a timer to the adjacency fade of the relations family.

A delay was built to stop the fade when the cursor moves across many nodes. The delay decreased the repaints, but the
panel felt slow and broken at each tested value. The delay was removed.

The correction in `settleFocus` runs in a microtask. It has no delay. Keep it. If the fade flickers again, find what
the panel repaints.

### How to test a pinned focus

- Move the cursor to an empty area between two hovers. A move from one element directly to a different element sends
  `mouseout` first, and that event can hide a defect in the `mouseover` path.
- Do not press Escape to remove the pin in kiosk mode. Escape closes kiosk mode in Grafana, the page layout changes,
  and pixel counts before and after are not comparable. Click outside the tooltip.
- To measure the fade, count the fully opaque pixels for each node color. A blurred node has a low opacity.

## Grafana

### Fixed node positions need `relationsLayout: "none"`

`getGraphLayout` selects the `none` layout from `fixedX` and `fixedY` only when `relationsLayout` is not set. The
option has a registered default of `force`, so a panel from the editor always has a value.

If a panel JSON sets `fixedX` and `fixedY` on each node, set `"relationsLayout": "none"` in the same JSON.

### `convertFieldType` to `string` adds quotes to a string field

The `convertFieldType` transformation with `destinationType: "string"` puts literal double quotes around each value of
a field that is already a string. `Sales` becomes `"Sales"`.

Legend visibility (`hideSeriesFrom`) and `byName` color overrides compare the name. The name with quotes does not
match, so all pie slices are hidden and the color overrides have no effect.

Do not add this transformation to a string field in a provisioned dashboard.

### `addMultiSelect` needs the two generic arguments

`PanelOptionsEditorBuilder.addMultiSelect<TOption, TSettings>` uses the same `TOption` for `settings.options` and for
`defaultValue`. The option value is one element, but the panel option is an array. If `defaultValue` is an array,
TypeScript sets `TOption` to the array type, and `settings.options` fails with TS2322.

Write the two generic arguments. If you omit the second argument, TypeScript reports TS2558.

```ts
builder.addMultiSelect<PieLabel, SelectFieldConfigSettings<PieLabel>>({ ... });
```

See `src/lib/grafana/editor/pie/label-select.ts`.

### Read the system transformations toggle with its full name

The toggle name is `grafana.panelPluginTransformations`. `config.featureToggles.panelPluginTransformations` is always
empty, and the toggle is not in `/api/frontend/settings`. Grafana supplies it through OpenFeature. To read the value:

```bash
curl -s -u admin:admin -X POST \
  http://localhost:<port>/ofrep/v1/evaluate/flags/grafana.panelPluginTransformations \
  -H 'Content-Type: application/json' -d '{}'
```

When the toggle is off, Grafana does not run the conversions that the relations plugin registers. Row frames get to
the panel, and the panel shows "Row-based Node Graph data was not converted". This message is the correct result for a
toggle that is off. It is not a defect in the plugin.

## Prometheus data for relations panels

These rules add to [relations-data-sources.md](relations-data-sources.md). They were measured on a Mimir data source.

- A Prometheus range query does not set the frame name. TestData does. `joinByField` renames a `Value` field to the
  frame name, so the `legendFormat` and `joinByField` method gives correct edges with TestData and no edges with
  Prometheus.
- `renameByRegex` sets only the display name. It does not change `field.name`. Use `organize` to rename a field.
- `rowsToFields` uses the first string column as the mark name. Prometheus sorts table columns by label name. Put the
  identifier column first with `indexByName` in `organize`.
- For two levels in one diagram, use one query with the PromQL `or` operator. Two queries with `merge` keep `Value #A`
  and `Value #B` as different fields, and half of the marks have no value.
- Prometheus calculates `topk` in a range query at each step. `topk(6, …[$__rate_interval])` returned 20 series.
  `topk(6, …[$__range])` returned 7. Use `$__range` to keep the number of edges constant.
- A multi-value variable becomes a regular expression group, for example `(a|b)`, also when one value is selected. Use
  the `=~` matcher.
