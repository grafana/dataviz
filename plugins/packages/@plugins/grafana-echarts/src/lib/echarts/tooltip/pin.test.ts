import { type EChartsOption, type SeriesOption } from 'echarts';
import { type CallbackDataParams } from 'echarts/types/dist/shared';
import { type EChartsType, init } from 'lib/echarts/echarts';
import { type Rect } from 'lib/echarts/plotArea';
import { registerTestFamily } from 'test/registerTestFamily';
import { findPin, readPin } from './pin';
import { isMoving, isOnMark, locateMark, type MarkTarget } from './pinnedMark';

registerTestFamily('cartesian');
registerTestFamily('part-to-whole');
registerTestFamily('relations');
registerTestFamily('stream');

let chart: EChartsType;
beforeEach(() => {
  chart = init(document.createElement('div'), null, { width: 400, height: 300, useCoarsePointer: false });
});
afterEach(() => chart.dispose());

const draw = (option: EChartsOption) => chart.setOption({ animation: false, ...option }, { notMerge: true });

const pinItem = (target: MarkTarget, offset = { x: 200, y: 150 }, anchor: Rect | null = null) =>
  readPin(chart, { offset, anchor }, target as CallbackDataParams, null)!;

const pinOnMark = (target: MarkTarget, offset: { x: number; y: number }) => {
  expect(isOnMark(chart, locateMark(chart, target)!, offset)).toBe(true);
  return pinItem(target, offset);
};

const pinAxis = (dataIndex: number, offset: { x: number; y: number }) =>
  readPin(
    chart,
    { offset, anchor: null },
    [{ seriesIndex: 0, dataIndex, axisDim: 'x' }] as unknown as CallbackDataParams[],
    null
  )!;

const pie = (...names: string[]): EChartsOption => ({
  series: { type: 'pie', data: names.map((name, index) => ({ name, value: 10 + index })) },
});

const timeLines = (series: Record<string, Array<[number, number | null]>>): EChartsOption => ({
  xAxis: { type: 'time', min: 1000, max: 5000 },
  yAxis: {},
  series: Object.entries(series).map(([name, data]): SeriesOption => ({ type: 'line', name, data })),
});

const bars = (categories: string[], values = categories.map(() => 50)): EChartsOption => ({
  xAxis: { type: 'category', data: categories },
  yAxis: { max: 100 },
  series: { type: 'bar', data: values },
});

const graph = (...links: Array<[string, string]>): EChartsOption => ({
  series: {
    type: 'graph',
    layout: 'circular',
    data: [...new Set(links.flat())].map((name) => ({ name })),
    links: links.map(([source, target]) => ({ source, target })),
  },
});

const ring = (...names: string[]): EChartsOption => ({
  series: { type: 'pie', radius: [85, 100], data: names.map((name) => ({ name, value: 1 })) },
});

const river = (...layers: string[]): EChartsOption => ({
  singleAxis: { type: 'time' },
  series: {
    type: 'themeRiver',
    data: layers.flatMap((name) => [1000, 2000].map((time): [number, number, string] => [time, 5, name])),
  },
});

const samples: Array<[number, number]> = [
  [1000, 1],
  [2000, 2],
  [3000, 3],
];

