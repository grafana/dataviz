# Hierarchy (treemap + sunburst) editor option parity

Covers the ECharts **Hierarchy** module ([module.tsx](./module.tsx)), which draws two variants from one tree model
([data-plane/hierarchy.md](../../../data-plane/hierarchy.md)):

| Variant      | ECharts series | Reads as                                                                    |
| ------------ | -------------- | --------------------------------------------------------------------------- |
| **Treemap**  | `treemap`      | Nested rectangles. The area of a rectangle is the value of the node.        |
| **Sunburst** | `sunburst`     | Rings. The top level is the centre ring, and the angle of an arc its value. |

Both variants read the same `HierarchyData`, so the "Chart type" option draws one data set in two ways.

## No core Grafana equivalent

Core Grafana has **no treemap panel and no sunburst panel**. Thus there is no parity target for each option. This
document records the query shapes that the module reads, each option in the editor, and the options that do nothing.

Core has a **Flame graph** panel. This module reads the same frame, but it draws the frame as a treemap or a sunburst,
not as a flame graph. These parts of core Flame graph are not in this module:

- The flame graph chart itself (frames in the order of the call stack). A Flame graph chart type is in
  grafana/dataviz#722.
- Search, sandwich view, the top table, and the color by package name.
- Diff profiles. The fields `valueRight` and `selfRight` are not read.

Use core Flame graph for a profile. Use this module when the question is "which part is the largest, and where is it".

## Query shapes

`frameToHierarchy` ([converters/hierarchy.ts](../../lib/echarts/converters/hierarchy.ts)) reads these shapes. The first
flame graph frame wins. With no flame graph frame, each frame that has a number field is read.

| Shape                                                   | Example                               | Result                                                                                 |
| ------------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------- |
| Flame graph frame (`level`, `value`, `label`, `self`)   | Pyroscope, TestData Flame Graph       | A tree with the levels of the frame. The Levels option does nothing.                   |
| Table: text fields and a number field                   | SQL `GROUP BY region, country`        | One level for each text field, in field order. One leaf for each row.                  |
| Table: one text field and a number field                | SQL `GROUP BY service`                | One level. One node for each row.                                                      |
| One frame for each series, labels on the number field   | Prometheus instant query, Time series | One node for each series, with the name of the series. Levels option: labels as levels |
| Time series: a time field, number fields, no text       | Prometheus range query                | One node for each series, with the Calculation of the Value options (default Last \*). |
| Time series, long format: time, text and number fields  | SQL with a time column and a category | One leaf for each row. The text fields are the levels. No calculation.                 |
| Table with many number fields                           | SQL with two aggregates               | The first number field is read, or the field that the Fields option selects.           |
| Names with a separator (`a.b.c`), parent and id columns | Graphite names, an organization chart | Not read as levels.                                                                    |

A frame with no number field gives the Grafana error view ("Data is missing a number field"). A flame graph frame
with a missing field or a level jump gives a data issue with the steps to correct it
([hierarchyIssue.ts](../../lib/echarts/charts/hierarchyIssue.ts)).

## Panel options

| Option (path)                          | Treemap  | Sunburst | Notes                                                                                                                               |
| -------------------------------------- | -------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Chart type (`seriesType`)              | Yes      | Yes      | `treemap` (default) or `sunburst`.                                                                                                  |
| Levels (`hierarchyLevels`)             | Yes      | Yes      | Names of text fields or labels, top level first. Empty (default): each text field is a level. Does nothing for a flame graph frame. |
| Value options: Show, Limit             | Yes      | Yes      | Calculate (default): one node for each time series. All values: one node for each row, up to Limit (default 25, time series only).  |
| Value options: Calculation             | Yes      | Yes      | The value of a time series. Default Last \*, as core Stat. Does nothing for a table frame or a flame graph frame.                   |
| Value options: Fields                  | Yes      | Yes      | The number fields that give the values. Empty (default): the number fields. Does nothing for a flame graph frame.                   |
| Legend: Visibility, Mode, Placement    | Yes      | Yes      | The legend lists the top-level nodes only.                                                                                          |
| Legend: Limit (`legend.limit`)         | Yes      | Yes      | The shared legend component applies it.                                                                                             |
| Legend: Values (`legend.calcs`)        | **None** | **None** | A node has one value, so the legend has no calculation. Table mode shows the names only.                                            |
| Tooltip mode (`tooltip.mode`)          | Yes      | Yes      | Single or Hidden. A hover is always one node, so the editor does not show All.                                                      |
| Tooltip max width (`tooltip.maxWidth`) | Yes      | Yes      | The shared tooltip applies it.                                                                                                      |

### Legend interactions

- A click on a legend item hides or shows a top-level node (`custom.hideFrom`), as core Pie chart hides a slice. The
  "Of total" percent of the tooltip uses the visible nodes only.
