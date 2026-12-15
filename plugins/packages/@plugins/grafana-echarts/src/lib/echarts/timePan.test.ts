import path from 'node:path';
import { panTimeRange, rangeTransform } from './timePan';

// Core `calculatePanRange` is `@internal` and not in the exports of `@grafana/ui`, so the test loads its file.
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/plugins/XAxisInteractionAreaPlugin.tsx
const { calculatePanRange } = require(
  path.join(path.dirname(require.resolve('@grafana/ui')), 'components/uPlot/plugins/XAxisInteractionAreaPlugin.cjs')
);

// Viz contract 26.1: the pan gives the same range as core `calculatePanRange` of `@grafana/ui`.
describe('panTimeRange', () => {
  const range = { from: 1_000_000, to: 1_600_000 };
  const plotWidth = 600;
  const perPixel = (range.to - range.from) / plotWidth;

  it.each([100, -100, 3, -250])('gives the range of core for a drag of %d px', (dragPixels) => {
    expect(panTimeRange(range, dragPixels, perPixel)).toEqual(
      calculatePanRange(range.from, range.to, dragPixels, plotWidth)
    );
  });

  it('keeps the width, and a drag to the right shows earlier time', () => {
    const next = panTimeRange(range, 100, perPixel);
    expect(next.to - next.from).toBe(range.to - range.from);
    expect(next.from).toBeLessThan(range.from);
  });

  it.each([
    [100, { from: 950_000, to: 1_550_000 }],
    [-100, { from: 1_050_000, to: 1_650_000 }],
    [20, { from: 980_000, to: 1_580_000 }],
  ])('stops a drag of %d px at the ends of the bounds, with the same width', (dragPixels, expected) => {
    expect(panTimeRange(range, dragPixels, perPixel, { from: 950_000, to: 1_650_000 })).toEqual(expected);
  });
});

describe('rangeTransform', () => {
  const start = { from: 1_000_000, to: 1_600_000 };

  it('shifts the picture by the px of a pan, with no scale', () => {
    expect(rangeTransform(start, { from: 900_000, to: 1_500_000 }, 600)).toEqual({ scale: 1, shift: 100 });
  });

  it('puts each time of a pinch on its pixel of the shown range', () => {
    const shown = { from: 1_150_000, to: 1_450_000 };
    const { scale, shift } = rangeTransform(start, shown, 600);
    // 1_300_000 is at 300 px of both ranges, and the start of the shown range goes to 0 px.
    expect(scale * 300 + shift).toBe(300);
    expect(scale * 150 + shift).toBe(0);
  });
});
