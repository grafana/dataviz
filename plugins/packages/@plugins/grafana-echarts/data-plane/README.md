# Data plane

How this plugin reads Grafana **data frames** and maps them onto ECharts. These
docs describe the _current_ behavior of the converters in
`src/lib/echarts/converters/` and note where it diverges from the official
Grafana data plane contract: https://grafana.com/developers/dataplane/.

Grafana consolidates every query response into column-oriented **data frames**
(fields + metadata). The data plane adds a _type_ (`frame.meta.type`) declaring
the frame's kind (time series, numeric, heatmap, ...). This plugin reads data
types for the heatmap family and for relations compatibility roles.

The one other routing signal it reads is `meta.preferredVisualisationType`,
which Grafana uses for kinds that sit outside the contract: `isFlameGraphFrame`
(`src/lib/echarts/converters/hierarchy.ts`) accepts
`preferredVisualisationType === 'flamegraph'` as the canonical flame-graph
signal, falling back to the nested-set field shape (`level` + `value` + `label`)
for datasources that cannot set meta. Every other chart infers its shape from
the fields present.

Node graph is the other kind with no `DataFrameType` of its own, and it is detected from
**field shape alone** (`isLegacyEdgesFrame` / `isEdgesWideFrame`,
`src/lib/echarts/converters/`): `source` and `target` are required on an edges frame, so the
shape check is already sufficient, and the metadata signals do not survive the paths that
matter (provisioned CSV fixtures and SQL Expression outputs can set neither).

Both of those are _un-minted_, not un-contractable. `DataFrameType` in `@grafana/data`
13.1.1 has exactly twelve members and neither flame graph nor node graph is among them.
The graph-wide documents separate the portable proposal from this plugin implementation:

- [graph-wide-proposed.md](./graph-wide-proposed.md): The proposed data plane type. One
  mark is one field.
- [graph-wide.md](./graph-wide.md): How the ECharts relations family reads the proposed
  shape and compatibility input.
- [graph-long.md](./graph-long.md) — one mark is one **row**. The form the core Node graph
  panel publishes and every graph-native datasource emits; converted above the panel.
- [graph-multi.md](./graph-multi.md) — one mark is one **frame**, for responses whose marks
  do not share a row grid.

The [shipped graph-wide contract](./graph-wide.md) describes how the Relations panel reads these formats.

## Models

| Doc                                                | Consumer or ECharts charts                                | Grafana kind consumed                                            |
| -------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------- |
| [categorical.md](./categorical.md)                 | category-axis line / bar / scatter and related charts     | Numeric (`NumericWide`/`Multi`/`Long`)                           |
| [time-series.md](./time-series.md)                 | time-axis line / bar / scatter                            | Time series (`TimeSeriesWide` / `TimeSeriesMulti`)               |
| [stream.md](./stream.md)                           | themeRiver (stacked ribbons on a single time axis)        | Time series, wide/multi **or** long (pivoted)                    |
| [stream-sources.md](./stream-sources.md)           | which data sources feed the stream family                 | —                                                                |
| [part-to-whole.md](./part-to-whole.md)             | pie, funnel                                               | Any numeric field, reduced via standard `reduceOptions`          |
| [multivariate.md](./multivariate.md)               | radar and parallel coordinates                            | Numeric, one axis per numeric field and one item per row         |
| [multi-value.md](./multi-value.md)                 | candlestick, boxplot                                      | TimeSeriesWide / Numeric (by name convention)                    |
| [hierarchy.md](./hierarchy.md)                     | treemap, sunburst                                         | Flame-graph nested set, or Numeric (flat fallback)               |
| [flame-graph.md](./flame-graph.md)                 | input frame format for treemap / sunburst                 | Flame graph (out of contract — nested set)                       |
| [heatmap-binned.md](./heatmap-binned.md)           | continuous-axis heatmap (custom cell series)              | Heatmap (`heatmap-rows` / `heatmap-cells`)                       |
| [heatmap-matrix.md](./heatmap-matrix.md)           | category x category heatmap (native series)               | Numeric (wide / pivot) — _not_ the Heatmap kind                  |
| [graph-wide-proposed.md](./graph-wide-proposed.md) | Proposed specification for each graph consumer            | `graph-wide` with a `nodes` or `edges` role                      |
| [graph-wide.md](./graph-wide.md)                   | ECharts graph, sankey, and chord implementation           | `graph-nodes-wide` / `graph-edges-wide` (one mark = one field)   |
| [graph-long.md](./graph-long.md)                   | graph, sankey, chord — **spec**                           | `graph-nodes-long` / `graph-edges-long` (one mark = one row)     |
| [graph-multi.md](./graph-multi.md)                 | graph, sankey, chord — **spec**                           | `graph-nodes-multi` / `graph-edges-multi` (one mark = one frame) |
| [graph-matrix.md](./graph-matrix.md)               | graph, sankey, chord — **rejected alternative form**      | adjacency matrix — one field per node, one cell per edge         |
| [echarts-coverage.md](./echarts-coverage.md)       | every ECharts series type — implementation support matrix | —                                                                |

