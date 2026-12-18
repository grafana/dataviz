# Categorical model

The converters read Grafana frames with string labels and numeric values. The chart determines how fields and rows map to ECharts series.

| Chart                                               | Converter                                                                              | How it reads frames                                                                                                                                      |
| --------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Category-axis line, bar and scatter                 | [`framesToCategoryCartesian`](../src/lib/echarts/converters/categoryCartesianModel.ts) | Joins categories across frames by label. Each numeric field supplies a series. A category absent from a series gets a null value.                        |
| [Radar and parallel coordinates](./multivariate.md) | [`frameToMultivariate`](../src/lib/echarts/converters/multivariate.ts)                 | Reads the first frame with a numeric field. Each numeric field supplies an axis and each visible row supplies a shape.                                   |
| [Flat treemap and sunburst](./hierarchy.md)         | [`frameToHierarchy`](../src/lib/echarts/converters/hierarchy.ts)                       | Takes the first numeric field of each eligible frame and creates a top-level node for each row. Without a string label it uses the field's display name. |
| [Candlestick and boxplot](./multi-value.md)         | [`multiValueCartesian.ts`](../src/lib/echarts/converters/multiValueCartesian.ts)       | Uses the first eligible numeric frame. Time-based rows are clipped to the dashboard time range. Categorical rows use string labels or row indices.       |

[Pie and funnel](./part-to-whole.md) use Grafana's field display values and reduction options across frames.

## Grafana data plane equivalent

These inputs include the [Grafana Numeric kind](https://grafana.com/developers/dataplane/numeric). Check each chart's mapping above when a query returns multiple frames.

## How a frame is read

In [`frames.ts`](../src/lib/echarts/converters/frames.ts), `findCategoryField` selects the first string field. `resolveCategoriesFromFrame` uses its values as category labels. If the frame has no string field, the helper returns the row indices as strings (`"0"`, `"1"`, and so on). Converters with their own label rules are listed above. The "X Axis" option of a cartesian bar panel makes the named field the first string field before the converters run (`applyXField`).

## Divergences from the data plane spec

The category-axis converter uses numeric fields as series. Additional string fields in a NumericLong frame do not split a numeric field into separate series for each combination of dimension values.
