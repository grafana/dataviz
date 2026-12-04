import { type AbsoluteTimeRange, type GrafanaTheme2 } from '@grafana/data';
import { type EChartsType } from 'lib/echarts/echarts';
import { isInPlotArea } from 'lib/echarts/plotArea';
import { isOnXAxisLabels, MIN_PAN_DISTANCE, msPerPixel, panTimeRange, X_AXIS_LABEL_BAND } from 'lib/echarts/timePan';
import {
  type NavTarget,
  type Px,
  type Rect,
  drawOverlay,
  type DragLine,
  drawDragLine,
  nearestAlong,
  pinchTimeRange,
  readGridRect,
  readNavGrid,
  stepAcross,
} from 'lib/echarts/touchNav';
import { type SeriesPoints } from 'lib/echarts/tooltip/proximity';
import { recordRangeChange, undoRangeChange } from 'lib/grafana/time/rangeUndo';
import { zoomOutTimeRange } from 'lib/grafana/time/zoomOut';
import { type RefObject, useEffect, useRef } from 'react';
import { type EChartsTooltipController } from '../tooltip/types';
import { CROSSHAIR_COLOR } from 'lib/echarts/tooltip/option';
import { showAxisRange } from './useTimeAxisPan';

/** A move shorter than this is a tap. Longer, the gesture locks to the axis of the move. */
const LOCK_PX = 8;
/** The drag across the series axis that moves the pin to the next series. */
const STEP_PX = 28;
/** A press without a move for this long arms the range tools and shows their outline. */
const LONG_PRESS_MS = 400;
/** Two taps closer than this in time and distance are a double tap. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;

type Clear = () => void;
type Gesture =
  | { kind: 'pending'; start: Px; pinned: NavTarget | null }
  | { kind: 'along'; start: Px; pinned: NavTarget; startPx: Px }
  | { kind: 'across'; start: Px; pinned: NavTarget; steps: number }
  | { kind: 'scrub'; last: Px }
  | { kind: 'pinch'; d0: number; m0: number; anchorMs: number; msPerPx: number; range?: AbsoluteTimeRange }
  // A long press showed the outline of the x-axis labels (pan) or of the plot (range select).
  | { kind: 'armed'; start: Px; region: 'xband' | 'plot'; clear: Clear }
  | { kind: 'pan'; start: Px; perPx: number; clear: Clear; range?: AbsoluteTimeRange }
  | { kind: 'select'; start: Px; axis: 'x' | 'y'; clear: Clear; last: Px; clearSelection?: Clear }
  // The browser scrolls the page, or a pinch ended with a finger still down.
  | { kind: 'ignore' };

export interface TouchTime {
  range: AbsoluteTimeRange;
  onChangeTimeRange: (timeRange: AbsoluteTimeRange) => void;
  timeZone: string;
  plotWidth: number;
  /** The host's zoom out (`TimeZoomOutContext`) for a double tap with nothing to undo. `null`: no zoom out. */
  zoomOut?: (() => void) | null;
}

/**
 * Touch gestures for a cartesian chart (spike). The hook owns every touch on the chart, so ECharts gets
 * no touch: no brush zoom, no axis pan. A tap and a scrub reach the tooltip as a ZRender mouse move and
 * click, the same path as a mouse.
 *
 * - Tap: pin the tooltip at the finger. A tap on a pinned chart pins again at the new point.
 * - Double tap: undo the last range change of a gesture, else zoom out.
 * - Unpinned horizontal drag: the tooltip follows the finger, and pins on release.
 *   Unpinned vertical drag: the page scrolls (`touch-action: pan-y` on the container).
 * - Pinned drag along the data axis: the pin follows the finger along the pinned series.
 *   Pinned drag across it: the pin moves to the next series at the same point, each `STEP_PX`.
 * - Long press: an outline shows what a drag does. On the x-axis labels, a drag pans the time range.
 *   On the plot, a horizontal drag selects a time range and a vertical drag selects a y range.
 * - Pinch (with `time`): zoom and pan the time range. The axis shows the range during the pinch,
 *   and the dashboard gets it on release.
 *
 * https://developer.mozilla.org/en-US/docs/Web/API/Touch_events
 * https://echarts.apache.org/en/api.html#echartsInstance.getZr
 */
