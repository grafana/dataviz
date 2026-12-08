# Multivariate model

Radar and parallel coordinates share [`frameToMultivariate`](../src/lib/echarts/converters/multivariate.ts). The converter reads the first frame with a numeric field. A response with no numeric field yields no model. Multi-frame support is tracked in [#172](https://github.com/grafana/dataviz/issues/172).

## How a frame is read

Each numeric field supplies one axis, named with its Grafana display name. Each row supplies one item. Non-empty string values in the row form its name, joined with spaces. The row index supplies a fallback. Row names are also the keys for legend visibility and color overrides.

For example, a frame with string field `host` and numeric fields `load`, `memory` and `latency` produces three axes in both charts. Two rows named `web-01` and `web-02` produce two shapes. A missing value is null at that axis position.

### Radar

[`radarToEChartsOption`](../src/lib/echarts/converters/radar.ts) creates one indicator per axis and one polygon per visible item. Each indicator's maximum is the largest observed value among visible items on that axis. When none has a value, ECharts auto-scales it. Each polygon takes its color from the item.

### Parallel coordinates

[`parallelToEChartsOption`](../src/lib/echarts/converters/parallel.ts) uses the same axes and visible items. Each row becomes a polyline whose values follow axis order. Each axis scales independently.

## Detection

The visualization suggestion checks for a snapshot shape and exactly one frame containing numeric fields. The number of numeric fields must fit the axis limits, and the row count must fit the series limits in [`scoreMultivariate`](../src/lib/echarts/charts/fitness.ts).

## References

- Radar coordinate system and `indicator`:
  https://echarts.apache.org/en/option.html#radar
- Radar series data (`value` aligned to `radar.indicator`):
  https://echarts.apache.org/en/option.html#series-radar.data
- Parallel coordinate system and `parallelAxisDefault`:
  https://echarts.apache.org/en/option.html#parallel
- Parallel axes (`dim`, `type: 'category'`, `data`):
  https://echarts.apache.org/en/option.html#parallelAxis
- Parallel series data and `lineStyle`:
  https://echarts.apache.org/en/option.html#series-parallel
- Series that support `dataset` (radar is not among them):
  https://echarts.apache.org/handbook/en/concepts/dataset
- Grafana Numeric kind: https://grafana.com/developers/dataplane/numeric
- Which ECharts series and components this plugin registers:
  [echarts-coverage.md](./echarts-coverage.md)
