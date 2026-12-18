import {
  dragAxis,
  type Gesture,
  isDoubleTap,
  isRangeChange,
  type LockFacts,
  lockGesture,
  sameLimits,
  selectionRect,
} from './touchGesture';

const grid = { x: 40, y: 10, width: 350, height: 260 };
const facts = (over: Partial<LockFacts> = {}): LockFacts => ({
  msPerPx: 1000,
  horizontalBars: false,
  ySelect: true,
  pinnedPx: [120, 80],
  ...over,
});
const pinned = { seriesIndex: 1, dataIndex: 4 };
const pending = (target: typeof pinned | null): Extract<Gesture, { kind: 'pending' }> => ({
  kind: 'pending',
  start: [100, 50],
  pinned: target,
});
const armed = (region: 'xband' | 'plot'): Extract<Gesture, { kind: 'armed' }> => ({
  kind: 'armed',
  start: [100, 50],
  region,
  clear: () => {},
  grid,
});

describe('dragAxis', () => {
  it('gives no axis for a move shorter than the lock distance', () => {
    expect(dragAxis([100, 50], [107, 45])).toBeNull();
  });

  it('gives the axis of the longer move, and x for an equal move', () => {
    expect(dragAxis([100, 50], [110, 53])).toBe('x');
    expect(dragAxis([100, 50], [103, 40])).toBe('y');
    expect(dragAxis([100, 50], [110, 60])).toBe('x');
  });
});

describe('lockGesture', () => {
  it('scrubs on a horizontal drag with no pin, and leaves a vertical drag to the page', () => {
    expect(lockGesture(pending(null), 'x', facts())).toEqual({ kind: 'scrub', last: [100, 50] });
    expect(lockGesture(pending(null), 'y', facts())).toEqual({ kind: 'ignore' });
  });

  it('moves a pin along the series on x, and across the series on y', () => {
    expect(lockGesture(pending(pinned), 'x', facts())).toEqual({
      kind: 'along',
      start: [100, 50],
      pinned,
      startPx: [120, 80],
    });
    expect(lockGesture(pending(pinned), 'y', facts())).toEqual({ kind: 'across', start: [100, 50], pinned, steps: 0 });
  });

  it('swaps the two axes for horizontal bars', () => {
    const bars = facts({ horizontalBars: true });
    expect(lockGesture(pending(pinned), 'y', bars).kind).toBe('along');
    expect(lockGesture(pending(pinned), 'x', bars).kind).toBe('across');
  });

  it('steps across when the chart does not draw the pinned item', () => {
    expect(lockGesture(pending(pinned), 'x', facts({ pinnedPx: null })).kind).toBe('across');
  });

  it('pans after a long press on the x-axis labels, only with a time range', () => {
    expect(lockGesture(armed('xband'), 'x', facts())).toMatchObject({ kind: 'pan', start: [100, 50], perPx: 1000 });
    expect(lockGesture(armed('xband'), 'x', facts({ msPerPx: null }))).toEqual({ kind: 'ignore' });
  });

  it('selects a time range on x and a y range on y after a long press on the plot', () => {
    expect(lockGesture(armed('plot'), 'x', facts())).toMatchObject({
      kind: 'select',
      axis: 'x',
      last: [100, 50],
      grid,
    });
    expect(lockGesture(armed('plot'), 'y', facts({ msPerPx: null }))).toMatchObject({ kind: 'select', axis: 'y' });
  });

  it('selects no time range with no time axis, and no y range on horizontal bars', () => {
    expect(lockGesture(armed('plot'), 'x', facts({ msPerPx: null }))).toEqual({ kind: 'ignore' });
    expect(lockGesture(armed('plot'), 'y', facts({ horizontalBars: true }))).toEqual({ kind: 'ignore' });
    expect(lockGesture(armed('plot'), 'y', facts({ ySelect: false }))).toEqual({ kind: 'ignore' });
  });
});

describe('selectionRect', () => {
  const select = (axis: 'x' | 'y', last: [number, number]): Extract<Gesture, { kind: 'select' }> => ({
    kind: 'select',
    start: [100, 50],
    axis,
    clear: () => {},
    last,
    grid,
  });

  it('gives a band of the full plot height for a time range, in either drag direction', () => {
    expect(selectionRect(select('x', [160, 90]))).toEqual({ x: 100, y: 10, width: 60, height: 260 });
    expect(selectionRect(select('x', [70, 90]))).toEqual({ x: 70, y: 10, width: 30, height: 260 });
  });

  it('gives a band of the full plot width for a y range', () => {
    expect(selectionRect(select('y', [160, 20]))).toEqual({ x: 40, y: 20, width: 350, height: 30 });
  });

  it('stops at the edge of the plot', () => {
    expect(selectionRect(select('x', [900, 90]))).toEqual({ x: 100, y: 10, width: 290, height: 260 });
    expect(selectionRect(select('y', [160, 900]))).toEqual({ x: 40, y: 50, width: 350, height: 220 });
  });
});

describe('isDoubleTap', () => {
  const first = { at: 1000, p: [100, 50] as [number, number] };

  it('is false for the first tap', () => {
    expect(isDoubleTap(null, first)).toBe(false);
  });

  it('is true for a second tap that is near in time and distance', () => {
    expect(isDoubleTap(first, { at: 1250, p: [110, 60] })).toBe(true);
  });

  it('is false for a second tap that is late or far', () => {
    expect(isDoubleTap(first, { at: 1300, p: [100, 50] })).toBe(false);
    expect(isDoubleTap(first, { at: 1100, p: [130, 50] })).toBe(false);
  });
});

describe('isRangeChange', () => {
  const before = { from: 100_000, to: 200_000 };

  // 1000 ms per px, and the least drag is 5 px.
  it('is false when each end moves less than the least drag', () => {
    expect(isRangeChange(before, { from: 104_999, to: 204_999 }, 1000)).toBe(false);
  });

  it('is true when one end moves the least drag or more', () => {
    expect(isRangeChange(before, { from: 105_000, to: 205_000 }, 1000)).toBe(true);
    expect(isRangeChange(before, { from: 100_000, to: 150_000 }, 1000)).toBe(true);
  });

  it('is false for a range with no width', () => {
    expect(isRangeChange(before, { from: 150_000, to: 150_000 }, 1000)).toBe(false);
  });
});

describe('sameLimits', () => {
  const limits = [
    { min: 0, max: 100 },
    { min: undefined, max: 5 },
  ];

  it('is true when each axis has the same limits', () => {
    expect(
      sameLimits(limits, [
        { min: 0, max: 100 },
        { max: 5, min: undefined },
      ])
    ).toBe(true);
  });

  it('is false when one limit or the number of axes differs', () => {
    expect(
      sameLimits(limits, [
        { min: 0, max: 100 },
        { min: undefined, max: 6 },
      ])
    ).toBe(false);
    expect(sameLimits(limits, [{ min: 0, max: 100 }])).toBe(false);
  });
});
