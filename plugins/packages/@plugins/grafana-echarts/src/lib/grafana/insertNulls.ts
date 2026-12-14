import { type DataFrame } from '@grafana/data';
import { getFieldConfigFromField } from 'lib/grafana/fields/fieldConfig';
import { isTimeField } from 'lib/grafana/narrowing';

/**
 * Core Time series "Disconnect values" (`custom.insertNulls`): where the time between two rows is more
 * than the threshold (milliseconds, ascending or descending rows), add a null row, so the line breaks there. As core
 * `applyNullInsertThreshold`, with two differences: one null row for each gap, so the work does not grow
 * with the length of the gap, and `config.interval` of the time field is not a threshold.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/transformations/transformers/nulls/nullInsertThreshold.ts
 */
export function insertNullRows(frames: DataFrame[]): DataFrame[] {
  return frames.map((frame) => {
    const time = frame.fields.find(isTimeField);
    const thresholds = frame.fields
      .map((field) => getFieldConfigFromField(field).custom?.insertNulls)
      .filter((value): value is number => typeof value === 'number' && value > 0);
    if (!time || thresholds.length === 0) {
      return frame;
    }
    // shortcut: the fields of a frame share their rows, so the smallest threshold breaks each line of the
    // frame; upgrade when the fields of one frame need different thresholds.
    const threshold = Math.min(...thresholds);
    // The source row of each new row. -1 is an added null row.
    const rows: number[] = [];
    for (let row = 0; row < time.values.length; row++) {
      // The absolute time, because the rows can be in descending time order.
      if (row > 0 && Math.abs(time.values[row] - time.values[row - 1]) > threshold) {
        rows.push(-1);
      }
      rows.push(row);
    }
    if (rows.length === time.values.length) {
      return frame;
    }
    return {
      ...frame,
      length: rows.length,
      fields: frame.fields.map((field) => ({
        ...field,
        values: rows.map((row, i): unknown => {
          if (row >= 0) {
            return field.values[row];
          }
          if (field !== time) {
            return null;
          }
          // The time of an added row is one threshold from the row before it, toward the next row, as core.
          const before = time.values[rows[i - 1]];
          return before + Math.sign(time.values[rows[i + 1]] - before) * threshold;
        }),
        // A data link reads the row of the source frame, as core `regenerateLinksSupplier`.
        getLinks:
          field.getLinks && ((config) => field.getLinks!({ ...config, valueRowIndex: rows[config.valueRowIndex!] })),
      })),
    };
  });
}
