import { type NavGrid, type Px, nearestAlong, pinchTimeRange, stepAcross } from './touchNav';

// Three series of four points, 100 px apart on x. Series 1 is drawn above series 0, series 2 equals series 0.
const ys = [
  [200, 200, 200, 200],
  [100, 100, 100, 100],
  [200, 200, 200, 200],
];
const grid = (along: 0 | 1 = 0): NavGrid => ({
  seriesCount: ys.length,
  count: () => 4,
  pixel: ({ seriesIndex, dataIndex }): Px => {
    const p: Px = [dataIndex * 100, ys[seriesIndex][dataIndex]];
    return along === 0 ? p : [p[1], p[0]];
  },
  along,
});

describe('nearestAlong', () => {
  it('gives the item of the series nearest to the finger on the data axis', () => {
    expect(nearestAlong(grid(), 1, 160)).toEqual({ seriesIndex: 1, dataIndex: 2 });
    expect(nearestAlong(grid(), 1, -50)).toEqual({ seriesIndex: 1, dataIndex: 0 });
  });
});

describe('stepAcross', () => {
  it('steps to the series drawn next in the drag direction, at the same point', () => {
    // Up (dir -1) from series 0 at y=200 is series 1 at y=100.
    expect(stepAcross(grid(), { seriesIndex: 0, dataIndex: 2 }, -1)).toEqual({ seriesIndex: 1, dataIndex: 2 });
    expect(stepAcross(grid(), { seriesIndex: 1, dataIndex: 2 }, -1)).toBeNull();
  });

  it('reaches series with equal pixels in series order', () => {
    expect(stepAcross(grid(), { seriesIndex: 0, dataIndex: 1 }, 1)).toEqual({ seriesIndex: 2, dataIndex: 1 });
    expect(stepAcross(grid(), { seriesIndex: 2, dataIndex: 1 }, -1)).toEqual({ seriesIndex: 0, dataIndex: 1 });
  });

  it('steps on the x axis when the data index follows y (horizontal bars)', () => {
    expect(stepAcross(grid(1), { seriesIndex: 0, dataIndex: 0 }, -1)).toEqual({ seriesIndex: 1, dataIndex: 0 });
  });
});

describe('pinchTimeRange', () => {
  const range = { from: 0, to: 1000 };
  // 1 ms per px, so the x axis is 1000 px; the fingers are at the middle.
  it('zooms in around the midpoint when the fingers move apart', () => {
    expect(pinchTimeRange(range, 500, 1, 2, 0)).toEqual({ from: 250, to: 750 });
  });

  it('zooms out when the fingers move together', () => {
    expect(pinchTimeRange(range, 500, 1, 0.5, 0)).toEqual({ from: -500, to: 1500 });
  });

  it('pans with the midpoint: a move right shows earlier time', () => {
    expect(pinchTimeRange(range, 500, 1, 1, 100)).toEqual({ from: -100, to: 900 });
  });
});
