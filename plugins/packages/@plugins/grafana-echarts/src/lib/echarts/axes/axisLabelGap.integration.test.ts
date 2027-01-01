import { type EChartsOption } from 'echarts';
import { type EChartsType, init } from 'lib/echarts/echarts';
import { registerTestFamily } from 'test/registerTestFamily';

registerTestFamily('cartesian');

// ECharts picks the tick step from the range only, so the labels of a short axis touch.
// `registerAxisLabelGap` reads the labels after the layout of the grid, and gives the axis a larger step.

const GAP = 18;
const WIDTH = 500;

interface AxisInput {
  unit?: string;
  [key: string]: unknown;
}

/** One category, and one bar and one value axis for each input. The chart has no padding. */
const getOption = (axes: AxisInput[], value = 950): EChartsOption => ({
  animation: false,
  grid: {
    ...{ left: 0, right: 0, top: 0, bottom: 0 },
    outerBounds: { left: 0, right: 0, top: 0, bottom: 0 },
    outerBoundsClampWidth: 0,
    outerBoundsMode: 'none',
  },
  yAxis: { type: 'category', data: ['a'] },
  xAxis: axes.map(({ unit = '', ...axis }) => ({
    type: 'value',
    labelGap: GAP,
    axisLabel: { formatter: (tick: number) => `${tick}${unit}`, hideOverlap: true },
    ...axis,
  })) as EChartsOption['xAxis'],
  series: axes.map((_, xAxisIndex) => ({ type: 'bar', xAxisIndex, data: [value] })),
});

