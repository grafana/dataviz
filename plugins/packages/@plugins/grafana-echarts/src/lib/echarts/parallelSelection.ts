import { type EChartsType } from 'lib/echarts/echarts';

export type ParallelSelectionTarget = { parallelAxisId: string } | { parallelAxisIndex: number };

export interface ParallelSelectionEntry {
  target: ParallelSelectionTarget;
  intervals: Array<[number, number]>;
}

export interface ParallelSelectionState {
  axesKey: string;
  selections: Map<string, ParallelSelectionEntry>;
}

/** Key for the ordered set of parallel axes on an option, or `undefined` when not parallel. */
export function getParallelAxesKey(option: object): string | undefined {
  const raw = 'parallelAxis' in option ? option.parallelAxis : undefined;
  const axes: unknown[] = Array.isArray(raw) ? raw : [];
  if (axes.length === 0) {
    return undefined;
  }
  const names = axes.map((axis) =>
    axis != null && typeof axis === 'object' && 'name' in axis && typeof axis.name === 'string' ? axis.name : ''
  );
  return JSON.stringify(names);
}

function parseIntervals(raw: unknown): Array<[number, number]> | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const intervals: Array<[number, number]> = [];
  for (const item of raw) {
    if (
      Array.isArray(item) &&
      item.length === 2 &&
      typeof item[0] === 'number' &&
      typeof item[1] === 'number' &&
      Number.isFinite(item[0]) &&
      Number.isFinite(item[1])
    ) {
      intervals.push([item[0], item[1]]);
    }
  }
  return intervals;
}

/** Record or clear an axis selection from ECharts' `axisareaselected` event payload. */
export function recordParallelSelection(state: ParallelSelectionState, payload: unknown): void {
  if (payload == null || typeof payload !== 'object') {
    return;
  }

  let key: string;
  let target: ParallelSelectionTarget;
  if ('parallelAxisId' in payload && typeof payload.parallelAxisId === 'string') {
    key = `id:${payload.parallelAxisId}`;
    target = { parallelAxisId: payload.parallelAxisId };
  } else if (
    'parallelAxisIndex' in payload &&
    typeof payload.parallelAxisIndex === 'number' &&
    Number.isInteger(payload.parallelAxisIndex)
  ) {
    key = `index:${payload.parallelAxisIndex}`;
    target = { parallelAxisIndex: payload.parallelAxisIndex };
  } else {
    return;
  }

  const intervals = parseIntervals('intervals' in payload ? payload.intervals : undefined);
  if (!intervals) {
    return;
  }

  if (intervals.length === 0) {
    state.selections.delete(key);
    return;
  }
  state.selections.set(key, { target, intervals });
}

/**
 * Re-apply kept axis selections after a `notMerge` `setOption`.
 *
 * `ParallelAxisView` skips updating its brush cover rectangles when the render payload
 * is `axisAreaSelect`, so an empty merge `setOption({})` prompts ECharts to redraw the
 * selection boxes and handles on the refreshed axes once `activeIntervals` is restored.
 */
export function restoreParallelSelections(chart: EChartsType, state: ParallelSelectionState): void {
  if (state.selections.size === 0) {
    return;
  }
  for (const { target, intervals } of state.selections.values()) {
    chart.dispatchAction({ type: 'axisAreaSelect', ...target, intervals });
  }
  chart.setOption({});
}
