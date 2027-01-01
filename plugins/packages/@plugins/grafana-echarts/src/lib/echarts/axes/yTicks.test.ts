import {
  getCoreYAxisTicks,
  getCoreYRange,
  getCoreYTickIncrement,
  getNextTickIncrement,
  getSeriesExtents,
  getTicksInRange,
  getYTickDecimals,
  getYTickSpace,
} from 'lib/echarts/axes/yTicks';

// The expected values follow `uPlot.rangeNum` and `findIncr` (uPlot 1.6) with the core config.
describe('getCoreYRange', () => {
  it('pads the data by 10% and rounds to a tenth of the magnitude', () => {
    expect(getCoreYRange({ dataMin: 1, dataMax: 4 })).toEqual([0.7, 4.3]);
    expect(getCoreYRange({ dataMin: 5, dataMax: 25 })).toEqual([3, 27]);
  });

  it('stops the pad at 0 for positive data', () => {
    expect(getCoreYRange({ dataMin: 0.2, dataMax: 10 })).toEqual([0, 11]);
  });

  it('extends the range to a soft limit', () => {
    expect(getCoreYRange({ dataMin: 1, dataMax: 4, softMax: 10 })).toEqual([0.7, 10]);
    expect(getCoreYRange({ dataMin: 5, dataMax: 25, softMin: 0 })).toEqual([0, 27]);
  });

  it('pins the hard limits', () => {
    expect(getCoreYRange({ dataMin: 1, dataMax: 4, hardMin: 0, hardMax: 5 })).toEqual([0, 5]);
  });

  it('opens a flat line from 0', () => {
    expect(getCoreYRange({ dataMin: 5, dataMax: 5 })).toEqual([0, 10]);
  });

  it('rounds the range to integers with 0 decimals', () => {
    expect(getCoreYRange({ dataMin: 1, dataMax: 4, decimals: 0 })).toEqual([0, 5]);
  });
});

describe('getCoreYTickIncrement', () => {
  it('uses the tick space of the axis length', () => {
    expect(getYTickSpace(300)).toBe(30);
    expect(getYTickSpace(150)).toBe(15);
  });

  it('selects the smallest step of 1, 2, 2.5 or 5 that keeps the tick space', () => {
    expect(getCoreYTickIncrement(0.7, 4.3, 300)).toBe(0.5);
    expect(getCoreYTickIncrement(0.7, 4.3, 120)).toBe(0.5);
    expect(getCoreYTickIncrement(0.7, 4.3, 600)).toBe(0.2);
    expect(getCoreYTickIncrement(3, 27, 300)).toBe(2.5);
  });

  it('has no step for an empty range or axis', () => {
    expect(getCoreYTickIncrement(1, 1, 300)).toBeUndefined();
    expect(getCoreYTickIncrement(0, 1, 0)).toBeUndefined();
  });

  it('has no step for a range so small that the tick space of it is 0', () => {
    expect(getCoreYTickIncrement(0, Number.MIN_VALUE, 400)).toBeUndefined();
  });

  it('gives the decimals of the step', () => {
    expect(getYTickDecimals(0.5)).toBe(1);
    expect(getYTickDecimals(0.25)).toBe(2);
    expect(getYTickDecimals(5)).toBeUndefined();
  });
});

describe('getCoreYAxisTicks', () => {
  it('gives the range and the multiples of the step in it', () => {
    expect(getCoreYAxisTicks({ dataMin: 1, dataMax: 4 }, 300)).toEqual({
      min: 0.7,
      max: 4.3,
      ticks: [1, 1.5, 2, 2.5, 3, 3.5, 4],
      decimals: 1,
    });
    expect(getCoreYAxisTicks({ dataMin: 100, dataMax: 120 }, 120).ticks).toEqual([100, 105, 110, 115, 120]);
  });

  it('has no ticks without a step', () => {
    expect(getCoreYAxisTicks({ dataMin: 1, dataMax: 4 }, 0)).toEqual({ min: 0.7, max: 4.3 });
  });

  // Regression: a step below 1e-12 rounded to 0 at 12 decimals, and the loop of the ticks did not end.
  it('gives the ticks of a range below 1e-12, at the decimals of the step', () => {
    expect(getCoreYAxisTicks({ dataMin: 0, dataMax: 1e-12, softMin: 0 }, 300)).toEqual({
      min: 0,
      max: 1.1e-12,
      ticks: [0, 2e-13, 4e-13, 6e-13, 8e-13, 1e-12],
      decimals: 13,
    });
  });
});

describe('getTicksInRange', () => {
  it('gives the multiples of a step below 1e-12', () => {
    expect(getTicksInRange(0, 3e-13, 1e-13)).toEqual([0, 1e-13, 2e-13, 3e-13]);
  });

  it('removes the float error of a multiple', () => {
    expect(getTicksInRange(0, 0.5, 0.1)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
    expect(getTicksInRange(-0.2, 0.2, 0.1)).toEqual([-0.2, -0.1, 0, 0.1, 0.2]);
  });

  it('gives no ticks for a step that does not advance, and for more ticks than an axis can draw', () => {
    expect(getTicksInRange(0, 1, 0)).toEqual([]);
    expect(getTicksInRange(0, 1, -1)).toEqual([]);
    expect(getTicksInRange(0, 1, NaN)).toEqual([]);
    expect(getTicksInRange(0, 1, 1e-9)).toEqual([]);
    expect(getTicksInRange(2, 1, 1)).toEqual([]);
  });
});

describe('getNextTickIncrement', () => {
  it('gives the next step of uPlot', () => {
    expect([1, 2, 2.5, 5, 10].map((step) => getNextTickIncrement(step))).toEqual([2, 2.5, 5, 10, 20]);
    // ECharts also has steps of 3.
    expect(getNextTickIncrement(300)).toBe(500);
    expect(getNextTickIncrement(0.25)).toBe(0.5);
  });

  it('gives the step itself only when it is a step of uPlot', () => {
    expect(getNextTickIncrement(200, true)).toBe(200);
    expect(getNextTickIncrement(300, true)).toBe(500);
  });

  it('ignores the float error of a step', () => {
    // 0.20000000000000007 and 0.19999999999999996
    expect(getNextTickIncrement(0.6000000000000001 - 0.4, true)).toBe(0.2);
    expect(getNextTickIncrement(1 - 0.8)).toBe(0.25);
  });

  it('ends for a step near the smallest and the largest number', () => {
    expect(getNextTickIncrement(Number.MIN_VALUE)).toBeGreaterThan(Number.MIN_VALUE);
    expect(getNextTickIncrement(1e308)).toBeUndefined();
    expect(getNextTickIncrement(Infinity)).toBeUndefined();
    expect(getNextTickIncrement(0)).toBeUndefined();
    expect(getNextTickIncrement(NaN)).toBeUndefined();
  });
});

describe('getSeriesExtents', () => {
  it('reads the values of the data items', () => {
    expect(getSeriesExtents([{ data: [[0, 2], { value: [1, -1] }, [2, null]] }, { data: [] }])).toEqual([
      [-1, 2],
      undefined,
    ]);
  });

  it('adds the values of a stack at each x, positive and negative apart', () => {
    const extents = getSeriesExtents([
      {
        stack: 'a',
        data: [
          [0, 2],
          [1, -1],
        ],
      },
      {
        stack: 'a',
        data: [
          [0, 3],
          [1, -4],
        ],
      },
      { data: [[0, 1]] },
    ]);
    expect(extents).toEqual([
      [-1, 2],
      [-5, 5],
      [1, 1],
    ]);
  });
});
