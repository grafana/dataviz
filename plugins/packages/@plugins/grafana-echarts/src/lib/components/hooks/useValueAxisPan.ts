import { type ComposeOption } from 'echarts';
import type { YAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { getTicksInRange } from 'lib/echarts/axes/yTicks';
import { type EChartsType } from 'lib/echarts/echarts';
import { MIN_PAN_DISTANCE, panValueLimits, yAxisAt } from 'lib/echarts/timePan';
import { readGridRect } from 'lib/echarts/touchNav';
import { useEffect } from 'react';

type Limits = { min: number; max: number };
/** The keys of a y axis that a pan changes, as the option has them. */
type AxisView = Pick<YAXisOption, 'min' | 'max'> & {
  axisTick: { customValues?: number[] };
  axisLabel: { customValues?: number[] };
};

/** The view of y axis `index` in the option of `chart`. */
function readAxis(chart: EChartsType, index: number): AxisView {
  const option: ComposeOption<YAXisOption> = chart.getOption();
  const axis = (Array.isArray(option.yAxis) ? option.yAxis : [])[index] ?? {};
  const values = (part: unknown) =>
    part != null && typeof part === 'object' && 'customValues' in part && Array.isArray(part.customValues)
      ? { customValues: part.customValues }
      : { customValues: undefined };
  return { min: axis.min, max: axis.max, axisTick: values(axis.axisTick), axisLabel: values(axis.axisLabel) };
}

/**
 * Puts `view` on y axis `index` only. `setOption` merges, so the series and the other axes do not change.
 * https://echarts.apache.org/en/option.html#yAxis.min
 */
function showAxis(chart: EChartsType, index: number, view: AxisView) {
  chart.setOption({ yAxis: [...Array.from({ length: index }, () => ({})), view] });
}

/**
 * The view of `limits` on an axis that shows `start`. The ticks of a linear axis are a fixed list for one range
 * (`getCoreYAxisTicks`), so the moved range gets the multiples of the same step. Other ticks stay: the list of a
 * symlog axis has all its ticks, and ECharts makes the ticks of a log axis.
 */
function viewOf(start: AxisView, limits: Limits): AxisView {
  const ticks = start.axisTick.customValues ?? [];
  const step = ticks[1] - ticks[0];
  const even =
    ticks.length > 1 && ticks.every((tick, i) => i === 0 || Math.abs(tick - ticks[i - 1] - step) < step / 1e6);
  const customValues = even ? getTicksInRange(limits.min, limits.max, step) : undefined;
  return {
    ...limits,
    axisTick: { customValues: customValues ?? start.axisTick.customValues },
    axisLabel: { customValues: customValues ?? start.axisLabel.customValues },
  };
}

/**
 * Pan of a y axis with a drag of its labels (issue #559). Core time panels have no y-axis pan.
 * The drag moves the limits of that axis only, and the range keeps its height. A drag down shows higher values.
 * A drag shorter than `MIN_PAN_DISTANCE` px changes nothing. A double click on the labels of a moved axis puts
 * the limits from before the pan back.
 *
 * The pan is a local view of the axis, as the y range select of `useTouchGestures`: the next option rebuild
 * (a refresh) draws its own y range again. It does not change the time range and asks for no data.
 *
 * shortcut: each mouse move draws the chart again (`setOption`), which is slow with many series. Use a picture
 * of the plot during the drag, as `startRangePreview`, if a chart with many series shows a slow drag.
 * https://echarts.apache.org/en/api.html#echartsInstance.getZr
 */
export function useValueAxisPan(chart: EChartsType | null): void {
  useEffect(() => {
    if (!chart) {
      return;
    }
    const zr = chart.getZr();
    let endDrag: (() => void) | undefined;
    // The moved axes: the view from before the first pan, and the limits of the last pan.
    const panned = new Map<number, { before: AxisView; set: Limits }>();
    // The entry of an axis that still shows its pan. An option rebuild draws other limits.
    const shownPan = (index: number, now: AxisView) => {
      const entry = panned.get(index);
      return entry && now.min === entry.set.min && now.max === entry.set.max ? entry : undefined;
    };

    const onHover = (event: { offsetX: number; offsetY: number }) => {
      if (endDrag === undefined && yAxisAt(chart, event.offsetX, event.offsetY) !== null) {
        zr.setCursorStyle('grab');
      }
    };

    const onDown = (event: { offsetX: number; offsetY: number; event?: Event }) => {
      const index = endDrag === undefined ? yAxisAt(chart, event.offsetX, event.offsetY) : null;
      if (index === null) {
        return;
      }
      const start = readAxis(chart, index);
      // The step of the ticks is from the view before the first pan: a moved range can have less than two ticks.
      const ticks = shownPan(index, start)?.before ?? start;
      // An axis that fits the data has no number limits in the option: the limits are the values at the grid edges.
      const valueAt = (px: number) => Number(chart.convertFromPixel({ yAxisIndex: index }, px));
      const grid = typeof start.min === 'number' && typeof start.max === 'number' ? null : readGridRect(chart);
      let shown: Limits = grid
        ? { min: valueAt(grid.y + grid.height), max: valueAt(grid.y) }
        : { min: Number(start.min), max: Number(start.max) };
      if (!Number.isFinite(shown.min) || !Number.isFinite(shown.max)) {
        return;
      }
      // No text selection during the drag, as the x pan.
      if (event.event instanceof Event) {
        event.event.preventDefault();
      }
      // The drag goes on outside the chart, as the x pan, so the listeners are on the document and use `clientY`.
      const downClientY = event.event instanceof MouseEvent ? event.event.clientY : event.offsetY;
      let shownDrag = 0;
      let moved = false;
      zr.setCursorStyle('grabbing');

      // The axis shows the last move, so each move is a pan of the shown limits by the px since that move.
      const onMove = (e: MouseEvent) => {
        const dragPixels = e.clientY - downClientY;
        // A move along x only draws nothing.
        const next = dragPixels === shownDrag ? null : panValueLimits(chart, index, shown, dragPixels - shownDrag);
        if (next) {
          [shown, shownDrag, moved] = [next, dragPixels, true];
          showAxis(chart, index, viewOf(ticks, next));
        }
      };
      const onUp = (e: MouseEvent) => {
        onMove(e);
        endDrag?.();
        if (Math.abs(shownDrag) < MIN_PAN_DISTANCE) {
          // A click did not move the axis, so it draws nothing.
          if (moved) {
            showAxis(chart, index, start);
          }
          return;
        }
        // A second pan keeps the view from before the first pan.
        panned.set(index, { before: shownPan(index, start)?.before ?? start, set: shown });
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      endDrag = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        endDrag = undefined;
        if (!chart.isDisposed()) {
          zr.setCursorStyle('grab');
        }
      };
    };

    const onDoubleClick = (event: { offsetX: number; offsetY: number }) => {
      const index = yAxisAt(chart, event.offsetX, event.offsetY);
      const entry = index === null ? undefined : shownPan(index, readAxis(chart, index));
      if (index !== null && entry) {
        showAxis(chart, index, entry.before);
        panned.delete(index);
      }
    };

    zr.on('mousemove', onHover);
    zr.on('mousedown', onDown);
    zr.on('dblclick', onDoubleClick);
    return () => {
      endDrag?.();
      // A disposed chart has no listeners (see `useBrushTimeZoom`).
      if (!chart.isDisposed()) {
        zr.off('mousemove', onHover);
        zr.off('mousedown', onDown);
        zr.off('dblclick', onDoubleClick);
      }
    };
  }, [chart]);
}
