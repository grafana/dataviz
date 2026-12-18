import { type AbsoluteTimeRange } from '@grafana/data';

// Undo of the time range changes that a panel gesture made (spike: touch gestures only). One stack for all
// panels of the plugin, as the dashboard has one time range.
// shortcut: module state, so a second dashboard in the same page shares it; move it to the host if that matters.

const MAX_ENTRIES = 20;
const stack: Array<{ before: AbsoluteTimeRange; after: AbsoluteTimeRange }> = [];

/** Record that a gesture changed the range from `before` to `after`. */
export function recordRangeChange(before: AbsoluteTimeRange, after: AbsoluteTimeRange): void {
  stack.push({ before, after });
  if (stack.length > MAX_ENTRIES) {
    stack.shift();
  }
}

/**
 * The range before the last recorded change, or `null` if there is nothing to undo. When `current` is not the
 * range that the last change gave, something else (the time picker, a refresh) changed it, and the stack empties.
 */
export function undoRangeChange(current: AbsoluteTimeRange): AbsoluteTimeRange | null {
  const last = stack[stack.length - 1];
  if (last === undefined || Math.abs(last.after.from - current.from) > 1 || Math.abs(last.after.to - current.to) > 1) {
    stack.length = 0;
    return null;
  }
  stack.pop();
  return last.before;
}