export function useTouchGestures(
  chart: EChartsType | null,
  containerRef: RefObject<HTMLElement | null>,
  tooltip: Pick<EChartsTooltipController, 'state' | 'pinAt' | 'dismiss'>,
  time: TouchTime | null,
  theme: GrafanaTheme2,
  /** The tooltip's proximity points (`getHoverPoints`), for the time series lines. */
  points: SeriesPoints[] | undefined
): void {
  const latest = useRef({ tooltip, time, theme, points });
  useEffect(() => {
    latest.current = { tooltip, time, theme, points };
  }, [tooltip, time, theme, points]);

  useEffect(() => {
    const dom = containerRef.current;
    if (!chart || !dom) {
      return;
    }
    const zr = chart.getZr();
    let gesture: Gesture | null = null;
    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    let lastTap: { at: number; p: Px } | null = null;
    // The y range before a y select, to restore on a double tap. `undefined` when the y axis is not zoomed.
    let yBefore: { min: unknown; max: unknown } | undefined;

    const offset = (t: Touch): Px => {
      const rect = dom.getBoundingClientRect();
      return [t.clientX - rect.left, t.clientY - rect.top];
    };
    // A ZRender mouse move at a canvas pixel. It runs the hover handlers of ECharts and the tooltip. A tap pins with
    // `pinAt`, not a ZRender click: the click needs a `mousedown`, which starts the brush and the axis pan.
    // https://ecomfe.github.io/zrender-doc/public/api.html#zrenderhandler
    const dispatch = (name: 'mousemove', [x, y]: Px) => {
      const noop = () => {};
      zr.handler.dispatch(name, {
        zrX: x,
        zrY: y,
        offsetX: x,
        offsetY: y,
        preventDefault: noop,
        stopPropagation: noop,
        stopImmediatePropagation: noop,
      });
    };
    const pinnedTarget = (): NavTarget | null => {
      const { pinned, pinnedItem } = latest.current.tooltip.state;
      return pinned && pinnedItem?.seriesIndex != null && pinnedItem.dataIndex != null
        ? { seriesIndex: pinnedItem.seriesIndex, dataIndex: pinnedItem.dataIndex }
        : null;
    };
    const changeRange = (range: AbsoluteTimeRange) => {
      const t = latest.current.time;
      if (t) {
        recordRangeChange(t.range, range);
        t.onChangeTimeRange(range);
      }
    };
    const restoreAxis = () => {
      const t = latest.current.time;
      if (t) {
        showAxisRange(chart, t.range, t.timeZone, t.plotWidth);
      }
    };
    const valueAt = (axis: 'x' | 'y', px: number): number | null => {
      const v: unknown = chart.convertFromPixel(axis === 'x' ? { xAxisIndex: 0 } : { yAxisIndex: 0 }, px);
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };
    // While a drag goes on, the crosshair is one line that moves with the drag.
    let dragLine: DragLine | null = null;
    // Move the crosshair to the pinned item: the ECharts crosshair follows only mouse events, so it stays where the
    // tap put it. The pinned tooltip ignores the content that this gives.
    // https://echarts.apache.org/en/api.html#action.axisPointer.updateAxisPointer
    const pointAt = (target: NavTarget) => {
      const px = readNavGrid(chart, latest.current.points).pixel(target);
      if (px && dragLine) {
        dragLine.move(px);
      } else if (px) {
        chart.dispatchAction({ type: 'updateAxisPointer', x: px[0], y: px[1] });
      }
    };
    const clearGesture = () => {
      clearTimeout(pressTimer);
      if (dragLine) {
        dragLine.clear();
        dragLine = null;
        if (gesture?.kind === 'along' || gesture?.kind === 'across') {
          pointAt(gesture.pinned);
        }
      }
      if (gesture?.kind === 'armed' || gesture?.kind === 'pan' || gesture?.kind === 'select') {
        gesture.clear();
      }
      if (gesture?.kind === 'select') {
        gesture.clearSelection?.();
      }
    };

    const onLongPress = () => {
      const g = gesture;
      const grid = readGridRect(chart);
      if (g?.kind !== 'pending' || !grid) {
        return;
      }
      const [x, y] = g.start;
      const t = latest.current.time;
      let rect: Rect | null = null;
      let region: 'xband' | 'plot' = 'plot';
      if (t && isOnXAxisLabels(chart, x, y)) {
        rect = { x: grid.x, y: grid.y + grid.height, width: grid.width, height: X_AXIS_LABEL_BAND };
        region = 'xband';
      } else if (isInPlotArea(chart, x, y)) {
        rect = grid;
      }
      if (!rect) {
        return;
      }
      latest.current.tooltip.dismiss();
      // A short pulse where the platform has one (not iOS Safari).
      navigator.vibrate?.(10);
      const clear = drawOverlay(chart, rect, { stroke: latest.current.theme.colors.primary.border });
      gesture = { kind: 'armed', start: g.start, region, clear };
    };

    const startPinch = (a: Touch, b: Touch): Gesture => {
      const t = latest.current.time;
      const [ax] = offset(a);
      const [bx] = offset(b);
      const m0 = (ax + bx) / 2;
      const perPx = t ? msPerPixel(chart, m0) : null;
      const anchor = valueAt('x', m0);
      if (perPx === null || anchor === null) {
        return { kind: 'ignore' };
      }
      latest.current.tooltip.dismiss();
      return { kind: 'pinch', d0: Math.max(1, distance(a, b)), m0, anchorMs: anchor, msPerPx: perPx };
    };

    const onStart = (e: TouchEvent) => {
      // ECharts gets no touch: its brush and axis pan are mouse gestures.
      e.stopPropagation();
      clearGesture();
      if (e.touches.length === 2) {
        restoreAxis();
        gesture = startPinch(e.touches[0], e.touches[1]);
      } else if (e.touches.length === 1) {
        gesture = { kind: 'pending', start: offset(e.touches[0]), pinned: pinnedTarget() };
        pressTimer = setTimeout(onLongPress, LONG_PRESS_MS);
      } else {
        gesture = { kind: 'ignore' };
      }
    };

    const onMove = (e: TouchEvent) => {
      e.stopPropagation();
      const g = gesture;
      if (g == null || g.kind === 'ignore') {
        return;
      }
      if (g.kind === 'pinch') {
        e.preventDefault();
        const t = latest.current.time;
        if (e.touches.length < 2 || !t) {
          return;
        }
        const [ax] = offset(e.touches[0]);
        const [bx] = offset(e.touches[1]);
        const scale = distance(e.touches[0], e.touches[1]) / g.d0;
        g.range = pinchTimeRange(t.range, g.anchorMs, g.msPerPx, scale, (ax + bx) / 2 - g.m0);
        if (g.range.to - g.range.from >= 1) {
          showAxisRange(chart, g.range, t.timeZone, t.plotWidth);
        }
        return;
      }
      const p = offset(e.touches[0]);
      if (g.kind === 'pending' || g.kind === 'armed') {
        const dx = p[0] - g.start[0];
        const dy = p[1] - g.start[1];
        if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_PX) {
          if (g.kind === 'armed') {
            e.preventDefault();
          }
          return;
        }
        clearTimeout(pressTimer);
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        const locked = lockGesture(g, horizontal);
        gesture = locked;
        // Until the finger lifts, the crosshair shows only the line that moves with the drag.
        if (locked.kind === 'scrub' || locked.kind === 'along' || locked.kind === 'across') {
          dragLine = drawDragLine(chart, horizontal ? 'vertical' : 'horizontal', { stroke: CROSSHAIR_COLOR });
          if (locked.kind !== 'scrub') {
            pointAt(locked.pinned);
          }
        }
      }
      const cur = gesture;
      if (cur == null || cur.kind === 'ignore' || cur.kind === 'pinch' || cur.kind === 'pending') {
        return;
      }
      e.preventDefault();
      switch (cur.kind) {
        case 'scrub':
          cur.last = p;
          dispatch('mousemove', p);
          // The mouse move shows the full ECharts crosshair; the drag line hides it again.
          dragLine?.move(p);
          return;
        case 'pan': {
          const t = latest.current.time;
          if (t) {
            cur.range = panTimeRange(t.range, p[0] - cur.start[0], cur.perPx);
            showAxisRange(chart, cur.range, t.timeZone, t.plotWidth);
          }
          return;
        }
        case 'select':
          cur.last = p;
          cur.clearSelection?.();
          cur.clearSelection = drawSelection(cur);
          return;
        case 'along': {
          const grid = readNavGrid(chart, latest.current.points);
          const delta = p[grid.along] - cur.start[grid.along];
          movePin(grid, cur, nearestAlong(grid, cur.pinned.seriesIndex, cur.startPx[grid.along] + delta));
          return;
        }
        case 'across': {
          const grid = readNavGrid(chart, latest.current.points);
          const cross = grid.along === 0 ? 1 : 0;
          const steps = Math.trunc((p[cross] - cur.start[cross]) / STEP_PX);
          let next: NavTarget | null = cur.pinned;
          for (let i = cur.steps; i !== steps && next != null; i += Math.sign(steps - i)) {
            next = stepAcross(grid, next, steps > i ? 1 : -1) ?? next;
          }
          cur.steps = steps;
          movePin(grid, cur, next);
          return;
        }
      }
    };

    /** The gesture of a press that moved `LOCK_PX`, horizontally or not. */
    const lockGesture = (g: Extract<Gesture, { kind: 'pending' | 'armed' }>, horizontal: boolean): Gesture => {
      if (g.kind === 'armed') {
        const t = latest.current.time;
        const perPx = msPerPixel(chart, g.start[0]);
        if (g.region === 'xband') {
          return t && perPx !== null ? { kind: 'pan', start: g.start, perPx, clear: g.clear } : ignore(g.clear);
        }
        // A time range needs a time x axis. A y range needs a value y axis (not horizontal bars).
        if (horizontal ? t && perPx !== null : readNavGrid(chart, latest.current.points).along === 0) {
          return { kind: 'select', start: g.start, axis: horizontal ? 'x' : 'y', clear: g.clear, last: g.start };
        }
        return ignore(g.clear);
      }
      if (g.pinned == null) {
        // Unpinned: a vertical drag is the page scroll.
        return horizontal ? { kind: 'scrub', last: g.start } : { kind: 'ignore' };
      }
      const grid = readNavGrid(chart, latest.current.points);
      const startPx = grid.pixel(g.pinned);
      return grid.along === (horizontal ? 0 : 1) && startPx
        ? { kind: 'along', start: g.start, pinned: g.pinned, startPx }
        : { kind: 'across', start: g.start, pinned: g.pinned, steps: 0 };
    };
    const ignore = (clear: Clear): Gesture => {
      clear();
      return { kind: 'ignore' };
    };

    /** The selection band from the press to the finger, across the whole plot. */
    const selectionRect = (g: Extract<Gesture, { kind: 'select' }>): Rect | null => {
      const grid = readGridRect(chart);
      if (!grid) {
        return null;
      }
      const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
      if (g.axis === 'x') {
        const a = clamp(g.start[0], grid.x, grid.x + grid.width);
        const b = clamp(g.last[0], grid.x, grid.x + grid.width);
        return { x: Math.min(a, b), y: grid.y, width: Math.abs(b - a), height: grid.height };
      }
      const a = clamp(g.start[1], grid.y, grid.y + grid.height);
      const b = clamp(g.last[1], grid.y, grid.y + grid.height);
      return { x: grid.x, y: Math.min(a, b), width: grid.width, height: Math.abs(b - a) };
    };
    const drawSelection = (g: Extract<Gesture, { kind: 'select' }>): Clear | undefined => {
      const rect = selectionRect(g);
      const { colors } = latest.current.theme;
      // The same colors as the mouse brush (`getTimeBrushOption`).
      return rect
        ? drawOverlay(chart, rect, { stroke: colors.border.strong, fill: colors.action.selected })
        : undefined;
    };

    const endSelect = (g: Extract<Gesture, { kind: 'select' }>) => {
      const rect = selectionRect(g);
      if (!rect || Math.max(rect.width, rect.height) < MIN_PAN_DISTANCE) {
        return;
      }
      if (g.axis === 'x') {
        const from = valueAt('x', rect.x);
        const to = valueAt('x', rect.x + rect.width);
        if (from !== null && to !== null && to > from) {
          changeRange({ from: Math.round(from), to: Math.round(to) });
        }
        return;
      }
      const max = valueAt('y', rect.y);
      const min = valueAt('y', rect.y + rect.height);
      if (min !== null && max !== null && max > min) {
        // A local view of the y axis: the next option rebuild (a refresh) draws the saved y range again.
        const y: unknown = chart.getOption().yAxis;
        const first: unknown = Array.isArray(y) ? y[0] : undefined;
        if (yBefore === undefined && first != null && typeof first === 'object') {
          yBefore = { min: 'min' in first ? first.min : undefined, max: 'max' in first ? first.max : undefined };
        }
        chart.setOption({ yAxis: [{ min, max }] });
      }
    };

    const onDoubleTap = (p: Px) => {
      if (!isInPlotArea(chart, p[0], p[1])) {
        return;
      }
      latest.current.tooltip.dismiss();
      if (yBefore !== undefined) {
        chart.setOption({ yAxis: [yBefore] });
        yBefore = undefined;
        return;
      }
      const t = latest.current.time;
      if (!t) {
        return;
      }
      const previous = undoRangeChange(t.range);
      if (previous) {
        t.onChangeTimeRange(previous);
      } else if (t.zoomOut) {
        t.zoomOut();
      } else if (t.zoomOut === undefined) {
        t.onChangeTimeRange(zoomOutTimeRange(t.range));
      }
    };

    const movePin = (grid: ReturnType<typeof readNavGrid>, g: { pinned: NavTarget }, next: NavTarget | null) => {
      const px = next && grid.pixel(next);
      if (next && px && (next.seriesIndex !== g.pinned.seriesIndex || next.dataIndex !== g.pinned.dataIndex)) {
        g.pinned = next;
        latest.current.tooltip.pinAt(next, px);
        pointAt(next);
      }
    };

    const onEnd = (e: TouchEvent) => {
      e.stopPropagation();
      const g = gesture;
      if (g == null) {
        return;
      }
      // No compatibility mouse events: ECharts would brush, and the pin would close on the `mousedown`.
      if (e.cancelable) {
        e.preventDefault();
      }
      if (g.kind === 'pinch') {
        const t = latest.current.time;
        const r = g.range;
        // A pinch that moves neither end of the range by `MIN_PAN_DISTANCE` px gives no new range.
        const moved = t && r ? Math.max(Math.abs(r.from - t.range.from), Math.abs(r.to - t.range.to)) : 0;
        if (r && r.to - r.from >= 1 && moved >= MIN_PAN_DISTANCE * g.msPerPx) {
          changeRange(r);
        } else {
          restoreAxis();
        }
        gesture = e.touches.length > 0 ? { kind: 'ignore' } : null;
        return;
      }
      if (e.touches.length > 0) {
        return;
      }
      clearGesture();
      gesture = null;
      if (g.kind === 'pending') {
        const now = Date.now();
        const tap = lastTap;
        lastTap = { at: now, p: g.start };
        if (
          tap &&
          now - tap.at < DOUBLE_TAP_MS &&
          Math.hypot(tap.p[0] - g.start[0], tap.p[1] - g.start[1]) < DOUBLE_TAP_PX
        ) {
          lastTap = null;
          onDoubleTap(g.start);
          return;
        }
        if (g.pinned != null) {
          latest.current.tooltip.dismiss();
        }
        dispatch('mousemove', g.start);
        latest.current.tooltip.pinAt(null, g.start);
      } else if (g.kind === 'scrub') {
        // Both crosshair lines again, at the finger, as after a tap.
        dispatch('mousemove', g.last);
        latest.current.tooltip.pinAt(null, g.last);
      } else if (g.kind === 'pan') {
        if (
          g.range &&
          Math.abs(g.range.from - (latest.current.time?.range.from ?? g.range.from)) >= MIN_PAN_DISTANCE * g.perPx
        ) {
          changeRange(g.range);
        } else {
          restoreAxis();
        }
      } else if (g.kind === 'select') {
        endSelect(g);
      }
    };

    const onCancel = (e: TouchEvent) => {
      e.stopPropagation();
      if (gesture?.kind === 'pinch' || gesture?.kind === 'pan') {
        restoreAxis();
      }
      clearGesture();
      gesture = null;
    };

    // Capture on the container, so ZRender's own touch listeners on the canvas root get nothing.
    // Not passive, because a pinned drag and a pinch call `preventDefault` to stop the page scroll.
    const options = { capture: true, passive: false };
    dom.addEventListener('touchstart', onStart, options);
    dom.addEventListener('touchmove', onMove, options);
    dom.addEventListener('touchend', onEnd, options);
    dom.addEventListener('touchcancel', onCancel, options);
    return () => {
      clearGesture();
      dom.removeEventListener('touchstart', onStart, options);
      dom.removeEventListener('touchmove', onMove, options);
      dom.removeEventListener('touchend', onEnd, options);
      dom.removeEventListener('touchcancel', onCancel, options);
    };
  }, [chart, containerRef]);
}

function distance(a: Touch, b: Touch): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
