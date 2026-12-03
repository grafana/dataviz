import { type AbsoluteTimeRange, dateTime } from '@grafana/data';
import { type ComposeOption } from 'echarts';
import type { XAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { getTimeXTicks } from 'lib/echarts/axes/timeXTicks';
import { type EChartsType } from 'lib/echarts/echarts';
import { isOnXAxisLabels, MIN_PAN_DISTANCE, msPerPixel, panTimeRange } from 'lib/echarts/timePan';
import { useEffect, useRef } from 'react';
import { type TimeDrag } from '../TimeDragContext';

/**
 * Moves the x axes only. `setOption` merges, so the series and the y axes do not change.
 * The ticks are a fixed list for one range (`getTimeXTicks`), so the moved range gets its own list.
 * https://echarts.apache.org/en/option.html#xAxis.min
 */
function showAxisRange(chart: EChartsType, { from, to }: AbsoluteTimeRange, timeZone: string, plotWidth: number) {
  const timeRange = { from: dateTime(from), to: dateTime(to), raw: { from: dateTime(from), to: dateTime(to) } };
  const ticks = getTimeXTicks(timeRange, timeZone, plotWidth);
  // The edge labels of the last range do not stay hidden.
  const axisLabel = { showMinLabel: undefined, showMaxLabel: undefined, ...ticks.axisLabel };
  // The hidden x axes of "Bar alignment" (`getBarAlignmentAxes`) keep their distance from the first x axis.
  const option: ComposeOption<XAXisOption> = chart.getOption();
  const axes = Array.isArray(option.xAxis) ? option.xAxis : [];
  const hidden = axes.slice(1).map((axis) => {
    const offset = Number(axis.min) - Number(axes[0].min);
    return { min: from + offset, max: to + offset };
  });
  chart.setOption({ xAxis: [{ min: from, max: to, ...ticks, axisLabel }, ...hidden] });
}

/**
 * Pan with a drag of the x-axis labels, as core time panels (viz contract 26.1).
 * The x axis shows the moved range during the drag. For a `host`, the range stops at the ends of `host.bounds`.
 * On release, a drag of `MIN_PAN_DISTANCE` px or more gives the new range to `onChangeTimeRange`.
 * A shorter drag restores the original axis. The brush zoom stays in the plot area.
 *
 * `range` is the range that the x axis shows. The handlers read the latest `range`, `onChangeTimeRange` and `host`
 * through refs, so a new prop does not bind the listeners again.
 * https://echarts.apache.org/en/api.html#echartsInstance.getZr
 */
export function useTimeAxisPan(
  chart: EChartsType | null,
  range: AbsoluteTimeRange,
  onChangeTimeRange: (timeRange: AbsoluteTimeRange) => void,
  timeZone: string,
  plotWidth: number,
  host?: TimeDrag
): void {
  const latest = useRef({ range, onChangeTimeRange, timeZone, plotWidth, host });
  useEffect(() => {
    latest.current = { range, onChangeTimeRange, timeZone, plotWidth, host };
  }, [range, onChangeTimeRange, timeZone, plotWidth, host]);
  // True when the x axis shows a pan that the host has to answer. The host passes a null `chart` until then.
  const awaitsHost = useRef(false);
  // The host gave its answer. If it drew no new range, the x axis goes back. The effect runs after each render:
  // the host can give its answer in the render of the request, and then `chart` is never null.
  useEffect(() => {
    if (chart && awaitsHost.current) {
      awaitsHost.current = false;
      showAxisRange(chart, range, timeZone, plotWidth);
    }
  });

  useEffect(() => {
    if (!chart) {
      return;
    }
    const zr = chart.getZr();
    let endDrag: (() => void) | undefined;

    const showRange = (shown: AbsoluteTimeRange) =>
      showAxisRange(chart, shown, latest.current.timeZone, latest.current.plotWidth);

    const onHover = (event: { offsetX: number; offsetY: number }) => {
      if (endDrag === undefined && isOnXAxisLabels(chart, event.offsetX, event.offsetY)) {
        zr.setCursorStyle('grab');
      }
    };

    const onDown = (event: { offsetX: number; offsetY: number; event?: Event }) => {
      if (endDrag !== undefined || !isOnXAxisLabels(chart, event.offsetX, event.offsetY)) {
        return;
      }
      const perPixel = msPerPixel(chart, event.offsetX);
      if (perPixel === null) {
        return;
      }
      // No text selection during the drag, as core.
      if (event.event instanceof Event) {
        event.event.preventDefault();
      }
      const { range: start, host } = latest.current;
      const rangeAt = (dragPixels: number) => panTimeRange(start, dragPixels, perPixel, host?.bounds);
      // The drag goes on outside the chart, as core, so the listeners are on the document and use `clientX`.
      const downClientX = event.event instanceof MouseEvent ? event.event.clientX : event.offsetX;
      zr.setCursorStyle('grabbing');

      const onMove = (e: MouseEvent) => {
        showRange(rangeAt(e.clientX - downClientX));
      };
      const onUp = (e: MouseEvent) => {
        const dragPixels = e.clientX - downClientX;
        endDrag?.();
        const current = latest.current.range;
        // A host that drew a new range during the drag keeps that range.
        if (host && current !== start) {
          showRange(current);
        } else if (Math.abs(dragPixels) >= MIN_PAN_DISTANCE) {
          awaitsHost.current = host !== undefined && host.bounds === undefined;
          latest.current.onChangeTimeRange(rangeAt(dragPixels));
        } else {
          showRange(start);
        }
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

    zr.on('mousemove', onHover);
    zr.on('mousedown', onDown);
    return () => {
      endDrag?.();
      // A disposed chart has no listeners (see `useBrushTimeZoom`).
      if (!chart.isDisposed()) {
        zr.off('mousemove', onHover);
        zr.off('mousedown', onDown);
      }
    };
  }, [chart]);
}
