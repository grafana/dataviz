import { getGutterPadding, type GutterReport, plotFits } from './gutterSync';

const report = (id: string, x: number, width: number, left: number, right: number): GutterReport => ({
  id,
  x,
  width,
  left,
  right,
});

describe('getGutterPadding', () => {
  const own = report('a', 100, 400, 40, 8);

  it('gives no padding to a panel with no peers', () => {
    expect(getGutterPadding(own, own, [])).toEqual({ left: 0, right: 0 });
  });

  it('pads the plot to the widest gutter of the panels of its column', () => {
    const peers = [report('b', 100, 400, 90, 20), report('c', 100, 400, 60, 30)];
    expect(getGutterPadding(own, own, peers)).toEqual({ left: 50, right: 22 });
  });

  it('gives no padding to the panel with the widest gutter', () => {
    expect(getGutterPadding(own, own, [report('b', 100, 400, 30, 4)])).toEqual({ left: 0, right: 0 });
  });

  it('does not align with a panel of an other width or an other left edge', () => {
    // The left half of the column: the same left edge, an other width.
    expect(getGutterPadding(own, own, [report('b', 100, 200, 90, 60)])).toEqual({ left: 0, right: 0 });
    // The next column: the same width, an other left edge.
    expect(getGutterPadding(own, own, [report('c', 500, 400, 90, 60)])).toEqual({ left: 0, right: 0 });
  });

  // The left edges of two panels of a column can be 100.49 and 100.51, which round to 100 and 101.
  it('aligns with a panel whose left edge or width differs by 1 px, and not by 2 px', () => {
    const aligned = { left: 50, right: 52 };
    expect(getGutterPadding(own, own, [report('b', 101, 400, 90, 60)])).toEqual(aligned);
    expect(getGutterPadding(own, own, [report('b', 99, 400, 90, 60)])).toEqual(aligned);
    expect(getGutterPadding(own, own, [report('b', 100, 401, 90, 60)])).toEqual(aligned);
    expect(getGutterPadding(own, own, [report('b', 100, 399, 90, 60)])).toEqual(aligned);
    expect(getGutterPadding(own, own, [report('b', 102, 400, 90, 60)])).toEqual({ left: 0, right: 0 });
    expect(getGutterPadding(own, own, [report('b', 100, 398, 90, 60)])).toEqual({ left: 0, right: 0 });
  });

  it('pads from the gutter of the plot, also when the report of the panel is wider', () => {
    expect(getGutterPadding({ left: 30, right: 8 }, own, [])).toEqual({ left: 10, right: 0 });
  });

  it('gives no padding when the aligned plot would be smaller than half of the panel', () => {
    // Left 150 and right 50 keep one half of the 400 px.
    expect(getGutterPadding(own, own, [report('b', 100, 400, 150, 50)])).toEqual({ left: 110, right: 42 });
    // One more pixel does not, on the left or on the right.
    expect(getGutterPadding(own, own, [report('b', 100, 400, 151, 50)])).toEqual({ left: 0, right: 0 });
    expect(getGutterPadding(own, own, [report('b', 100, 400, 150, 51)])).toEqual({ left: 0, right: 0 });
    // The two gutters can come from two panels.
    const peers = [report('b', 100, 400, 151, 8), report('c', 100, 400, 40, 50)];
    expect(getGutterPadding(own, own, peers)).toEqual({ left: 0, right: 0 });
  });
});

describe('plotFits', () => {
  it('is true while the plot keeps half of the panel width', () => {
    expect(plotFits(400, { left: 150, right: 50 })).toBe(true);
    expect(plotFits(400, { left: 150, right: 51 })).toBe(false);
  });
});
