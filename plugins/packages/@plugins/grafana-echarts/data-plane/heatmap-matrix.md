# Matrix heatmap

The matrix heatmap renders a category x category grid: a discrete cell for every
(column, row) pair, colored by value. It is the native ECharts heatmap series
(`[xIndex, yIndex, value]` tuples against two category axes), unlike the
[binned heatmap](./heatmap-binned.md), which draws continuous cell rectangles.

- Converter: `frameToMatrixHeatmap` — `src/lib/echarts/converters/matrixHeatmap.ts`
- Suggested (as "Heatmap (matrix)", carrying `heatmapLayout: 'matrix'`) for a
  categorical numeric grid: a string column for the Y rows, two or more numeric
  fields for the X columns, no `time` field, bounded by
  `HEATMAP_MATRIX_MAX_COLUMNS` / `HEATMAP_MATRIX_MAX_ROWS` (50 / 100). See
  `scoreMatrixHeatmap` in `src/lib/echarts/charts/fitness.ts`. A single numeric
  column is a bar chart, not a heatmap, and the cartesian family suggests that
  instead. The two heatmap layouts are mutually exclusive suggestion branches — they
  need opposite data, since `binned` wants the time dimension this one rejects.

## Grafana data plane equivalent

There is **no dedicated Grafana data plane type for a matrix heatmap.** The
Grafana Heatmap kind (`heatmap-rows` / `heatmap-cells`, see
https://grafana.com/developers/dataplane/heatmap) is instead handled by the
[binned heatmap](./heatmap-binned.md).

This converter reuses the shared [categorical model](./categorical.md), so it
consumes the **Numeric** kind (wide / pivot shape) — see
https://grafana.com/developers/dataplane/numeric — and pivots it into a matrix.

## Why the native series is only safe here

ECharts' native `heatmap` series on a cartesian coordinate system requires **two
category axes**, both with `boundaryGap: true` (`axis.onBand`): right after that
check it sizes every tile from `calcBandWidth(xAxis)` / `calcBandWidth(yAxis)`,
which only means anything for a band axis.

The runtime does assert this — `HeatmapView` throws
`'Heatmap on cartesian must have two category axes'` and
`'Heatmap on cartesian must have two axes with boundaryGap true'` — but both
throws sit inside an `if (__DEV__)` block, which is stripped from production
builds. In a released Grafana the assertions therefore never fire, and a heatmap
pointed at a `time` axis **silently misrenders** instead of erroring.

That is the hard justification for the custom-series
[binned heatmap](./heatmap-binned.md): it draws explicit cell rectangles in data
space, so it can keep a continuous `time` (or numeric) x-axis. The matrix
heatmap can use the native series precisely because both of its axes are
categorical.

Verified against ECharts 6.1.0, `HeatmapView.ts` (see References).

## How a frame is read

`frameToMatrixHeatmap` reads each frame that has a string field and a number
field. It uses the `findCategoryField` and `mapNumericFields` helpers of the
categorical model:

| Grafana field        | Used as                                           |
| -------------------- | ------------------------------------------------- |
| First `string` field | **Y categories** (rows), one per data row         |
| Each `number` field  | **X category** (column), labelled by display name |
| cell `[c, r]`        | column `c`'s numeric value at row `r`             |

Non-finite values become `null` so the tile renders empty rather than as `0`.
`valueMin`/`valueMax` (finite values only) size the ECharts `visualMap`,
defaulting to `0..0` when there are no finite values.

### Several frames

The number of frames that have a string field and a number field selects the
rule. A frame with no rows does not count when another frame has rows, so a
query that returns no rows does not change how the other queries draw:

- **One frame.** The rows and the columns keep their position. Duplicate row
  labels stay, and ECharts draws repeated categories.
- **Several frames.** The rows are the union of the row labels of all frames.
  The columns are the union of the display names of the number fields. Both are
  in first-appearance order, with the frames in response order. A cell joins by
  row label and column name, so a frame can add rows, add columns, or do both:
  - A cell that no frame supplies has no tuple in the series data, and its
    tile is empty. Thus the series data grows with the number of supplied
    cells, not with the number of rows times the number of columns.
  - When two rows supply the same cell, the first one wins, with a `debug()`
    warning.
  - Grafana adds the frame name to a display name when the frame names are
    different. Thus two frames with different names add columns, and two
    frames with no name (or the same name) share columns. For example, the
    frames `A` and `B` that each have the field `Wed` draw the columns `A Wed`
    and `B Wed`. To share a column, give the two fields the same display name
    with a Display name override.

A hovered cell keeps the field and the frame row that it came from
(`MatrixHeatmapData.sources`), so its data links resolve on its own frame.

The "Matrix heatmap (two queries)" panel in
`provisioning/dashboards/heatmap-matrix.json` shows the join.

## Divergences from the data plane spec

Because it is built on the categorical model, it inherits the same limitations
(see [categorical.md](./categorical.md)):

- **A frame needs a string field.** A frame with no string field supplies no
  cells. Thus a `NumericMulti` response (one frame for each series, with labels
  and no string field) is not pivoted into a matrix.
- **No long-format pivot.** A `NumericLong` frame with several string dimension
  columns is not pivoted into a matrix; only the first string field is treated as
  the Y axis and each numeric field is a column.
- **First string field wins** as the Y axis; there is no selector.
- **Positional alignment** — `field.values[row]` is assumed to line up with the
  row's category.

`frameToMatrixHeatmap` returns `null` when no frame has a string field and a
numeric field, so the caller can render an empty panel.

## References

- ECharts heatmap series option:
  https://echarts.apache.org/en/option.html#series-heatmap
- `HeatmapView` cartesian `__DEV__` assertions (ECharts 6.1.0):
  https://github.com/apache/echarts/blob/6.1.0/src/chart/heatmap/HeatmapView.ts
