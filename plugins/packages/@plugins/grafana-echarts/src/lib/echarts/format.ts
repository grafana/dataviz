const DURATION_UNITS: Array<[string, number]> = [
  ['year', 31_536_000_000],
  ['month', 2_592_000_000],
  ['week', 604_800_000],
  ['day', 86_400_000],
  ['h', 3_600_000],
  ['m', 60_000],
  ['s', 1000],
  ['ms', 1],
];

/**
 * A duration as a whole number of its largest unit, for example `1 m` or `2 days`. A port of
 * `formatMilliseconds` of the core Heatmap tooltip.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/heatmap/tooltip/utils.ts
 */
export function formatMilliseconds(milliseconds: number): string {
  const [unit, size] = DURATION_UNITS.find(([, ms]) => milliseconds >= ms) ?? ['ms', 1];
  const value = milliseconds >= size ? Math.floor(milliseconds / size) : 1;
  return `${value} ${unit}${value !== 1 && unit.length > 2 ? 's' : ''}`;
}

/**
 * Format a numeric bucket bound compactly (integers stay bare, others get 3 sig figs).
 * Infinity uses Prometheus-style +/-Inf labels.
 */
export function formatBucketBound(value: number): string {
  if (!Number.isFinite(value)) {
    return value > 0 ? '+Inf' : '-Inf';
  }
  return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(3)));
}
