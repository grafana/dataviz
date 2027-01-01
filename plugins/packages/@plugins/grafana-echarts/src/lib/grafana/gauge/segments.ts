import { type GaugeGeometry } from './layout';

// The segments of a gauge bar, as core Gauge `segmentCount` and `segmentSpacing`.
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/RadialGauge/RadialBarSegmented.tsx

/** One segment of the bar, as parts of the arc: 0 is the start of the arc, 1 is the end. */
export interface GaugeSegmentSlot {
  from: number;
  to: number;
  /** The part of the range where the segment starts. Core colors the segment with the color of this value. */
  start: number;
  /** The value covers the start of the segment. */
  filled: boolean;
}

/**
 * The angle between two segments, in degrees. The maximum is the arc divided by 1.5 times the count, and at least
 * 2 degrees. Core `getAngleBetweenSegments`.
 */
export function getGaugeSegmentGap(spacing: number, count: number, arcDegrees: number): number {
  return spacing * Math.max(arcDegrees / 1.5 / count, 2);
}

/**
 * The number of segments that fit on the inner edge of the bar. A small gauge gets fewer segments than the option
 * asks for. Core `getOptimalSegmentCount`.
 */
export function getGaugeSegmentCount(
  count: number,
  spacing: number,
  arcDegrees: number,
  geometry: Pick<GaugeGeometry, 'radius' | 'barWidth'>
): number {
  const gap = getGaugeSegmentGap(spacing, count, arcDegrees);
  const innerRadius = geometry.radius - geometry.barWidth / 2;
  const innerLength = Math.PI * innerRadius * 2 * (arcDegrees / 360);
  return Math.max(0, Math.min(Math.floor(innerLength / (gap + 3)), count));
}

/**
 * The segments of a bar with `count` segments. Each segment has the same part of the arc, and the gap is at its
 * end. `fraction` is the part of the range that the value covers (`NaN` for no number).
 */
export function layoutGaugeSegments({
  count,
  spacing,
  arcDegrees,
  geometry,
  fraction,
}: {
  count: number;
  spacing: number;
  arcDegrees: number;
  geometry: Pick<GaugeGeometry, 'radius' | 'barWidth'>;
  fraction: number;
}): GaugeSegmentSlot[] {
  const fitted = getGaugeSegmentCount(count, spacing, arcDegrees, geometry);
  if (fitted < 1) {
    return [];
  }
  const gap = getGaugeSegmentGap(spacing, count, arcDegrees) / arcDegrees;
  const slot = 1 / fitted;
  const length = Math.max(slot - gap, 0);
  return Array.from({ length: fitted }, (_, index) => {
    const from = index * slot;
    return { from, to: from + length, start: from, filled: from < fraction };
  });
}