describe('findPin', () => {
  it.each<[string, EChartsOption, MarkTarget, EChartsOption, MarkTarget]>([
    ['a slice in its new row', pie('a', 'b', 'c'), { seriesIndex: 0, dataIndex: 2 }, pie('b', 'c'), { dataIndex: 1 }],
    [
      'the second of two slices with one name',
      pie('a', 'b', 'a'),
      { seriesIndex: 0, dataIndex: 2 },
      pie('a', 'a'),
      { dataIndex: 1 },
    ],
    [
      'a bar in its new category',
      bars(['a', 'b', 'c']),
      { seriesIndex: 0, dataIndex: 1 },
      bars(['b', 'c']),
      { dataIndex: 0 },
    ],
    [
      'a point of a series that moved up',
      timeLines({ low: samples, high: samples }),
      { seriesIndex: 1, dataIndex: 1 },
      timeLines({ high: samples }),
      { seriesIndex: 0, dataIndex: 1 },
    ],
    [
      'the row of the same time',
      timeLines({ low: samples }),
      { seriesIndex: 0, dataIndex: 1 },
      timeLines({ low: samples.slice(1) }),
      { dataIndex: 0 },
    ],
    [
      'the row with the same value when a time repeats',
      timeLines({ low: [...samples, [3000, 4]] }),
      { seriesIndex: 0, dataIndex: 2 },
      timeLines({ low: [...samples.slice(1), [3000, 4]] }),
      { dataIndex: 1 },
    ],
    [
      'the same row when a time repeats with new values',
      timeLines({ low: [...samples, [3000, 4]] }),
      { seriesIndex: 0, dataIndex: 3 },
      timeLines({ low: [...samples.slice(0, 2), [3000, 5], [3000, 6]] }),
      { dataIndex: 3 },
    ],
    [
      'the nearest time with a value',
      timeLines({ low: samples }),
      { seriesIndex: 0, dataIndex: 1 },
      timeLines({
        low: [
          [1500, 1],
          [1900, null],
          [2300, 3],
        ],
      }),
      { dataIndex: 2 },
    ],
    [
      'the nearest time with a value when the pinned time lost its value',
      timeLines({ low: samples }),
      { seriesIndex: 0, dataIndex: 1 },
      timeLines({
        low: [
          [1000, 1],
          [2000, null],
          [2300, 3],
        ],
      }),
      { dataIndex: 2 },
    ],
    [
      'a link between two nodes',
      graph(['a', 'b'], ['b', 'c'], ['b', 'd']),
      { seriesIndex: 0, dataIndex: 2, dataType: 'edge' },
      graph(['b', 'c'], ['b', 'd']),
      { dataIndex: 1, dataType: 'edge' },
    ],
    ['a stream layer', river('a', 'b', 'c'), { seriesIndex: 0, dataIndex: 2 }, river('b', 'c'), { dataIndex: 1 }],
  ])('finds %s', (_name, before, target, after, expected) => {
    draw(before);
    const pin = pinItem(target);
    draw(after);
    expect(findPin(chart, pin)?.mark?.target).toMatchObject(expected);
  });

  it.each<[string, EChartsOption, number, EChartsOption]>([
    ['the slice is hidden', pie('a', 'b'), 0, pie('b')],
    ['the series is hidden', timeLines({ low: samples }), 1, timeLines({ high: samples })],
    ['the time is after the last sample', timeLines({ low: samples }), 2, timeLines({ low: samples.slice(0, 2) })],
    ['the stream layer is hidden', river('a', 'b'), 0, river('b')],
    ['the bar has no value', bars(['a', 'b']), 1, bars(['a', 'b'], [50, NaN])],
  ])('finds nothing when %s', (_name, before, dataIndex, after) => {
    draw(before);
    const pin = pinItem({ seriesIndex: 0, dataIndex });
    draw(after);
    expect(findPin(chart, pin)).toBeUndefined();
  });

  it.each<[string, EChartsOption, EChartsOption]>([
    ['the category is hidden', bars(['a', 'b']), bars(['a'])],
    [
      'the time is before the axis',
      timeLines({ low: samples }),
      { ...timeLines({ low: samples }), xAxis: { min: 2500 } },
    ],
  ])('finds nothing for a tooltip with all the series when %s', (_name, before, after) => {
    draw(before);
    const pin = pinAxis(1, { x: 200, y: 150 });
    draw(after);
    expect(findPin(chart, pin)).toBeUndefined();
  });

  it('finds the nearest drawn point when downsampling drops the pinned one', () => {
    const data = Array.from({ length: 4000 }, (_, index) => [1000 + index, Math.sin(index / 50)]);
    const option = timeLines({});
    draw({ ...option, series: { type: 'line', data } });
    const pin = pinItem({ seriesIndex: 0, dataIndex: 1001 });
    draw({ ...option, series: { type: 'line', data, sampling: 'lttb' } });
    expect(locateMark(chart, { seriesIndex: 0, dataIndex: 1001 })?.index).toBe(-1);

    const { index, target } = findPin(chart, pin)!.mark!;
    expect(index).toBeGreaterThan(0);
    expect(Math.abs(target.dataIndex - 1001)).toBeLessThan(10);
  });

  it.each([
    ['a category', ['a', 'b', 'c'], 1, ['b', 'c'], 0],
    ['the second of two equal categories', ['a', 'b', 'a'], 2, ['a', 'a'], 1],
    ['a category that gets narrow', ['a', 'b'], 1, ['a', 'b', 'c', 'd', 'e', 'f'], 1],
    ['the only category', ['a'], 0, ['a', 'b', 'c', 'd', 'e', 'f'], 0],
  ])('follows %s of a tooltip with all the series', (_name, before, row, after, expected) => {
    draw(bars(before));
    const [x] = chart.convertToPixel({ gridIndex: 0 }, [row, 0]);
    const pin = pinAxis(row, { x: x + 40, y: 100 });
    draw(bars(after));
    const found = findPin(chart, pin)!;
    expect(chart.convertFromPixel({ gridIndex: 0 }, [found.offset.x, 100])[0]).toBe(expected);
    expect(found.offset.y).toBe(100);
  });

  it('keeps the tooltip in a plot that gets smaller', () => {
    draw(bars(['a', 'b']));
    const pin = pinAxis(1, { x: 300, y: 200 });
    draw({ ...bars(['a', 'b']), grid: { top: 60, height: 100 } });
    expect(findPin(chart, pin)?.offset).toEqual({ x: 300, y: 159 });
  });

  it('keeps the place of the tooltip while the mark still covers it', () => {
    draw(bars(['a', 'b'], [80, 80]));
    const [x, y] = chart.convertToPixel({ gridIndex: 0 }, [1, 30]);
    const pin = pinItem({ seriesIndex: 0, dataIndex: 1 }, { x, y });
    draw(bars(['a', 'b'], [80, 40]));
    expect(findPin(chart, pin)?.offset).toEqual({ x, y });
  });

  it.each<[string, EChartsOption, MarkTarget, { x: number; y: number }, EChartsOption]>([
    ['a bar', bars(['a'], [80]), { seriesIndex: 0, dataIndex: 0 }, { x: 210, y: 110 }, bars(['a'], [20])],
    ['a slice of a ring', ring('a', 'b', 'c'), { seriesIndex: 0, dataIndex: 1 }, { x: 259, y: 220 }, ring('a', 'b')],
    ['a stream layer', river('a', 'b', 'c'), { seriesIndex: 0, dataIndex: 1 }, { x: 200, y: 150 }, river('b', 'c')],
  ])('moves the tooltip onto %s when the mark no longer covers its place', (_name, before, target, place, after) => {
    draw(before);
    const pin = pinOnMark(target, place);
    draw(after);
    const { mark, offset } = findPin(chart, pin)!;
    expect(isOnMark(chart, mark!, place)).toBe(false);
    expect(isOnMark(chart, mark!, offset)).toBe(true);
  });

  it('moves the anchor with its mark', () => {
    draw(bars(['a'], [80]));
    const pin = pinItem({ seriesIndex: 0, dataIndex: 0 }, undefined, { x: 200, y: 90, width: 8, height: 8 });
    const [, before] = chart.convertToPixel({ gridIndex: 0 }, [0, 80]);
    draw(bars(['a'], [20]));
    const [, after] = chart.convertToPixel({ gridIndex: 0 }, [0, 20]);
    expect(findPin(chart, pin)?.anchor).toEqual({ x: 200, y: 90 + after - before, width: 8, height: 8 });
  });

  it('goes straight to the new place of a point while its symbol moves', () => {
    const points = (max: number): EChartsOption => ({
      animation: true,
      xAxis: { max: 2 },
      yAxis: { max },
      series: { type: 'scatter', data: [[1, 50]] },
    });
    const toPlace = () => {
      const [x, y] = chart.convertToPixel({ gridIndex: 0 }, [1, 50]);
      return { x, y };
    };
    draw(points(100));
    const pin = pinItem({ seriesIndex: 0, dataIndex: 0 }, toPlace());
    draw(points(400));
    expect(findPin(chart, pin)?.offset).toEqual(toPlace());
  });

  it('follows a line without symbols down its stack', () => {
    const stack = (...names: string[]): EChartsOption => ({
      xAxis: { type: 'time' },
      yAxis: { max: 6 },
      series: names.map((name) => ({ type: 'line', name, data: samples, stack: 'all', showSymbol: false })),
    });
    const toPlace = (value: number) => {
      const [x, y] = chart.convertToPixel({ gridIndex: 0 }, [2000, value]);
      return { x, y };
    };
    draw(stack('low', 'high'));
    const pin = pinItem({ seriesIndex: 1, dataIndex: 1 }, toPlace(4));
    draw(stack('high'));
    const { x, y } = toPlace(2);
    expect(findPin(chart, pin)?.offset).toEqual({ x: expect.closeTo(x), y: expect.closeTo(y) });
  });
});

describe('isMoving', () => {
  it.each<[string, EChartsOption]>([
    ['a bar grows', { ...bars(['a']), animation: true }],
    ['a force layout runs', { series: { type: 'graph', layout: 'force', data: [{ name: 'a' }, { name: 'b' }] } }],
  ])('is true while %s', (_name, option) => {
    draw(option);
    expect(isMoving(chart)).toBe(true);
  });

  it('is false for an endless ripple', () => {
    draw({ ...timeLines({}), series: { type: 'effectScatter', data: samples } });
    expect(chart.getZr().animation.isFinished()).toBe(false);
    expect(isMoving(chart)).toBe(false);
  });
});
