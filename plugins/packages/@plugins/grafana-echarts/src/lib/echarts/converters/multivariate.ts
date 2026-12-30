import {
  type DataFrame,
  type Field,
  type FieldConfigSource,
  FieldType,
  formatLabels,
  getDisplayProcessor,
  getFieldColorModeForField,
  getFieldDisplayName,
  type GrafanaTheme2,
} from '@grafana/data';
import { findCategoricalFrame } from 'lib/echarts/converters/frames';
import { getPaletteColorByIndex } from 'lib/echarts/style';
import { getHiddenSeriesNames, getSeriesColorOverride } from 'lib/grafana/fields/seriesConfig';
import { isNumberField, isStringField } from 'lib/grafana/narrowing';

/** One axis: a number field of the source frame. */
export interface MultivariateAxis {
  name: string;
  field: Field<number>;
}

/**
 * One item: a row of the source frame, drawn as one radar polygon or one parallel line.
 * `values[i]` is the value on `axes[i]`. A `null` value draws at the center of the web on a
 * radar. On a parallel line the line skips that axis: it goes straight from the axis before to
 * the axis after.
 */
export interface MultivariateItem {
  name: string;
  rowIndex: number;
  values: Array<number | null>;
  color: string;
  hidden: boolean;
}

export interface MultivariateModel {
  axes: MultivariateAxis[];
  items: MultivariateItem[];
}

/**
 * The multivariate model of the data, shared by radar and parallel coordinates.
 *
 * - Each number field is one axis.
 * - Each row is one item, named by `rowName`.
 *
 * This is the wide shape: one row for each item, one number field for each metric, for example SQL with
 * `GROUP BY service`. The data plane calls it numeric long: https://grafana.com/developers/dataplane/numeric
 *
 * The series shape (see `seriesToWideFrame`) is changed to the wide shape first. Otherwise, only the first
 * frame with a number field is read. The legend toggle and the color overrides name rows, not fields, so
 * the item reads them by name, as pie slices do.
 *
 * The color of a row is the first of these that applies:
 * - A `byName` fixed color override on the name of the row.
 * - The color that the Color scheme gives to the value of the Color by axis in the row, when that scheme
 *   colors by value (thresholds, or a continuous scheme). The Color by axis is the axis named `colorByField`.
 *   When `colorByField` is not set, it is the first axis.
 * - The classic palette color of the row index.
 *
 * Returns `null` when no frame has a number field, or when the series shape is too large (the data issue
 * `too-many-series` then shows in place of the chart).
 */
export function frameToMultivariate(
  frames: DataFrame[],
  theme: GrafanaTheme2,
  fieldConfig: FieldConfigSource | undefined,
  colorByField?: string
): MultivariateModel | null {
  const source = readAxes(frames);
  if (!source) {
    return null;
  }
  const { frame, axes } = source;

  const stringFields = frame.fields.filter(isStringField);
  const names = Array.from({ length: frame.length }, (_, rowIndex) => rowName(stringFields, rowIndex));
  const hidden = fieldConfig ? getHiddenSeriesNames(fieldConfig, names) : new Set<string>();

  // The picker lists the display names, so they match before the field names. A name that matches no axis, for
  // example after a rename of the field, colors no row (as `findColorByField`).
  const colorField = (
    colorByField
      ? (axes.find(({ name }) => name === colorByField) ?? axes.find(({ field }) => field.name === colorByField))
      : axes[0]
  )?.field;
  // A field with no color mode reads as thresholds in `getFieldColorModeForField`, so it does not color by value.
  // The processor is new, with no range in the state: Grafana puts the range of all the number fields there, and
  // one axis with large values then gives each row the same color. Without it, the range is the Min and Max of
  // the field, else the range of its values, as each axis (`getMinMaxAndDelta`):
  // https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/field/scale.ts
  const colorByValue =
    colorField?.config.color?.mode != null && getFieldColorModeForField(colorField).isByValue
      ? getDisplayProcessor({ field: { ...colorField, state: { ...colorField.state, range: undefined } }, theme })
      : undefined;

  const items: MultivariateItem[] = names.map((name, rowIndex) => {
    const colorValue = colorField?.values[rowIndex];
    return {
      name,
      rowIndex,
      values: axes.map(({ field }) => field.values[rowIndex] ?? null),
      color:
        (fieldConfig ? getSeriesColorOverride(fieldConfig, name, theme) : undefined) ??
        // A row with no value on the Color by axis keeps its palette color.
        (colorByValue && colorValue != null ? colorByValue(colorValue).color : undefined) ??
        getPaletteColorByIndex(rowIndex, theme),
      hidden: hidden.has(name),
    };
  });

  return { axes, items };
}

