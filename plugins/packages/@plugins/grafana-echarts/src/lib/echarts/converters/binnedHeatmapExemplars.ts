import { type DataFrame } from '@grafana/data';
import { type BinnedHeatmapData, type HeatmapRowLabels } from './binnedHeatmap';

// The place of each exemplar marker on the binned heatmap, as core `getExemplarYValues`.
// Core reference: public/app/plugins/panel/heatmap/fields.ts

/** An exemplar marker: its time, its value on the Y axis of the cells, and the row of the exemplar in its frame. */
export interface HeatmapExemplarPoint {
  x: number;
  y: number;
  rowIndex: number;
}

/**
 * The marker of each exemplar of `frame` that has a place on `data`. The first field of the frame is the time of
 * an exemplar, and the second field is its value. The Y of a marker is:
 * - on ordinal rows, the center of the row that has the label of the exemplar (`le` for Prometheus). When the frame
 *   has no field for that label, the `le` or `ge` bucket that contains the value.
 * - on a numeric Y axis, the value. A calculated heatmap has a numeric Y axis.
 *
 * Differences from core: an exemplar with a label that no row has gets no marker. Core puts it on row -1 and extends
 * the Y axis to it. On rows with no label, no exemplar gets a marker. Core puts each one at its value on the row axis.
 */
export function placeHeatmapExemplars(data: BinnedHeatmapData, frame: DataFrame): HeatmapExemplarPoint[] {
  const [times = [], values = []] = frame.fields.map((field): unknown[] => field.values);
  const rows = data.rowLabels && rowIndexes(data.rowLabels, frame, values);
  const points: HeatmapExemplarPoint[] = [];
  for (let i = 0; i < frame.length; i++) {
    const x = times[i];
    const row = rows?.[i];
    const y = rows ? (row === undefined ? NaN : row + 0.5) : values[i];
    if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y, rowIndex: i });
    }
  }
  return points;
}

/** The row of each exemplar on ordinal rows, or `undefined` for an exemplar with no row. */
function rowIndexes({ name, values: labels }: HeatmapRowLabels, frame: DataFrame, values: unknown[]) {
  const none = () => new Array<number | undefined>(frame.length).fill(undefined);
  if (!name) {
    return none();
  }
  const labelField = frame.fields.find((field) => field.name === name);
  if (labelField) {
    const rowOf = new Map<string, number>();
    labels.forEach((label, row) => {
      if (!rowOf.has(label)) {
        rowOf.set(label, row);
      }
    });
    return labelField.values.map((label: unknown) => (typeof label === 'string' ? rowOf.get(label) : undefined));
  }
  if (name !== 'le' && name !== 'ge') {
    return none();
  }
  // Some data sources give the value of an exemplar and not the label of its bucket.
  const bounds = labels.map(parseBound);
  if (bounds.length === 0 || bounds.some(Number.isNaN)) {
    return none();
  }
  return values.map((value) => {
    if (typeof value !== 'number') {
      return undefined;
    }
    // `le`: the first bucket with an upper bound at or above the value. `ge`: the last bucket with a lower bound at
    // or below the value.
    const row = name === 'le' ? bounds.findIndex((bound) => bound >= value) : lastIndexAtOrBelow(bounds, value);
    return row === -1 ? undefined : row;
  });
}

function lastIndexAtOrBelow(bounds: number[], value: number): number {
  for (let row = bounds.length - 1; row >= 0; row--) {
    if (bounds[row] <= value) {
      return row;
    }
  }
  return -1;
}

/** A bound of a bucket label, as `parseSampleValue` of `@grafana/prometheus`: `+Inf` is `Infinity`. */
function parseBound(label: string): number {
  return /^[+-]?inf(?:inity)?$/i.test(label) ? (label.startsWith('-') ? -Infinity : Infinity) : parseFloat(label);
}
