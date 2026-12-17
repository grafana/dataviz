import { type ValueFormatter } from '@grafana/data';
import { SortOrder } from '@grafana/schema';
import { buildSyncedSeriesTooltip, seriesAtTime, type SyncedSeries } from './synced';

const T0 = Date.UTC(2024, 0, 1);
const MINUTE = 60_000;
const at = (minutes: number) => T0 + minutes * MINUTE;

const series = (name: string, minutes: number[], values: Array<number | null>, color = 'red'): SyncedSeries => ({
  name,
  color,
  x: minutes.map(at),
  values,
});

const formatValue: ValueFormatter = (value) => ({ text: `${value}` });

describe('seriesAtTime', () => {
  it('gives each series with a value at the time nearest to the cursor', () => {
    const result = seriesAtTime([series('a', [0, 10, 20], [1, 2, 3]), series('b', [0, 10, 20], [4, 5, 6])], at(12));

    expect(result).toEqual({
      time: at(10),
      items: [
        { seriesIndex: 0, dataIndex: 1 },
        { seriesIndex: 1, dataIndex: 1 },
      ],
    });
  });

  it('leaves out a series with no value at that time', () => {
    const result = seriesAtTime([series('a', [0, 10], [1, 2]), series('b', [0, 10], [4, null])], at(9));

    expect(result?.items).toEqual([{ seriesIndex: 0, dataIndex: 1 }]);
  });

  it('gives each series at its own nearest time when the series have different times', () => {
    const result = seriesAtTime([series('a', [0, 10], [1, 2]), series('b', [0, 7], [3, 4])], at(8));

    expect(result).toEqual({
      time: at(7),
      items: [
        { seriesIndex: 0, dataIndex: 1 },
        { seriesIndex: 1, dataIndex: 1 },
      ],
    });
  });

  it('takes the earlier time for the header when two times are at the same distance', () => {
    const result = seriesAtTime([series('a', [14], [1]), series('b', [10], [2])], at(12));

    expect(result).toEqual({
      time: at(10),
      items: [
        { seriesIndex: 0, dataIndex: 0 },
        { seriesIndex: 1, dataIndex: 0 },
      ],
    });
  });

  it('keeps a real nearest point of every series at each time, as core does for different time steps', () => {
    // The dense series is every 10 minutes and the sparse one every hour, as the table of #1050.
    const dense = series('dense', [0, 10, 20, 30, 40, 50, 60], [20, 21, 23, 27, 31, 36, 42]);
    const sparse = series('sparse', [0, 60], [50, 60]);
    const cases: Array<[number, number, number, number, number]> = [
      [0, 20, 50, 0, 0],
      [10, 21, 50, 1, 0],
      [20, 23, 50, 2, 0],
      [30, 27, 50, 3, 0],
      [40, 31, 60, 4, 1],
      [50, 36, 60, 5, 1],
      [60, 42, 60, 6, 1],
    ];

    for (const [minute, denseValue, sparseValue, denseIndex, sparseIndex] of cases) {
      const result = seriesAtTime([dense, sparse], at(minute));
      expect(result?.items).toEqual([
        { seriesIndex: 0, dataIndex: denseIndex },
        { seriesIndex: 1, dataIndex: sparseIndex },
      ]);
      expect([dense.values[denseIndex], sparse.values[sparseIndex]]).toEqual([denseValue, sparseValue]);
    }
  });

  it('snaps every series to the nearest time of all series between its points', () => {
    const dense = series('dense', [0, 10, 20, 30, 40, 50, 60], [20, 21, 23, 27, 31, 36, 42]);
    const sparse = series('sparse', [0, 60], [50, 60]);

    const result = seriesAtTime([dense, sparse], at(32));

    expect(result).toEqual({
      time: at(30),
      items: [
        { seriesIndex: 0, dataIndex: 3 },
        { seriesIndex: 1, dataIndex: 0 },
      ],
    });
    expect([dense.values[3], sparse.values[0]]).toEqual([27, 50]);
  });

  it('looks for a real point within 15 px of a gap, and leaves the series out beyond that, as core does', () => {
    const gap = [series('a', [0, 1, 2], [10, null, 20])];
    const near = (time: number) => seriesAtTime(gap, time, { timeToPixel: (t) => ((t - T0) / MINUTE) * 10 });

    expect(near(at(1.2))?.items).toEqual([{ seriesIndex: 0, dataIndex: 2 }]);
    expect(near(at(1))?.items).toEqual([{ seriesIndex: 0, dataIndex: 0 }]);

    const farGap = [series('a', [0, 20, 40], [10, null, 20])];
    expect(seriesAtTime(farGap, at(20), { timeToPixel: (t) => (t - T0) / MINUTE })).toBeNull();
  });

  it('keeps a real nearest point at any distance when no pixel scale is given', () => {
    const result = seriesAtTime([series('a', [0, 40], [1, 2])], at(21));

    expect(result?.items).toEqual([{ seriesIndex: 0, dataIndex: 1 }]);
  });

  it('gives nothing when no series has a value', () => {
    expect(seriesAtTime([series('a', [], [])], at(1))).toBeNull();
  });
});

describe('buildSyncedSeriesTooltip', () => {
  const build = (all: SyncedSeries[], rowOptions = {}) =>
    buildSyncedSeriesTooltip(() => ({
      series: all,
      resolveValueFormatter: () => formatValue,
      rowOptions,
      timeZone: 'utc',
    }));

  it('shows each series at the time under the header of that time, as an All tooltip', () => {
    const model = build([series('a', [0, 10], [1, 2], 'red'), series('b', [0, 10], [3, 4], 'blue')])(at(11));

    expect(model?.header.value).toBe('2024-01-01 00:10:00');
    expect(model?.rows.map(({ label, value, color }) => [label, value, color])).toEqual([
      ['a', '2', 'red'],
      ['b', '4', 'blue'],
    ]);
  });

  it('lists each series at its own nearest time when their steps differ', () => {
    const model = build([
      series('dense', [0, 10, 20], [20, 21, 23], 'red'),
      series('sparse', [0, 60], [50, 60], 'blue'),
    ])(at(10));

    expect(model?.header.value).toBe('2024-01-01 00:10:00');
    expect(model?.rows.map(({ label, value, color }) => [label, value, color])).toEqual([
      ['dense', '21', 'red'],
      ['sparse', '50', 'blue'],
    ]);
  });

  it('applies the sort and the hide zeros options of the panel tooltip', () => {
    const tooltip = build([series('a', [0], [1]), series('b', [0], [0]), series('c', [0], [5])], {
      sort: SortOrder.Descending,
      hideZeros: true,
    });

    expect(tooltip(at(0))?.rows.map(({ label }) => label)).toEqual(['c', 'a']);
  });

  it('gives no tooltip when no row is left', () => {
    expect(build([series('a', [0], [0])], { hideZeros: true })(at(0))).toBeNull();
  });

  it('reads the series at the first call only, and gives the same model for the same time', () => {
    const prepare = jest.fn(() => ({
      series: [series('a', [0, 10], [1, 2])],
      resolveValueFormatter: () => formatValue,
      rowOptions: {},
      timeZone: 'utc',
    }));
    const tooltip = buildSyncedSeriesTooltip(prepare);

    expect(prepare).not.toHaveBeenCalled();
    const first = tooltip(at(9));
    expect(tooltip(at(11))).toBe(first);
    expect(tooltip(at(1))).not.toBe(first);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
});
