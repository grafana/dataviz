import { type DataFrame, type Field, type FieldConfigSource, type GrafanaTheme2 } from '@grafana/data';
import { clampToAxis, frameToMultivariate, type MultivariateItem } from 'lib/echarts/converters/multivariate';
import { getFieldMinMax } from 'lib/grafana/fields/fieldConfig';

/**
 * A single radar axis.
 *
 * `name` is the label drawn at the tip of the axis. `min` and `max` (optional) fix
 * the center and the outer bound of that axis. When one is omitted, ECharts
 * auto-scales that side from the data.
 *
 * See https://echarts.apache.org/en/option.html#radar.indicator
 */
export interface RadarIndicator {
  name: string;
  min?: number;
  max?: number;
}

/**
 * A single radar polygon (one closed shape on the chart).
 *
 * `value` is positional: `value[i]` corresponds to `indicator[i]`. ECharts draws
 * a `null` entry at the center of the web, the same place as the lowest value of
 * the axis.
 *
 * See https://echarts.apache.org/en/option.html#series-radar.data
 */
export interface RadarPolygon {
  name: string;
  value: Array<number | null>;
  itemStyle: { color: string };
}

/**
 * The two data-dependent pieces a radar chart needs: the shared axis definition
 * (`indicator`) and the polygons drawn against it (`data`). `items` holds the
 * source row of each polygon, in the same order as `data`, so the tooltip can map
 * a `dataIndex` back to its row. The caller merges these into a base radar option.
 */
export interface RadarData {
  indicator: RadarIndicator[];
  data: RadarPolygon[];
  items: MultivariateItem[];
  /** The field of each indicator, in the same order. The tick labels format with it. */
  fields: Field[];
}

/**
 * Convert Grafana data frames into the pieces required by an ECharts radar chart.
 *
 * A thin adapter over the multivariate model (see `converters/multivariate.ts`):
 * - Each number field is one axis (indicator).
 * - Each visible row is one polygon. A row hidden by the legend toggle draws no polygon.
 * - The `min` and `max` of each indicator are the standard Min and Max options of its field.
 *   A value outside that range draws at the nearest bound (see `clampToAxis`).
 * - When Max is not set, `max` is the largest value of the visible polygons on that axis, so the
 *   outer ring fits the data. When that largest value is not above Min, `max` is a bound above Min,
 *   so each polygon draws at the center of that axis. It is not set when the axis has no value
 *   (ECharts then auto-scales).
 *
 * See https://echarts.apache.org/en/option.html#radar
 *
 * Returns `null` when no usable data can be derived.
 */
export function radarToEChartsOption(
  series: DataFrame[],
  theme: GrafanaTheme2,
  fieldConfig?: FieldConfigSource,
  colorByField?: string
): RadarData | null {
  const model = frameToMultivariate(series, theme, fieldConfig, colorByField);

  if (!model) {
    return null;
  }

  const items = model.items.filter((item) => !item.hidden);

  const indicator: RadarIndicator[] = model.axes.map(({ name, field }, axis) => {
    let { min, max } = getFieldMinMax(field);
    if (max === undefined) {
      for (const item of items) {
        const value = item.values[axis];
        if (value !== null && (max === undefined || value > max)) {
          max = value;
        }
      }
      // A data max at or below Min gives an axis with no length, and ECharts alone does not keep Min at
      // the center. Any bound above Min does: each value is then at or below Min and draws at the center.
      if (min !== undefined && max !== undefined && max <= min) {
        max = min + Math.max(1, Math.abs(min));
      }
    }

    return { name, ...(min !== undefined && { min }), ...(max !== undefined && { max }) };
  });

  const data: RadarPolygon[] = items.map((item) => ({
    name: item.name,
    value: item.values.map((value, axis) => clampToAxis(value, indicator[axis])),
    itemStyle: { color: item.color },
  }));

  return { indicator, data, items, fields: model.axes.map(({ field }) => field) };
}
