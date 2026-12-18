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

  it('gives only the series at the nearest time when the series have different times', () => {
    const result = seriesAtTime([series('a', [0, 10], [1, 2]), series('b', [0, 7], [3, 4])], at(8));

    expect(result).toEqual({ time: at(7), items: [{ seriesIndex: 1, dataIndex: 1 }] });
  });

  it('takes the earlier time when two times are at the same distance', () => {
    const result = seriesAtTime([series('a', [14], [1]), series('b', [10], [2])], at(12));

    expect(result).toEqual({ time: at(10), items: [{ seriesIndex: 1, dataIndex: 0 }] });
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