describe('registerAxisLabelGap', () => {
  let dom: HTMLDivElement;
  let chart: EChartsType;

  beforeEach(() => {
    dom = document.createElement('div');
    document.body.appendChild(dom);
    chart = init(dom, undefined, { renderer: 'canvas', width: WIDTH, height: 300 });
  });

  afterEach(() => {
    chart.dispose();
    dom.remove();
  });

  const setOption = (option: EChartsOption) => chart.setOption(option, { notMerge: true });

  /** The drawn labels that end with `unit`, from left to right. */
  const labels = (unit: string) =>
    chart
      .getZr()
      .storage.getDisplayList(true)
      .flatMap((el) => {
        const text: unknown = 'style' in el ? (el.style as { text?: unknown }).text : undefined;
        if (typeof text !== 'string' || !/^-?[\d.]/.test(text) || !text.endsWith(unit)) {
          return [];
        }
        const box = el.getBoundingRect().clone();
        box.applyTransform(el.getComputedTransform());
        return [{ text, start: box.x, end: box.x + box.width, top: box.y, bottom: box.y + box.height }];
      })
      .sort((a, b) => a.start - b.start);

  const gaps = (unit: string) => {
    const drawn = labels(unit);
    return drawn.slice(1).map(({ start }, i) => start - drawn[i].end);
  };

  const texts = (unit: string) => labels(unit).map(({ text }) => text);

  it('keeps the ticks of ECharts when the labels have space', () => {
    setOption(getOption([{ unit: ' B' }]));
    expect(texts(' B')).toEqual(['0 B', '200 B', '400 B', '600 B', '800 B', '1000 B']);
  });

  it('takes the next step of core for a crowded axis, from the first label', () => {
    setOption(getOption([{ unit: ' requests each second' }]));
    expect(texts(' requests each second')).toEqual([
      '0 requests each second',
      '500 requests each second',
      '1000 requests each second',
    ]);
    expect(Math.min(...gaps(' requests each second'))).toBeGreaterThanOrEqual(GAP);
  });

  it('reads the length that the labels of each axis leave', () => {
    // The wide label at the end of one axis makes both axes shorter.
    const wide = ' requests each second and more';
    for (let width = 300; width <= 700; width += 50) {
      chart.resize({ width });
      setOption(getOption([{ unit: ' B' }, { unit: wide }]));
      const drawn = [...labels(' B'), ...labels(wide)];
      expect({ width, gap: Math.min(GAP, ...gaps(' B')) }).toEqual({ width, gap: GAP });
      expect(Math.min(...drawn.map(({ start }) => start))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...drawn.map(({ end }) => end))).toBeLessThanOrEqual(width);
    }
  });

  it('keeps a wide label in the chart when it is not at the end of its axis', () => {
    // The axis goes from -1000 to 1200, and the last label is at 1000. The space for the first label moves it.
    for (let width = 260; width <= 620; width += 40) {
      chart.resize({ width });
      setOption(getOption([{ unit: ' requests each second', min: -1000 }]));
      const drawn = labels(' requests each second');
      expect(drawn[0].start).toBeGreaterThanOrEqual(0);
      expect(drawn[drawn.length - 1].end).toBeLessThanOrEqual(width);
    }
  });

  it('draws the grid lines at the labels', () => {
    setOption(getOption([{ unit: ' requests each second' }]));
    const lines = chart
      .getZr()
      .storage.getDisplayList(true)
      .filter(({ anid }) => anid?.startsWith('line_'));
    expect(lines).toHaveLength(labels(' requests each second').length);
  });

  it('drops the label of a fixed end that is near a tick', () => {
    setOption(getOption([{ unit: ' B', min: 0, max: 810 }]));
    expect(texts(' B')).toEqual(['0 B', '200 B', '400 B', '600 B', '800 B']);
  });

  it('keeps the ticks of ECharts on an axis from right to left', () => {
    // ECharts turns the axis when `min` is above the data.
    chart.resize({ width: 800 });
    setOption(getOption([{ min: 2000 }]));
    expect(texts('')).toEqual(['2000', '1800', '1600', '1400', '1200', '1000']);
  });

  it.each([
    { name: 'a wide unit', min: 0, ends: [0, 1000] },
    // ECharts reads the space of the labels at the wrong end of an axis from right to left.
    { name: 'a min above the data', min: 2000, ends: [950, 2000] },
  ])('keeps space for the bars, in the box of the option, when the labels do not fit: $name', ({ min, ends }) => {
    for (const width of [120, 160, 200, 340]) {
      chart.resize({ width });
      const option = getOption([{ unit: ' requests each second', min }]);
      setOption({ ...option, grid: { ...option.grid, left: 5, right: 50 } });
      const [start, end] = ends
        .map((value) => Number(chart.convertToPixel({ xAxisIndex: 0 }, value)))
        .sort((a, b) => a - b);
      expect(end - start).toBeGreaterThanOrEqual(39.9);
      expect(start).toBeGreaterThanOrEqual(5);
      expect(end).toBeLessThanOrEqual(width - 50);
      const bottoms = labels(' requests each second').map(({ bottom }) => bottom);
      expect(Math.max(...bottoms)).toBeGreaterThan(0);
      expect(Math.max(...bottoms)).toBeLessThanOrEqual(300);
    }
  });

  it.each(['', ' requests each second'])(
    'keeps the grid in a box that is narrower than the bars need: "%s"',
    (unit) => {
      chart.resize({ width: 80 });
      const option = getOption([{ unit }]);
      setOption({ ...option, grid: { ...option.grid, left: 5, right: 50 } });
      const [start, end] = [0, 1000].map((value) => Number(chart.convertToPixel({ xAxisIndex: 0 }, value)));
      expect(start).toBeGreaterThanOrEqual(5);
      expect(end).toBeGreaterThan(start);
      expect(end).toBeLessThanOrEqual(30);
    }
  );

  describe('value labels', () => {
    const UNIT = ' units of the value';

    /** One horizontal bar for each value, with its value label. Each list of values is one series. */
    const getBars = (lists: number[][], series: object = {}, axis: AxisInput = {}): EChartsOption => ({
      ...getOption([axis]),
      yAxis: { type: 'category', data: lists[0].map((_, i) => `c${i}`) },
      series: lists.map((data) => ({
        type: 'bar',
        data,
        label: { show: true, position: 'outside', fontSize: 12, fontFamily: 'sans-serif', formatter: `{c}${UNIT}` },
        ...series,
      })),
    });

    const longLabel = {
      label: { show: true, position: 'outside', formatter: `{c} and some more words to make it longer${UNIT}` },
    };

    const gridEnds = (from: number, to: number) =>
      [from, to].map((value) => Number(chart.convertToPixel({ xAxisIndex: 0 }, value)));

    it.each([
      { name: 'bars to the right', lists: [[1000, 300]] },
      { name: 'bars to the left', lists: [[-1000, -300]] },
      { name: 'bars to the two sides', lists: [[100, -1000, 20]] },
      { name: 'a bar that ends in the middle', lists: [[500]], series: longLabel, axis: { max: 1000 } },
      { name: 'a stack', lists: [[500], [500]], series: { stack: 'a' } },
      { name: 'an axis from right to left', lists: [[1000]], axis: { min: 2000 } },
      { name: 'a log axis', lists: [[1000, 100]], axis: { type: 'log', labelGap: undefined } },
    ])('keeps each value label in the chart: $name', ({ lists, series, axis }) => {
      for (const width of [400, 500, 800]) {
        chart.resize({ width });
        setOption(getBars(lists, series, axis));
        const drawn = labels(UNIT);
        expect(drawn).toHaveLength(lists.flat().length);
        expect(Math.min(...drawn.map(({ start }) => start))).toBeGreaterThanOrEqual(3.5);
        expect(Math.max(...drawn.map(({ end }) => end))).toBeLessThanOrEqual(width - 3.5);
      }
    });

    it('keeps no space when there are too many bars for ECharts to draw the labels', () => {
      const width = (series: object) => {
        setOption(getBars([[1000, 300]], series));
        const [start, end] = gridEnds(0, 1000);
        return { grid: end - start, labels: labels(UNIT).length };
      };
      const large = { large: true, largeThreshold: 2 };
      expect(width(large)).toEqual({ grid: width({ label: { show: false } }).grid, labels: 0 });
      expect(width({ ...large, largeThreshold: 3 })).toEqual(width({}));
    });

    it('keeps space for the widest line of a label', () => {
      const width = (formatter: string) => {
        setOption(getBars([[1000]], { label: { show: true, position: 'outside', formatter } }));
        const [start, end] = gridEnds(0, 1000);
        return end - start;
      };
      expect(width('a wide first line\nshort\nshort')).toBeCloseTo(width('a wide first line'));
      expect(width('short\na wide first line')).toBeCloseTo(width('a wide first line'));
    });

    it('keeps space only for a label that can go past the edge', () => {
      const width = (label: object, lists: number[][], axis?: AxisInput, [from, to] = [0, 1000]) => {
        setOption(
          getBars(lists, { label: { show: true, position: 'outside', formatter: `{c}${UNIT}`, ...label } }, axis)
        );
        const [start, end] = gridEnds(from, to);
        return end - start;
      };
      const free = width({ show: false }, [[1000, 100]]);
      const used = width({}, [[1000, 100]]);
      expect(used).toBeLessThan(free - 50);
      expect(width({ position: 'inside' }, [[1000, 100]])).toBeCloseTo(free);
      expect(width({}, [[100, 50]], { max: 1000 })).toBeCloseTo(free);
      // ECharts draws a bar past a fixed end only to that end.
      expect(width({}, [[1000, 100]], { max: 500 }, [0, 500])).toBeCloseTo(used, -1);
      // The axis goes from right to left, so the label is at the left of the end of the bar.
      const reversed = (show: boolean) => width({ show }, [[1000]], { min: 2000 }, [2000, 1000]);
      expect(reversed(true)).toBeCloseTo(reversed(false));
    });

    it.each([
      { side: 'right', values: [1000, 300], range: [0, 1000] },
      { side: 'left', values: [-1000, -300], range: [-1000, 0] },
    ])(
      'keeps the minimum width of the bars when a label at the $side does not fit',
      ({ side, values, range: [from, to] }) => {
        chart.resize({ width: 120 });
        setOption(getBars([values], { label: { show: false } }));
        const free = gridEnds(from, to);
        setOption(getBars([values]));
        const [start, end] = gridEnds(from, to);
        // Only the side of the label moves, so the category names keep their space.
        expect(side === 'right' ? start - free[0] : end - free[1]).toBeCloseTo(0, 0);
        expect(end - start).toBeCloseTo(40, 0);
        expect(start).toBeGreaterThanOrEqual(0);
        expect(end).toBeLessThanOrEqual(120);
      }
    );

    it('does not change the grid of vertical bars', () => {
      chart.resize({ width: 200 });
      const width = (show: boolean) => {
        const label = { ...longLabel.label, show };
        const { xAxis, yAxis, ...option } = getBars([[1000, 300]], { label });
        setOption({ ...option, xAxis: yAxis as EChartsOption['xAxis'], yAxis: { type: 'value' } });
        return Number(chart.convertToPixel({ xAxisIndex: 0 }, 1)) - Number(chart.convertToPixel({ xAxisIndex: 0 }, 0));
      };
      expect(width(true)).toBe(width(false));
    });
  });

  describe('category names', () => {
    const NAME = ' is a long category name';

    /** One bar for each name, with the first name at the top, and one value axis at the top. */
    const getNamed = (count: number, rotate?: number): EChartsOption => ({
      ...getOption([{ unit: ' B', position: 'top' }]),
      yAxis: {
        type: 'category',
        inverse: true,
        data: Array.from({ length: count }, (_, i) => `${i}${NAME}`),
        axisLabel: { rotate, textMargin: 0 },
      },
      series: [{ type: 'bar', data: Array.from({ length: count }, (_, i) => i + 1) }],
    });

    const gridHeight = (count: number) => {
      const [first, second] = [0, 1].map((i) => Number(chart.convertToPixel({ yAxisIndex: 0 }, i)));
      return (second - first) * count;
    };

    it('gives the same height to the grid for each number of names', () => {
      // The position of the last name that ECharts draws is different for each number.
      const heights = Array.from({ length: 59 }, (_, i) => {
        const count = 2 + i * 4;
        setOption(getNamed(count));
        return Math.round(gridHeight(count));
      });
      expect(new Set(heights)).toEqual(new Set([heights[0]]));
      expect(labels(NAME).length).toBeGreaterThan(10);
    });

    it('does not change a grid that ECharts lays out', () => {
      const padding = { left: 30, right: 20, top: 90, bottom: 60 };
      setOption({ ...getNamed(4), grid: { ...padding, outerBoundsMode: 'auto' } });
      expect(gridHeight(4)).toBeCloseTo(300 - 90 - 60);
    });

    it('sets the height from the bounds, not from the padding of the option', () => {
      const option = getNamed(4);
      setOption(option);
      const height = gridHeight(4);
      setOption({ ...option, grid: { ...option.grid, top: 90, bottom: 60 } });
      expect(gridHeight(4)).toBeCloseTo(height);
    });

    it('keeps the labels of a value axis above the grid in the chart', () => {
      setOption(getNamed(100));
      const drawn = labels(' B');
      const top = Number(chart.convertToPixel({ yAxisIndex: 0 }, 0));
      expect(drawn.length).toBeGreaterThan(1);
      expect(Math.min(...drawn.map((label) => label.top))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...drawn.map((label) => label.bottom))).toBeLessThan(top);
    });

    it.each([90, -90, 45])('gives the same height to the grid with names at %i degrees', (rotate) => {
      for (const count of [4, 20, 50]) {
        setOption(getNamed(count));
        const height = gridHeight(count);
        setOption(getNamed(count, rotate));
        expect(gridHeight(count)).toBeCloseTo(height);
        expect(labels(NAME).length).toBeGreaterThan(0);
      }
    });
  });

  it('picks the step again after a resize, also for a wider chart', () => {
    setOption(getOption([{ unit: ' requests' }]));
    const before = texts(' requests');
    chart.resize({ width: 200 });
    expect(texts(' requests').length).toBeLessThan(before.length);
    chart.resize({ width: WIDTH });
    expect(texts(' requests')).toEqual(before);
  });

  it('ends for a small range of large numbers', () => {
    // The float error of a tick is near 1e-10 here, and the step is 0.2.
    chart.resize({ width: 260 });
    setOption(getOption([{ unit: ' B', min: 1e6, max: 1e6 + 1 }], 1e6 + 0.95));
    const drawn = texts(' B');
    expect(drawn.length).toBeGreaterThan(1);
    expect(Math.min(...gaps(' B'))).toBeGreaterThanOrEqual(GAP);
  });

  it('keeps the padding and the bounds of the option', () => {
    const padding = { left: 10, right: 30, top: 5, bottom: 15 };
    const option = getOption([{ unit: ' requests each second' }]);
    const grid = { ...option.grid, ...padding };
    setOption({ ...option, grid });
    expect(chart.getOption().grid).toMatchObject([grid]);
  });

  it('keeps two ticks when no two labels have the space', () => {
    chart.resize({ width: 120 });
    setOption(getOption([{ unit: ' requests each second' }]));
    expect(labels(' requests each second').length).toBeGreaterThan(0);
  });

  it.each([Number.MIN_VALUE, 1e-9, 1e300, 1.7e308])('ends for a value of %s', (value) => {
    chart.resize({ width: 120 });
    setOption(getOption([{ unit: ' requests' }], value));
    expect(labels(' requests').length).toBeGreaterThan(0);
  });

  it('does not change an axis without a gap', () => {
    chart.resize({ width: 200 });
    setOption(getOption([{ unit: ' requests', labelGap: undefined, axisLabel: { formatter: '{value} requests' } }]));
    expect(Math.min(...gaps(' requests'))).toBeLessThan(GAP);
  });
});