/** The names of the axes, which are the values of the Color by option. */
export function getMultivariateAxisNames(frames: DataFrame[]): string[] {
  return readAxes(frames)?.axes.map(({ name }) => name) ?? [];
}

/** The frame that the model reads and its axes, else `null` (see `frameToMultivariate`). */
function readAxes(frames: DataFrame[]): { frame: DataFrame; axes: MultivariateAxis[] } | null {
  const wide = seriesToWideFrame(frames);
  if (wide === 'too-large') {
    return null;
  }
  const frame = wide ?? findCategoricalFrame(frames);
  if (!frame) {
    return null;
  }
  const axes: MultivariateAxis[] = frame.fields
    .filter(isNumberField)
    .map((field) => ({ name: getFieldDisplayName(field, frame, frames), field }));
  return { frame, axes };
}

/**
 * The value to draw: the nearest bound of the axis when the value is outside the Min and Max of its
 * field. ECharts does not clip a radar polygon or a parallel line to the axis range. The tooltip
 * shows the value of the field (see `getTooltipValueFormatter` in `charts/multivariate.ts`).
 */
export function clampToAxis(value: number | null, { min, max }: { min?: number; max?: number }): number | null {
  return value === null ? null : Math.max(min ?? -Infinity, Math.min(max ?? Infinity, value));
}

/**
 * Most cells (axes x rows) of the wide frame that `seriesToWideFrame` builds. Series with different metric
 * names and different label sets give one axis and one row each, so the cell count is the square of the
 * series count. This is a render bound, and it is not one of the suggestion limits.
 */
export const MULTIVARIATE_MAX_CELLS = 10_000;

/**
 * The series shape as one wide frame, else `undefined` when the frames are not the series shape.
 *
 * The series shape has one number field for each series, with the labels on the field, and no row for each
 * item: each frame with a number field has at most one row and no string field. A Prometheus or Loki instant
 * query with Format: Time series returns it, as one frame for each series (numeric multi), and numeric wide
 * is the same in one frame: https://grafana.com/developers/dataplane/numeric
 *
 * - Each query (`refId`) and metric name (the `__name__` label, else the field name) is one axis. The axis
 *   takes the metric name when each axis has its own, else the query name.
 * - Each label set is one row. Its name is the values of the labels that are different between the series.
 * - A label set with no series on an axis has a `null` value there.
 *
 * One frame is not the series shape when it has no labels, or when no label set has a value on two axes,
 * because each field is then one axis of the wide shape. A frame with no rows is ignored.
 *
 * Returns `'too-large'`, and builds no frame, when the wide frame has more than `MULTIVARIATE_MAX_CELLS`
 * cells. `undefined` there would let the caller read only the first frame, with no message. The work is linear in the number of series, because the suggestion gate
 * calls this function before its size bounds apply.
 */
