import {
  type DataFrame,
  type Field,
  FieldType,
  formattedValueToString,
  getDisplayProcessor,
  getFieldDisplayName,
  type GrafanaTheme2,
} from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import { isTimeField } from 'lib/grafana/narrowing';

/**
 * Apply the "X Axis" option of the cartesian panel (core Bar chart `xField`). In each frame that has the field,
 * the field becomes the first string field, with its display text as the values, and the time fields go. The
 * converters then read it as the category field. A frame without the field does not change, so the x-axis is
 * the default one, as core `prepSeries`.
 * https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/bar-chart/#x-axis
 */
export function applyXField(
  frames: DataFrame[],
  name: string | undefined,
  theme: GrafanaTheme2,
  timeZone?: TimeZone
): DataFrame[] {
  if (!name) {
    return frames;
  }
  return frames.map((frame) => {
    const xField = frame.fields.find(
      (field) => getFieldDisplayName(field, frame, frames) === name || field.name === name
    );
    if (!xField) {
      return frame;
    }
    const others = frame.fields.filter((field) => field !== xField && !isTimeField(field));
    return { ...frame, fields: [toStringField(xField, theme, timeZone), ...others] };
  });
}

/** The field as a string field of its display text. A string field does not change. */
function toStringField(field: Field, theme: GrafanaTheme2, timeZone?: TimeZone): Field {
  if (field.type === FieldType.string) {
    return field;
  }
  const display = field.display ?? getDisplayProcessor({ field, theme, timeZone });
  return {
    ...field,
    type: FieldType.string,
    values: field.values.map((value) => formattedValueToString(display(value))),
  };
}
