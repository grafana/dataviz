import { dateTime, type Field, type FieldSparkline, FieldType } from '@grafana/data';
import {
  getSparklineMaxGap,
  getSparklineXRange,
  getSparklineYRange,
  layoutSparklineSegments,
  prepareSparkline,
} from './sparkline';

const numberField = (values: Array<number | null>, extra: Partial<Field> = {}): Field => ({
  name: 'value',
  type: FieldType.number,
  values,
  config: {},
  ...extra,
});
const timeField = (values: number[]): Field => ({ name: 'time', type: FieldType.time, values, config: {} });
const withRange = (min: number, max: number, config = {}) =>
  numberField([min, max], { config, state: { range: { min, max, delta: max - min } } });

describe('prepareSparkline', () => {
  it('sorts the rows by x', () => {
    const { x, y } = prepareSparkline({ y: numberField([3, 1, 2]), x: timeField([3000, 1000, 2000]) });
    expect(x?.values).toEqual([1000, 2000, 3000]);
    expect(y.values).toEqual([1, 2, 3]);
  });

  // A check that samples the timestamps (`isLikelyAscendingVector`) does not see two rows that are swapped
  // between two samples. The line then goes back in time and splits at the two jumps of 2 intervals.
  it('sorts the rows when two rows of a long sparkline are swapped', () => {
    const times = Array.from({ length: 100 }, (_, i) => i * 1000);
    [times[1], times[2]] = [times[2], times[1]];
    const x = { ...timeField(times), config: { interval: 1000 } };
    const prepared = prepareSparkline({ y: numberField(times.map((time) => time / 1000)), x });

    expect(prepared.x?.values).toEqual(Array.from({ length: 100 }, (_, i) => i * 1000));
    expect(prepared.y.values).toEqual(Array.from({ length: 100 }, (_, i) => i));
    const segments = layoutSparklineSegments({
      x: prepared.x?.values,
      y: prepared.y.values,
      xRange: [0, 99000],
      yRange: [0, 99],
      rect: { x: 0, y: 0, width: 100, height: 10 },
      maxGap: getSparklineMaxGap(prepared),
    });
    expect(segments).toHaveLength(1);
  });

  it('keeps a sparkline that is already in order', () => {
    const sparkline = { y: numberField([1, null, 3]), x: timeField([1000, 2000, 3000]) };
    expect(prepareSparkline(sparkline)).toBe(sparkline);
  });

  // One day with an interval of 1 ms is more than 86 million missing intervals.
  it('adds no row for a missing interval', () => {
    const x = { ...timeField([0, 86400000]), config: { interval: 1 } };
    expect(prepareSparkline({ y: numberField([1, 2]), x }).y.values).toHaveLength(2);
  });

  it('keeps the rows of a sparkline with no x field', () => {
    expect(prepareSparkline({ y: numberField([1, 2]) }).y.values).toEqual([1, 2]);
  });
});

describe('getSparklineMaxGap', () => {
  const y = numberField([1, 2]);

  it('is the interval of a time field', () => {
    expect(getSparklineMaxGap({ y, x: { ...timeField([1000, 5000]), config: { interval: 1000 } } })).toBe(1000);
  });

  it('is undefined with no interval, with no x field, and for an x field that is not a time field', () => {
    expect(getSparklineMaxGap({ y, x: timeField([1000, 5000]) })).toBeUndefined();
    expect(getSparklineMaxGap({ y })).toBeUndefined();
    expect(getSparklineMaxGap({ y, x: numberField([1, 5], { config: { interval: 1 } }) })).toBeUndefined();
  });
});