export function seriesToWideFrame(frames: DataFrame[]): DataFrame | 'too-large' | undefined {
  // A frame with no rows has no series.
  const numeric = frames.filter((frame) => frame.length > 0 && frame.fields.some(isNumberField));
  if (numeric.length === 0 || numeric.some((frame) => frame.length > 1 || frame.fields.some(isStringField))) {
    return undefined;
  }

  const series = numeric.flatMap((frame) =>
    frame.fields.filter(isNumberField).map((field) => {
      const { __name__, ...labels } = field.labels ?? {};
      const metric = __name__ ?? field.name;
      const refId = frame.refId ?? '';
      return { field, refId, metric, labels, axis: `${refId}\0${metric}`, item: formatLabels(labels) };
    })
  );
  // One frame with one row and no labels is the wide shape with one item.
  if (numeric.length === 1 && series.every(({ labels }) => Object.keys(labels).length === 0)) {
    return undefined;
  }

  // The first series of each axis and of each item, and the series of each axis by item.
  const axes = new Map<string, { first: (typeof series)[number]; byItem: Map<string, Field<number>> }>();
  const items = new Map<string, (typeof series)[number]>();
  for (const entry of series) {
    const axis = axes.get(entry.axis) ?? { first: entry, byItem: new Map() };
    // Two series with the same axis and labels: one value has no place, so this is not the series shape.
    if (axis.byItem.has(entry.item)) {
      return undefined;
    }
    axes.set(entry.axis, axis);
    axis.byItem.set(entry.item, entry.field);
    if (!items.has(entry.item)) {
      items.set(entry.item, entry);
    }
  }
  // One frame where no label set has a value on two axes, for example the output of the Reduce
  // transformation, has more axes and no gaps as the wide shape: one axis for each field.
  if (numeric.length === 1 && series.length === items.size) {
    return undefined;
  }
  if (axes.size * items.size > MULTIVARIATE_MAX_CELLS) {
    return 'too-large';
  }

  const distinct = (key: 'metric' | 'refId') => new Set(series.map((entry) => entry[key])).size === axes.size;
  const axisName = distinct('metric')
    ? ({ metric }: (typeof series)[number]) => metric
    : distinct('refId')
      ? ({ refId }: (typeof series)[number]) => refId
      : ({ refId, metric }: (typeof series)[number]) => `${refId} ${metric}`;

  const labelKeys = [...new Set(series.flatMap(({ labels }) => Object.keys(labels)))].sort();
  const differentKeys = labelKeys.filter((key) => new Set(series.map(({ labels }) => labels[key])).size > 1);
  const nameKeys = differentKeys.length > 0 ? differentKeys : labelKeys;

  const fields: Field[] = [
    {
      name: 'series',
      type: FieldType.string,
      config: {},
      values: [...items.values()].map(({ labels }) =>
        nameKeys
          .map((key) => labels[key] ?? '')
          .join(' ')
          .trim()
      ),
    },
    ...[...axes.values()].map(({ first, byItem }): Field => {
      const sources = [...items.keys()].map((item) => byItem.get(item));
      // A row with no series on this axis reads the links of its first series, because the tooltip reads
      // the links of a row from the first axis.
      const linkSources = [...items.values()].map(({ field }, row) => sources[row] ?? field);
      return {
        // The config of the first series gives the unit and the decimals of the axis. Its `displayNameFromDS`
        // names one series, not the axis.
        ...first.field,
        name: axisName(first),
        labels: undefined,
        state: undefined,
        config: { ...first.field.config, displayNameFromDS: undefined },
        values: sources.map((source) => source?.values[0] ?? null),
        // Each row reads the data links of its own series, which is row 0 of the source field.
        getLinks: (config) => linkSources[config.valueRowIndex ?? 0]?.getLinks?.({ ...config, valueRowIndex: 0 }) ?? [],
      };
    }),
  ];

  return { fields, length: items.size };
}

/**
 * The name of a row: the non-empty values of all its string fields, joined with a space (for example
 * `prod web-01`), else the row index. The name is also the key of the legend toggle and of a `byName`
 * color override, so the first string field alone is not enough: a label column such as `cluster` often
 * has one value on every row. Core pie names its "All values" rows the same way
 * (`getSmartDisplayNameForRow`, which `@grafana/data` does not export):
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/field/fieldDisplay.ts
 */
function rowName(stringFields: Array<Field<string>>, rowIndex: number): string {
  const parts = stringFields
    .map((field) => {
      const value = field.values[rowIndex] ?? '';
      return field.display ? field.display(value).text : value;
    })
    .filter((part) => part.length > 0);
  return parts.length > 0 ? parts.join(' ') : String(rowIndex);
}