These docs describe the frame formats. For **which data sources emit a given shape**,
and how to reshape a response that does not, see the sourcing guides in `docs/` —
currently [../docs/relations-data-sources.md](../docs/relations-data-sources.md)
(graph / sankey / chord).

## Conventions shared across models

- **Positional alignment.** Frames are assumed square: `field.values[row]` lines
  up across all fields, and the frame length matches the value length.
- **Colors** come from each field's standard Color scheme config.
- **Series names** come from `getFieldDisplayName` (which folds in field labels).
- Converters return `null` (or throw, for category cartesian) when no usable
  data can be derived, so callers can fall back to a no-data view.

## Known limitations

The biggest cross-cutting gap is **single-frame handling**: the multi-value and
multivariate models read a single source frame and drop the rest, so multi-frame
responses (`*Multi`, one-frame-per-series datasources like Prometheus) are not
merged. They pick it with `findCategoricalFrame`
(`src/lib/echarts/converters/frames.ts`), the first frame with a numeric field;
hierarchy's flame-graph path likewise takes the first flame-graph frame. See
[#172](https://github.com/grafana/dataViz/issues/172) for the multivariate model.

Seven models do read every frame:

- **Category-axis cartesian** joins the series of every frame by category label
  (`framesToCategoryCartesian`,
  `src/lib/echarts/converters/categoryCartesianModel.ts`).
- **Matrix heatmap** joins every frame that has a string field and a number
  field by row label and column name (`frameToMatrixHeatmap`,
  `src/lib/echarts/converters/matrixHeatmap.ts`).
- **Hierarchy** (flat path) makes one leaf for each row of every frame that has
  a number field, and one leaf for a time series (`frameToHierarchy`,
  `src/lib/echarts/converters/hierarchy.ts`).

- **Part-to-whole** (pie, funnel) delegates to Grafana's own
  `getFieldDisplayValues` (`resolvePieSlices` in
  `src/lib/echarts/converters/pie.ts`), which reduces numeric fields across all
  frames, so a one-frame-per-series response yields one slice per series.
- **Binned heatmap** merges every heatmap frame into one cell set
  (`frameToBinnedHeatmap`, `src/lib/echarts/converters/binnedHeatmap.ts`). The
  x-axis stays a `time` axis only when every contributing frame has a time X
  field.
- **Time series** walks the numeric fields of every frame that has a usable time
  (or fallback numeric) X field (`forEachTimeSeriesField`,
  `src/lib/echarts/converters/frames.ts`).
- **Stream** (themeRiver) uses that same walk for its wide/multi path, and merges
  the layers pivoted out of any long-shaped frames alongside them
  (`frameToStream`, `src/lib/echarts/converters/stream.ts`). It is also the only
  model that **pivots a long frame** — one layer per value of a label column —
  which the models above explicitly do not do.