describe('getSparklineXRange', () => {
  it('is the row index when the sparkline has no x field', () => {
    expect(getSparklineXRange({ y: numberField([1, 2, 3]) })).toEqual([0, 2]);
  });

  it('is the first and the last x value when there is no time range', () => {
    expect(getSparklineXRange({ y: numberField([1, 2]), x: timeField([1000, 5000]) })).toEqual([1000, 5000]);
  });

  it('is the time range of the panel for a time field', () => {
    const sparkline: FieldSparkline = {
      y: numberField([1, 2]),
      x: timeField([1000, 5000]),
      timeRange: { from: dateTime(0), to: dateTime(9000), raw: { from: 'now-9s', to: 'now' } },
    };
    expect(getSparklineXRange(sparkline)).toEqual([0, 9000]);
  });
});

describe('getSparklineYRange', () => {
  it('is the range of the field', () => {
    expect(getSparklineYRange({ y: withRange(10, 90) })).toEqual([10, 90]);
  });

  it('is undefined when the field has no range', () => {
    expect(getSparklineYRange({ y: numberField([1, 2]) })).toBeUndefined();
  });

  it('is made wider by the min and the max of the field config', () => {
    expect(getSparklineYRange({ y: withRange(10, 90, { min: 0, max: 100 }) })).toEqual([0, 100]);
    expect(getSparklineYRange({ y: withRange(10, 90, { min: 20, max: 80 }) })).toEqual([10, 90]);
  });

  it('includes a numeric No value option', () => {
    expect(getSparklineYRange({ y: withRange(10, 90, { noValue: '-5' }) })).toEqual([-5, 90]);
    expect(getSparklineYRange({ y: withRange(10, 90, { noValue: 'N/A' }) })).toEqual([10, 90]);
  });

  it.each([
    ['zero', 0, [0, 1]],
    ['a positive number', 4, [4, 8]],
    ['a negative number', -4, [-8, -4]],
  ])('is made wider when the two ends are %s', (_, value, expected) => {
    expect(getSparklineYRange({ y: withRange(value, value) })).toEqual(expected);
  });
});

describe('layoutSparklineSegments', () => {
  const rect = { x: 10, y: 20, width: 100, height: 50 };

  it('puts the minimum at the bottom and the maximum at the top of the rectangle', () => {
    const segments = layoutSparklineSegments({ y: [0, 10, 5], xRange: [0, 2], yRange: [0, 10], rect });
    expect(segments).toEqual([
      [
        [10, 70],
        [60, 20],
        [110, 45],
      ],
    ]);
  });

  it('uses the x values and the x range', () => {
    const [segment] = layoutSparklineSegments({ x: [25, 50], y: [0, 0], xRange: [0, 100], yRange: [0, 1], rect });
    expect(segment.map(([x]) => x)).toEqual([35, 60]);
  });

  it('starts a new segment after a value that is not a number', () => {
    const segments = layoutSparklineSegments({
      y: [1, 2, null, undefined, NaN, 3, 4],
      xRange: [0, 6],
      yRange: [0, 4],
      rect,
    });
    expect(segments.map((segment) => segment.length)).toEqual([2, 2]);
  });

  it('starts a new segment after an x distance that is larger than the maximum gap', () => {
    const lengths = (maxGap?: number) =>
      layoutSparklineSegments({
        x: [0, 10, 20, 50, 60],
        y: [1, 2, 3, 4, 5],
        xRange: [0, 60],
        yRange: [0, 5],
        rect,
        maxGap,
      }).map((segment) => segment.length);
    expect(lengths(10)).toEqual([3, 2]);
    expect(lengths(30)).toEqual([5]);
    expect(lengths()).toEqual([5]);
  });

  it('gives no segment for no numbers', () => {
    expect(layoutSparklineSegments({ y: [null, null], xRange: [0, 1], yRange: [0, 1], rect })).toEqual([]);
  });

  it('puts the points at the middle when a range has no length', () => {
    const [segment] = layoutSparklineSegments({ y: [5, 5], xRange: [3, 3], yRange: [5, 5], rect });
    expect(segment).toEqual([
      [60, 45],
      [60, 45],
    ]);
  });
});
