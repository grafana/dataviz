import { type EChartsType } from 'lib/echarts/echarts';

export interface ParallelSelectionEntry {
  parallelAxisId: string;
  intervals: Array<[number, number]>;
}

export interface ParallelSelectionState {
  axesKey: string;
  selections: Map<string, ParallelSelectionEntry>;
}

const patchedControllers = new WeakSet<object>();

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
  if (!('parallelAxisId' in payload) || typeof payload.parallelAxisId !== 'string') {
    return;
  }
  const intervals = parseIntervals('intervals' in payload ? payload.intervals : undefined);
  if (!intervals) {
    return;
  }

  const { parallelAxisId } = payload;
  if (intervals.length === 0) {
    state.selections.delete(parallelAxisId);
    return;
  }
  state.selections.set(parallelAxisId, { parallelAxisId, intervals });
}

/**
 * Forward each `ParallelAxisView` BrushController's `brushStyle` into `updateCovers`.
 *
 * `ParallelAxisView.getCoverInfoList` omits `brushStyle`, so ECharts' `BrushController.updateCovers`
 * merges `DEFAULT_BRUSH_OPT` (`#cfd2d7`) instead of the `areaSelectStyle` passed to `enableBrush`
 * on the preceding call. Wrapping `updateCovers` keeps the themed style across both refreshes and
 * resizes without mutating ECharts' source. These fields are not in the public API, so each step is
 * checked at runtime.
 */
function ensureCoverStyleForwarded(chart: EChartsType): void {
  if (chart.isDisposed()) {
    return;
  }
  const views: unknown = Reflect.get(chart, '_componentsViews');
  if (!Array.isArray(views)) {
    return;
  }
  for (const view of views) {
    if (typeof view !== 'object' || view === null || Reflect.get(view, 'type') !== 'parallelAxis') {
      continue;
    }
    const controller: unknown = Reflect.get(view, '_brushController');
    if (typeof controller !== 'object' || controller === null || patchedControllers.has(controller)) {
      continue;
    }
    const updateCovers: unknown = Reflect.get(controller, 'updateCovers');
    if (typeof updateCovers !== 'function') {
      continue;
    }
    patchedControllers.add(controller);
    Reflect.set(controller, 'updateCovers', function (this: object, coverConfigList: unknown): unknown {
      const brushOption: unknown = Reflect.get(this, '_brushOption');
      const brushStyle: unknown =
        typeof brushOption === 'object' && brushOption !== null ? Reflect.get(brushOption, 'brushStyle') : undefined;
      const styled: unknown =
        typeof brushStyle === 'object' && brushStyle !== null && Array.isArray(coverConfigList)
          ? coverConfigList.map((cover: unknown): unknown =>
              typeof cover === 'object' && cover !== null && !('brushStyle' in cover) ? { ...cover, brushStyle } : cover
            )
          : coverConfigList;
      const result: unknown = Reflect.apply(updateCovers, this, [styled]);
      return result;
    });
  }
}

/**
 * Re-apply kept axis selections after a `notMerge` `setOption`.
 *
 * `ParallelAxisView` skips updating its brush cover rectangles when the render payload
 * is `axisAreaSelect`, so an empty merge `setOption({})` prompts ECharts to redraw the
 * themed cover box and handles from the restored `activeIntervals`.
 */
export function restoreParallelSelections(chart: EChartsType, state: ParallelSelectionState): void {
  if (state.selections.size === 0) {
    return;
  }
  ensureCoverStyleForwarded(chart);
  for (const { parallelAxisId, intervals } of state.selections.values()) {
    chart.dispatchAction({ type: 'axisAreaSelect', parallelAxisId, intervals });
  }
  chart.setOption({});
}
