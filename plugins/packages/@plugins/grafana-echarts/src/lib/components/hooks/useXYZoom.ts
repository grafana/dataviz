import type { YAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { type AxisLimits, type XYZoom } from 'lib/echarts/axes/types';
import { type ChartContext } from 'lib/echarts/charts/types';
import { type EChartsType } from 'lib/echarts/echarts';
import { getPlotRect, isInPlotArea } from 'lib/echarts/plotArea';
import { type BrushEndEvent, CLEAR_TIME_BRUSH_ACTION, isFiniteNumberPair } from 'lib/echarts/timeBrush';
import { type RefObject, useEffect, useState } from 'react';

/**
 * Zoom of a chart with a number x axis, as core XY chart (`drag: { setScale: true }`): a drag on the plot zooms the
 * x axis and each y axis to the dragged rectangle, and a double click on the plot shows the full range again. A side
 * of the rectangle with no length keeps the range of its axis. A `null` chart binds no listener.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/xychart/scatter.ts
 *
 * Returns the limits for `buildOption`. The zoom is for one `chartContext`, so new data or a new option shows the
 * full range, as core. `yAxesRef` has the y axes that the chart draws (`useChartOption`).
 * https://echarts.apache.org/en/api.html#events.brushEnd
 */
export function useXYZoom(
  chart: EChartsType | null,
  chartContext: ChartContext,
  yAxesRef: RefObject<YAXisOption[]>
): XYZoom | undefined {
  const [state, setState] = useState<{ chartContext: ChartContext; zoom: XYZoom }>();

  useEffect(() => {
    if (!chart) {
      return;
    }
    const zr = chart.getZr();
    const onBrushEnd = (event: BrushEndEvent) => {
      const area = event.areas[0];
      const plot = getPlotRect(chart);
      chart.dispatchAction(CLEAR_TIME_BRUSH_ACTION);
      if (area?.brushType !== 'rect' || !plot) {
        return;
      }
      const limitsOf = (axis: { xAxisIndex: number } | { yAxisIndex: number }, side: unknown, full: number[]) => {
        const pixels = isFiniteNumberPair(side) && side[0] !== side[1] ? side : full;
        const values = pixels.map((px) => Number(chart.convertFromPixel(axis, px)));
        return { min: Math.min(...values), max: Math.max(...values) } satisfies AxisLimits;
      };
      setState({
        chartContext,
        zoom: {
          x: limitsOf({ xAxisIndex: 0 }, area.range?.[0], [plot.x, plot.x + plot.width]),
          y: yAxesRef.current.map((_, yAxisIndex) =>
            limitsOf({ yAxisIndex }, area.range?.[1], [plot.y, plot.y + plot.height])
          ),
        },
      });
    };
    const onDoubleClick = (event: { offsetX: number; offsetY: number }) => {
      if (isInPlotArea(chart, event.offsetX, event.offsetY)) {
        setState(undefined);
      }
    };

    // The ECharts types have no `brushEnd` event (see `useBrushTimeZoom`).
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    chart.on('brushEnd', onBrushEnd as (...args: unknown[]) => void);
    zr.on('dblclick', onDoubleClick);
    return () => {
      // A disposed chart has no listeners (see `useBrushTimeZoom`).
      if (!chart.isDisposed()) {
        chart.off('brushEnd', onBrushEnd);
        zr.off('dblclick', onDoubleClick);
      }
    };
  }, [chart, chartContext, yAxesRef]);

  return state?.chartContext === chartContext ? state.zoom : undefined;
}
