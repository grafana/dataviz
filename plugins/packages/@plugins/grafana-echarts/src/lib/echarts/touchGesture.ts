import { type AbsoluteTimeRange } from '@grafana/data';
import { MIN_PAN_DISTANCE } from 'lib/echarts/timePan';
import { type NavTarget, type Px, type Rect } from 'lib/echarts/touchNav';

// The decisions of the touch gestures of a chart (see `useTouchGestures`). They read no chart and no
// DOM: the hook gives them the facts of the chart.

/** A move shorter than this is a tap. Longer, the gesture locks to the axis of the move. */
export const LOCK_PX = 8;
/** The drag across the series axis that moves the pin to the next series. */
export const STEP_PX = 28;
/** Two taps closer than this in time and distance are a double tap. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;

type Clear = () => void;
export type Gesture =
  | { kind: 'pending'; start: Px; pinned: NavTarget | null }
  | { kind: 'along'; start: Px; pinned: NavTarget; startPx: Px }
  | { kind: 'across'; start: Px; pinned: NavTarget; steps: number }
  | { kind: 'scrub'; last: Px }
  | { kind: 'pinch'; d0: number; m0: number; anchorMs: number; msPerPx: number; range?: AbsoluteTimeRange }
  // A long press showed the outline of the x-axis labels (pan) or of the plot (range select). `grid` is the plot.
  | { kind: 'armed'; start: Px; region: 'xband' | 'plot'; clear: Clear; grid: Rect }
  | { kind: 'pan'; start: Px; perPx: number; clear: Clear; range?: AbsoluteTimeRange }
  | { kind: 'select'; start: Px; axis: 'x' | 'y'; clear: Clear; last: Px; grid: Rect; clearSelection?: Clear }
  // The browser scrolls the page, a pinch ended with a finger still down, or the chart has no use for the drag.
  | { kind: 'ignore' }
  // The touch started on an element that ECharts drags (a handle of the heatmap color legend), so ECharts has it.
  // `id` is the identifier of that touch.
  | { kind: 'echarts'; id: number };

/** The axis of a drag from `start` to `p`, or `null` for a move shorter than `LOCK_PX`. */
export function dragAxis(start: Px, p: Px): 'x' | 'y' | null {
  const dx = Math.abs(p[0] - start[0]);
  const dy = Math.abs(p[1] - start[1]);
  if (Math.max(dx, dy) < LOCK_PX) {
    return null;
  }
  return dx >= dy ? 'x' : 'y';
}

/** What `lockGesture` needs from the chart. */
export interface LockFacts {
  /** The time of one pixel of the x axis, or `null` when the chart has no time range to change. */
  msPerPx: number | null;
  /** True for horizontal bars: the data index follows the y axis. */
  horizontalBars: boolean;
  /** True when a drag on the plot can select a y range: a cartesian chart. */
  ySelect: boolean;
  /** The pixel of the pinned item, or `null` when the chart does not draw it. */
  pinnedPx: Px | null;
}

/** The gesture of a press that moved `LOCK_PX` on `axis`. */
export function lockGesture(
  g: Extract<Gesture, { kind: 'pending' | 'armed' }>,
  axis: 'x' | 'y',
  { msPerPx, horizontalBars, ySelect, pinnedPx }: LockFacts
): Gesture {
  if (g.kind === 'armed') {
    if (g.region === 'xband') {
      return msPerPx !== null ? { kind: 'pan', start: g.start, perPx: msPerPx, clear: g.clear } : { kind: 'ignore' };
    }
    // A time range needs a time x axis. A y range needs a value y axis (not horizontal bars).
    return (axis === 'x' ? msPerPx !== null : ySelect && !horizontalBars)
      ? { kind: 'select', start: g.start, axis, clear: g.clear, last: g.start, grid: g.grid }
      : { kind: 'ignore' };
  }
  if (g.pinned == null) {
    // Unpinned: a vertical drag is the page scroll.
    return axis === 'x' ? { kind: 'scrub', last: g.start } : { kind: 'ignore' };
  }
  // The data index follows the x axis, or the y axis for horizontal bars. A drag on that axis moves along the series.
  return (axis === 'x') !== horizontalBars && pinnedPx
    ? { kind: 'along', start: g.start, pinned: g.pinned, startPx: pinnedPx }
    : { kind: 'across', start: g.start, pinned: g.pinned, steps: 0 };
}

/** The selection band from the press to the finger, across the whole plot. */
export function selectionRect({ start, last, axis, grid }: Extract<Gesture, { kind: 'select' }>): Rect {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  if (axis === 'x') {
    const a = clamp(start[0], grid.x, grid.x + grid.width);
    const b = clamp(last[0], grid.x, grid.x + grid.width);
    return { x: Math.min(a, b), y: grid.y, width: Math.abs(b - a), height: grid.height };
  }
  const a = clamp(start[1], grid.y, grid.y + grid.height);
  const b = clamp(last[1], grid.y, grid.y + grid.height);
  return { x: grid.x, y: Math.min(a, b), width: grid.width, height: Math.abs(b - a) };
}

/** The limits of one y axis, as the option of the chart has them. */
export interface AxisLimits {
  min: unknown;
  max: unknown;
}

/** True when the two lists have the same limits for each axis. */
export function sameLimits(a: AxisLimits[], b: AxisLimits[]): boolean {
  return a.length === b.length && a.every(({ min, max }, i) => min === b[i].min && max === b[i].max);
}

/** A tap: its time in ms and its canvas pixel. */
export interface Tap {
  at: number;
  p: Px;
}

/** True when `tap` is the second tap of a double tap that `previous` started. */
export function isDoubleTap(previous: Tap | null, tap: Tap): boolean {
  return (
    previous != null &&
    tap.at - previous.at < DOUBLE_TAP_MS &&
    Math.hypot(previous.p[0] - tap.p[0], previous.p[1] - tap.p[1]) < DOUBLE_TAP_PX
  );
}

/**
 * True when a pan or a pinch gives a new range: `after` is a range, and one of its ends is `MIN_PAN_DISTANCE` px
 * or more from the same end of `before`.
 */
export function isRangeChange(before: AbsoluteTimeRange, after: AbsoluteTimeRange, msPerPx: number): boolean {
  const moved = Math.max(Math.abs(after.from - before.from), Math.abs(after.to - before.to));
  return after.to - after.from >= 1 && moved >= MIN_PAN_DISTANCE * msPerPx;
}
