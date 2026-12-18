import { fromSymlog, getSymlogRange, getSymlogTicks, toSymlog } from 'lib/echarts/axes/symlog';

describe('toSymlog', () => {
  it('keeps zero and the sign, and gives the value back', () => {
    expect(toSymlog(0, 1)).toBe(0);
    expect(toSymlog(-100, 1)).toBe(-toSymlog(100, 1));
    expect([1000, -8, 0.3, 0].map((value) => fromSymlog(toSymlog(value, 5), 5))).toEqual([1000, -8, 0.3, 0]);
  });

  it('is logarithmic above the threshold: each power of the base is the same distance', () => {
    const step = (from: number) => toSymlog(from * 10, 1) - toSymlog(from, 1);
    expect(step(1e4)).toBeCloseTo(step(1e6), 6);
    expect(step(1e4)).toBeCloseTo(Math.log(10), 6);
  });
});

describe('getSymlogRange', () => {
  it('moves each end to a power of the base, away from the data', () => {
    expect(getSymlogRange(3, 900, 10)).toEqual([1, 1000]);
    expect(getSymlogRange(-3, 900, 10)).toEqual([-10, 1000]);
    expect(getSymlogRange(-900, -3, 2)).toEqual([-1024, -2]);
    expect(getSymlogRange(8, 1000, 10)).toEqual([1, 1000]);
  });

  it('keeps an end at zero, and opens the range of one value', () => {
    expect(getSymlogRange(0, 5, 2)).toEqual([0, 8]);
    expect(getSymlogRange(4, 4, 2)).toEqual([2, 8]);
  });
});

describe('getSymlogTicks', () => {
  it('has zero and each power of the base from the threshold, on the two sides', () => {
    const ticks = getSymlogTicks(1, 10);
    expect(ticks.slice(0, 5)).toEqual([0, 1, -1, 10, -10]);
    expect(ticks.every(Number.isFinite)).toBe(true);
    expect(getSymlogTicks(5, 2).slice(0, 3)).toEqual([0, 8, -8]);
  });

  it('uses base 2 for a base that is not above 1, so the tick list ends', () => {
    expect(getSymlogTicks(1, 0.5)).toEqual(getSymlogTicks(1, 2));
    expect(getSymlogTicks(1, 0)).toEqual(getSymlogTicks(1, 2));
    expect(getSymlogRange(3, 5, 1)).toEqual([2, 8]);
  });
});
