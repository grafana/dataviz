import { type DataFrame, type Field, type GrafanaTheme2 } from '@grafana/data';
import { debug, LOG_LEVELS } from 'development';
import { findCategoryField, mapNumericFields } from 'lib/echarts/converters/frames';
import { isNumberField } from 'lib/grafana/narrowing';

/**
 * A single matrix heatmap cell as the tuple the native ECharts heatmap series
 * consumes: `[xIndex, yIndex, value]`, where the indices point into the X/Y
 * category arrays. `value` is `null` for missing/non-finite entries so the tile
 * renders empty rather than as 0.
 * https://echarts.apache.org/en/option.html#series-heatmap.data
 */
export type MatrixHeatmapCell = [number, number, number | null];

/**
 * The chart-agnostic matrix heatmap model: the category labels for both axes and
 * the cell tuples, plus the value range needed to size the visualMap.
 */
export interface MatrixHeatmapData {
  /** X-axis categories: the display names of the numeric fields (one column each). */
  xCategories: string[];
  /** Y-axis categories: the row values of the string fields (one row each). */
  yCategories: string[];
  cells: MatrixHeatmapCell[];
  /** Min/max of finite cell values, for the visualMap color range. */
  valueMin: number;
  valueMax: number;
  xField: Field<number>;
  /**
   * The field and the frame row behind each cell, as
   * `sources[xIndex].get(yIndex)`, so a hovered cell resolves the data links of
   * its own field and row. A cell that no frame supplies has no entry.
   */
  sources: Array<Map<number, { field: Field<number>; rowIndex: number }>>;
  yField: Field<string>;
}

/**
 * Convert Grafana frames into the matrix heatmap model using the wide/pivot
 * shape: the string field of a frame supplies the Y (row) categories and each
 * numeric field is an X (column) category labelled by its display name. A cell
 * holds the value of that numeric field at that row.
 *
 * Each frame that has a string field and a numeric field supplies cells. A
 * frame with no rows does not count when another frame has rows:
 *
 * - One such frame: the rows and the columns keep their position, so duplicate
 *   row labels stay as repeated categories.
 * - Several frames: the rows are the union of the row labels, and the columns
 *   are the union of the display names, both in first-appearance order. A cell
 *   joins by row label and column name, so a frame can add rows, columns, or
 *   both. A cell that no frame supplies has no tuple. When two rows supply the
 *   same cell, the first one wins.
 *
 * Returns `null` when no frame has both field types, so the caller can render
 * an empty panel.
 *
 * See https://grafana.com/developers/dataplane/numeric
 */
export function frameToMatrixHeatmap(frames: DataFrame[], theme: GrafanaTheme2): MatrixHeatmapData | null {
  const matrixFrames = frames.flatMap((frame) => {
    const yField = findCategoryField(frame);
    const xField = frame.fields.find(isNumberField);
    return yField && xField ? [{ frame, yField, xField }] : [];
  });
  if (matrixFrames.length === 0) {
    debug('matrix heatmap has no frame with a category field and a numeric field', LOG_LEVELS.info);
    return null;
  }

  // A frame with no rows supplies no cells, so it must not change how the other frames draw.
  const withRows = matrixFrames.filter(({ yField }) => yField.values.length > 0);
  const parts = withRows.length > 0 ? withRows : matrixFrames;
  const joined = parts.length > 1;
  const xCategories: string[] = [];
  const yCategories: string[] = [];
  const xIndexes = new Map<string, number>();
  const yIndexes = new Map<string, number>();
  // The axis index of a label. With one frame, each label gets a new index, so duplicates stay.
  const indexOf = (categories: string[], indexes: Map<string, number>, label: string): number => {
    const known = joined ? indexes.get(label) : undefined;
    if (known !== undefined) {
      return known;
    }
    indexes.set(label, categories.length);
    return categories.push(label) - 1;
  };

  const sources: MatrixHeatmapData['sources'] = [];
  let duplicates = 0;
  for (const { frame, yField } of parts) {
    const rows = yField.values.map((label) => indexOf(yCategories, yIndexes, label));
    for (const { field, name } of mapNumericFields(frame, frames, theme)) {
      const column = (sources[indexOf(xCategories, xIndexes, name)] ??= new Map());
      rows.forEach((y, rowIndex) => {
        // The first row wins, also when its value is null.
        if (column.has(y)) {
          duplicates++;
        } else {
          column.set(y, { field, rowIndex });
        }
      });
    }
  }
  if (duplicates > 0) {
    debug(`Matrix: ${duplicates} duplicate cell(s) ignored; the first frame and row wins`, LOG_LEVELS.warn);
  }

  const cells: MatrixHeatmapCell[] = [];
  let valueMin = Infinity;
  let valueMax = -Infinity;

  for (let c = 0; c < xCategories.length; c++) {
    // Only the supplied cells get a tuple: ECharts draws no tile for an absent cell, and a join of
    // many frames is sparse. The sort keeps the rows of a column in axis order.
    // https://echarts.apache.org/en/option.html#series-heatmap.data
    for (const [r, source] of [...sources[c]].sort(([a], [b]) => a - b)) {
      const raw = source.field.values[source.rowIndex];
      const value = Number.isFinite(raw) ? raw : null;
      if (value != null) {
        valueMin = Math.min(valueMin, value);
        valueMax = Math.max(valueMax, value);
      } else {
        debug('invalid matrix cell value', LOG_LEVELS.debug, { raw });
      }
      cells.push([c, r, value]);
    }
  }

  if (!Number.isFinite(valueMin)) {
    valueMin = 0;
    valueMax = 0;
    debug('Matrix: unable to calculate min value', LOG_LEVELS.warn, { valueMin });
  }

  return {
    xCategories,
    yCategories,
    cells,
    valueMin,
    valueMax,
    xField: parts[0].xField,
    sources,
    yField: parts[0].yField,
  };
}
