import { getGutterPadding, type GutterReport } from './gutterSync';

const report = (id: string, x0: number, x1: number, left: number, right: number): GutterReport => ({
  id,
  x0,
  x1,
  left,
  right,
});

describe('getGutterPadding', () => {
  const own = report('a', 100, 500, 40, 8);

  it('gives no padding to a panel with no peers', () => {
    expect(getGutterPadding(own, own, [])).toEqual({ left: 0, right: 0 });
  });

  it('pads the plot to the widest gutter of the chart areas with the same edges', () => {
    const peers = [report('b', 100, 500, 90, 20), report('c', 100, 500, 60, 30)];
    expect(getGutterPadding(own, own, peers)).toEqual({ left: 50, right: 22 });
  });

  it('gives no padding to the panel with the widest gutter', () => {
    expect(getGutterPadding(own, own, [report('b', 100, 500, 30, 4)])).toEqual({ left: 0, right: 0 });
  });

  it('aligns each side only with the chart areas that share that edge', () => {
    // The left half of the column: the same left edge, an other right edge.
    expect(getGutterPadding(own, own, [report('b', 100, 300, 90, 60)])).toEqual({ left: 50, right: 0 });
    // A chart area with a legend on its left: the same right edge only.
    expect(getGutterPadding(own, own, [report('c', 220, 500, 90, 60)])).toEqual({ left: 0, right: 52 });
  });

  it('pads from the gutter of the plot, also when the report of the panel is wider', () => {
    expect(getGutterPadding({ left: 30, right: 8 }, own, [])).toEqual({ left: 10, right: 0 });
  });
});
