import { type Field } from '@grafana/data';

export interface HeatmapColumn {
  counts: number[];
  active: number;
}

export type HeatmapColumnReader = (rowIndex: number) => HeatmapColumn;

export type HeatmapColumnReaders = Map<Field<number>, HeatmapColumnReader>;

const toCount = (value: number | null | undefined): number =>
  value != null && Number.isFinite(value) && value > 0 ? value : 0;

export function getRowsColumnReaders(fields: Array<Field<number>>): HeatmapColumnReaders {
  return new Map(
    fields.map((field, active) => [
      field,
      (rowIndex) => ({ counts: fields.map(({ values }) => toCount(values[rowIndex])), active }),
    ])
  );
}

export function getDenseColumnReader(xs: number[], ys: number[], values: number[]): HeatmapColumnReader {
  let bounds: number[] | undefined;
  return (rowIndex) => {
    bounds ??= Array.from(new Set(ys)).sort((a, b) => a - b);
    const x = xs[rowIndex];
    const valueOfBound = new Map<number, number>();
    for (let i = xs.indexOf(x); i !== -1; i = xs.indexOf(x, i + 1)) {
      valueOfBound.set(ys[i], values[i]);
    }
    return {
      counts: bounds.map((bound) => toCount(valueOfBound.get(bound))),
      active: bounds.indexOf(ys[rowIndex]),
    };
  };
}
