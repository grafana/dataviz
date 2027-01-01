import { getGaugeSegmentCount, getGaugeSegmentGap, layoutGaugeSegments } from './segments';

// A large gauge: all segments that an option can ask for fit on its inner edge.
const large = { radius: 400, barWidth: 40 };

describe('getGaugeSegmentGap', () => {
  it('is the spacing times the arc divided by 1.5 times the count', () => {
    expect(getGaugeSegmentGap(0.3, 10, 220)).toBeCloseTo(0.3 * (220 / 15), 9);
  });

  it('has a maximum of at least 2 degrees for many segments', () => {
    expect(getGaugeSegmentGap(1, 100, 220)).toBe(2);
  });

  it('is 0 with no spacing', () => {
    expect(getGaugeSegmentGap(0, 10, 360)).toBe(0);
  });
});

describe('getGaugeSegmentCount', () => {
  it('keeps the count when the segments fit', () => {
    expect(getGaugeSegmentCount(10, 0.3, 220, large)).toBe(10);
  });

  it('gives fewer segments to a small gauge', () => {
    // The inner edge is 2 pi * 15 * 220 / 360 = 57.6 pixels, and each segment needs the gap plus 3.
    expect(getGaugeSegmentCount(100, 0.5, 220, { radius: 20, barWidth: 10 })).toBe(14);
  });
});

describe('layoutGaugeSegments', () => {
  it('gives each segment the same part of the arc, with the gap at its end', () => {
    const segments = layoutGaugeSegments({ count: 4, spacing: 0.3, arcDegrees: 360, geometry: large, fraction: 0.5 });
    const gap = getGaugeSegmentGap(0.3, 4, 360) / 360;

    expect(segments.map((segment) => segment.from)).toEqual([0, 0.25, 0.5, 0.75]);
    segments.forEach((segment) => expect(segment.to - segment.from).toBeCloseTo(0.25 - gap, 9));
  });

  it('fills the segments that start before the value', () => {
    const segments = layoutGaugeSegments({ count: 4, spacing: 0, arcDegrees: 220, geometry: large, fraction: 0.6 });
    expect(segments.map((segment) => segment.filled)).toEqual([true, true, true, false]);
  });

  it('fills no segment for a value at the minimum or with no number', () => {
    for (const fraction of [0, NaN]) {
      const segments = layoutGaugeSegments({ count: 5, spacing: 0.3, arcDegrees: 220, geometry: large, fraction });
      expect(segments.some((segment) => segment.filled)).toBe(false);
    }
  });

  it('fills all segments for a value at the maximum', () => {
    const segments = layoutGaugeSegments({ count: 5, spacing: 0.3, arcDegrees: 220, geometry: large, fraction: 1 });
    expect(segments.every((segment) => segment.filled)).toBe(true);
  });

  it('has segments that touch with no spacing', () => {
    const segments = layoutGaugeSegments({ count: 3, spacing: 0, arcDegrees: 220, geometry: large, fraction: 1 });
    expect(segments.map((segment) => segment.to)).toEqual([1 / 3, 2 / 3, 1]);
  });

  it('gives no segment when none fits', () => {
    expect(
      layoutGaugeSegments({ count: 10, spacing: 1, arcDegrees: 220, geometry: { radius: 2, barWidth: 2 }, fraction: 1 })
    ).toEqual([]);
  });
});
