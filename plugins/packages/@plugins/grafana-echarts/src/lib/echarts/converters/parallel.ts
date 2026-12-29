import { type DataFrame, type FieldConfigSource, type GrafanaTheme2 } from '@grafana/data';
import { clampToAxis, frameToMultivariate, type MultivariateItem } from 'lib/echarts/converters/multivariate';
import { getFieldConfigFromField, getFieldMinMax } from 'lib/grafana/fields/fieldConfig';

/**
 * A single parallel-coordinates axis.
 *
 * `name` is the label drawn at the axis. `min` and `max` (optional) are the
 * standard Min and Max options of the field. When one is omitted, the axis
 * auto-scales that side from its own data range (the caller sets `type: 'value'`).
 * `inverse` is the "Reverse" option of the field (`custom.axisReverse`): the axis
 * runs in the opposite direction.
 *
 * See https://echarts.apache.org/en/option.html#parallelAxis.min and
 * https://echarts.apache.org/en/option.html#parallelAxis.inverse
 */
export interface ParallelAxis {
  name: string;
  min?: number;
  max?: number;
  inverse?: true;
}

/**
 * A single parallel-coordinates polyline (one line crossing every axis).
 *
 * `value` is positional: `value[i]` corresponds to `axes[i]` (dimension `i`). A
 * `null` entry skips that axis: the line goes straight from the axis before to
 * the axis after.
 *
 * Parallel colors the line through its data item's `lineStyle` (where radar
 * colors the polygon through `itemStyle`).
 *
 * See https://echarts.apache.org/en/option.html#series-parallel.data
 */
export interface ParallelLine {
  name: string;
  value: Array<number | null>;
  lineStyle: { color: string };
}

/**
 * The two data-dependent pieces a parallel-coordinates chart needs: the axis
 * definitions (`axes`) and the polylines drawn against them (`data`). `items`
 * holds the source row of each line, in the same order as `data`, so the tooltip
 * can map a `dataIndex` back to its row. The caller merges these into a base
 * parallel option, adding each axis's positional `dim` and value `type`.
 */
export interface ParallelData {
  axes: ParallelAxis[];
  data: ParallelLine[];
  items: MultivariateItem[];
}

/**
 * Convert Grafana data frames into the pieces required by an ECharts parallel
 * coordinates chart.
 *
 * A thin adapter over the multivariate model (see `converters/multivariate.ts`),
 * structurally identical to `radarToEChartsOption`, so the multivariate family can
 * toggle radar↔parallel over the same frames:
 * - Each number field is one axis.
 * - Each visible row is one polyline. A row hidden by the legend toggle draws no line.
 *
 * Unlike radar, no per-axis `max` is derived from the data. Each parallel axis auto-scales
 * on each side that the standard Min and Max options do not set.
 *
 * See https://echarts.apache.org/en/option.html#series-parallel
 *
 * Returns `null` when no usable data can be derived.
 */
export function parallelToEChartsOption(
  series: DataFrame[],
  theme: GrafanaTheme2,
  fieldConfig?: FieldConfigSource,
  colorByField?: string
): ParallelData | null {
  const model = frameToMultivariate(series, theme, fieldConfig, colorByField);

  if (!model) {
    return null;
  }

  const items = model.items.filter((item) => !item.hidden);

  const axes: ParallelAxis[] = model.axes.map(({ name, field }) => {
    const { min, max } = getFieldMinMax(field);
    return {
      name,
      ...(min !== undefined && { min }),
      ...(max !== undefined && { max }),
      ...(getFieldConfigFromField(field).custom?.axisReverse && { inverse: true }),
    };
  });

  // A value outside the Min and Max of its field draws at the nearest bound (see `clampToAxis`).
  const data: ParallelLine[] = items.map((item) => ({
    name: item.name,
    value: item.values.map((value, axis) => clampToAxis(value, axes[axis])),
    lineStyle: { color: item.color },
  }));

  return { axes, data, items };
}
