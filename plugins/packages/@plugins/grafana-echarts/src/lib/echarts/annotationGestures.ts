import { type EChartsType } from 'lib/echarts/echarts';

// The ECharts side of "add an annotation from the chart": which pointer events ask for one, and
// the time under the cursor. Grafana-free, so the standalone renderer can use it too (#280).
// Core reference: `TooltipPlugin2` (packages/grafana-ui/src/components/uPlot/plugins/TooltipPlugin2.tsx).

/**
 * A new annotation in epoch ms: a point when `from` equals `to`, else a region. Core keeps the
 * same range in `TimeSeriesPanel` (`newAnnotationRange`).
 */
export interface AnnotationDraft {
  from: number;
  to: number;
}

/** A draft from two times in any order. */
export function draftFromRange(start: number, end: number): AnnotationDraft {
  return { from: Math.min(start, end), to: Math.max(start, end) };
}

/** The modifier keys of a DOM mouse event. */
type ModifierKeys = Pick<MouseEvent, 'ctrlKey' | 'metaKey'>;

/**
 * Whether a pointer event asks for an annotation: ctrl or cmd is held, as core's
 * `maybeZoomAction` test. Such a click does not pin the tooltip, and such a drag does not zoom.
 */
export function isAnnotationGesture(event: ModifierKeys | null | undefined): boolean {
  return event != null && (event.ctrlKey || event.metaKey);
}

/**
 * The time (epoch ms) at a canvas pixel on the first x-axis, or `null` when the pixel is out of
 * the first grid or that axis is not a time axis.
 * https://echarts.apache.org/en/api.html#echartsInstance.containPixel
 * https://echarts.apache.org/en/api.html#echartsInstance.convertFromPixel
 */
export function timeAtPixel(chart: EChartsType, x: number, y: number): number | null {
  if (chart.isDisposed() || !chart.containPixel({ gridIndex: 0 }, [x, y])) {
    return null;
  }
  const time: unknown = chart.convertFromPixel({ xAxisIndex: 0 }, x);
  return typeof time === 'number' && Number.isFinite(time) ? time : null;
}

/**
 * The time (epoch ms) at a canvas pixel on the first `singleAxis`, or `null` when
 * the pixel is out of its rect or the axis is not a time axis. The stream
 * family's theme river lays out on one `singleAxis` rather than a cartesian grid,
 * so its pointer-to-time conversion needs a separate finder.
 */
export function timeAtSingleAxisPixel(chart: EChartsType, x: number, y: number): number | null {
  if (chart.isDisposed() || !chart.containPixel('singleAxis', [x, y])) {
    return null;
  }
  return firstFiniteNumber(chart.convertFromPixel('singleAxis', [x, y]));
}

/** The first finite number of a conversion result, or `null` for anything else. */
function firstFiniteNumber(value: unknown): number | null {
  if (!Array.isArray(value)) {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }
  // `Array.isArray` narrows to `any[]`; re-type it so the element stays `unknown`.
  const values: unknown[] = value;
  const first = values[0];
  return typeof first === 'number' && Number.isFinite(first) ? first : null;
}