- The color picker of a legend item writes a fixed color override by node name.
- Nodes with the same name share the legend toggle and the color override.

### Drill down

- **Treemap.** A click on the header of a parent node zooms to it. The breadcrumb zooms out. The view root is view
  state only and is not saved.
- **Sunburst.** No drill down (grafana/dataviz#727).

## Standard (field-config) options

The options apply to the value field: the `value` field of a flame graph frame, or the first number field of each
flat frame. A by-value color scheme comes from the value field of the first frame.

| Option                           | Effect                                                                                                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Color scheme                     | Fixed color override: wins, by node name. By-value scheme (continuous, thresholds): each node from its value. Other schemes: each top-level node, as one series. |
| Thresholds                       | Colors each node when the color scheme is "From thresholds".                                                                                                     |
| Min / Max, Field min/max         | The range of a continuous color scheme.                                                                                                                          |
| Unit, Decimals                   | Tooltip values only. The labels in the chart show the name only (grafana/dataviz#725).                                                                           |
| No value                         | Tooltip text of a node with no value.                                                                                                                            |
| Value mappings                   | Tooltip text, and the color of a node with a by-value color scheme.                                                                                              |
| Display name                     | The name of a node from a frame with no level (one frame for each series). **None** for a node that a text field or a label names, and for a flame graph frame.  |
| Data links                       | The footer of a pinned tooltip, for a node with a source row. A parent node of the flat path has no row and no links.                                            |
| Ad-hoc filters                   | The footer of a pinned tooltip, as the shared tooltip gives them.                                                                                                |
| Hide in area (`custom.hideFrom`) | The legend toggle writes it. It hides a top-level node.                                                                                                          |

## Options that do nothing

- **Legend values (`legend.calcs`)** for both variants.
- **Levels** for a flame graph frame.
- **Display name** for a node that a text field or a label names.
- **Unit and Decimals** for the labels in the chart. They apply to the tooltip only.

## Notes / known limitations

- **A parent is the sum of its leaves** on the flat path. The sum has no meaning for a percent or a mean. A by-value
  color scheme colors the parent from the sum.
- **Rows with the same full path stay as separate leaves.** They are not summed. Thus, when the Levels option has
  fewer names than the data has dimensions, a name shows two or more times. Sum in the query (`sum by`, `GROUP BY`).
- **A text field that is empty in each row** is not a level when the Levels option is empty.
- **A row with an empty name on the last level** is a leaf with the name of the number field, below its parent.
- **A name in Levels that the data does not have** gives an empty name on that level. When the data has none of the
  names, each text field is a level, as with an empty option.
- **Show: All values with an empty Limit shows the first 25 rows of the time series**, as core Stat does. The rows
  after the limit are not drawn, and the panel shows no notice. A table frame has no default limit: each row is
  drawn until the Limit option has a value.
- **A Calculation that gives no number** (for example All unique values) gives a data issue with the steps to
  correct it, when the data has a time series.
- **Sunburst deep rings fade to white** (grafana/dataviz#625). Each ring is 25% lighter than its parent.
- **The treemap shows 5 levels at one time** (`leafDepth: 5`). Drill down to see the deeper levels.
- **The color is the size.** The first number field gives the size and the by-value color. A second number field for
  the color is in grafana/dataviz#726.
- **Tooltip percent.** "Of total" is the share of the visible top-level nodes. "Of parent" is the share of the parent
  node. For a flame graph frame, `self` is shown and is not a part of the percent.

## ECharts API support

High-level [ECharts option](https://echarts.apache.org/en/option.html) components that this module uses. See
[echarts.ts](../../lib/echarts/echarts.ts) for the registered runtime surface.

| ECharts API                             | Status          | Notes                                                                                                |
| --------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------- |
| `series-treemap`                        | Supported       | `upperLabel` headers, `breadcrumb`, `leafDepth: 5`. `roam` and the ECharts `nodeClick` zoom are off. |
| `series-sunburst`                       | Partial         | No `levels`, no `nodeClick` drill down.                                                              |
| `series-tree`                           | Not implemented | One root for each series, and the value does not set the size. See data-plane/hierarchy.md.          |
| `tooltip`                               | Supported       | Content from a React `@grafana/ui` `VizTooltip` overlay: value, self, percent of total and parent.   |
| `legend`                                | Not used        | The Grafana DOM legend lists the top-level nodes.                                                    |
| `visualMap`, `levels[].visualDimension` | Not implemented | Node colors come from the Grafana color scheme.                                                      |
| `label.formatter`                       | Not implemented | Labels show the name (grafana/dataviz#725).                                                          |
| `animation`                             | Partial         | Off by default, as in each family.                                                                   |
