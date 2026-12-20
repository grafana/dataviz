import {
  type DataFrame,
  type Field,
  FieldType,
  type FieldConfigSource,
  formattedValueToString,
  getDisplayProcessor,
  getFieldDisplayName,
  type GrafanaTheme2,
} from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import { getConfiguredHideFrom } from 'lib/grafana/fields/seriesConfig';

export interface XYTooltipSeries {
  name: string;
  x: Field;
  y: Field;
  fields: Field[];
  labels: string[];
}

export interface XYTooltipRow {
  field: Field;
  label: string;
  value: string;
}

function stripSeriesName(name: string, seriesName: string): string {
  return name !== seriesName && name.includes(' ') ? name.replace(seriesName, '').trim() : name;
}

export function getXYTooltipSeries(
  frames: DataFrame[],
  pairs: Array<{ x: Field; y: Field }>,
  fieldConfig: FieldConfigSource
): Array<XYTooltipSeries | undefined> {
  const hideFrom = getConfiguredHideFrom(fieldConfig);
  const drawn = new Set(pairs.map(({ y }) => y));
  return pairs.map(({ x, y }) => {
    const frame = frames.find((candidate) => candidate.fields.includes(y));
    if (!frame) {
      return undefined;
    }
    const rest = frame.fields.filter(
      (field) =>
        field !== x && !drawn.has(field) && (field.type !== FieldType.number || hideFrom(field, frame, frames).viz)
    );
    const name = getFieldDisplayName(y, frame, frames);
    const fields = [x, y, ...rest].filter((field) => !hideFrom(field, frame, frames).tooltip);
    const labels = fields.map((field) => stripSeriesName(getFieldDisplayName(field, frame, frames), name));
    return { name, x, y, fields, labels };
  });
}

export function getXYTooltipRows(
  series: XYTooltipSeries,
  rowIndex: number,
  theme: GrafanaTheme2,
  timeZone?: TimeZone
): XYTooltipRow[] {
  return series.fields.map((field, i) => ({
    field,
    label: series.labels[i],
    value: formatFieldValue(field, rowIndex, theme, timeZone),
  }));
}

export function formatFieldValue(field: Field, rowIndex: number, theme: GrafanaTheme2, timeZone?: TimeZone): string {
  const display = field.display ?? getDisplayProcessor({ field, theme, timeZone });
  return formattedValueToString(display(field.values[rowIndex]));
}
