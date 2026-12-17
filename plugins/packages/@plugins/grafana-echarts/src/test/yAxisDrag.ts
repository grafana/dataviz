import { act } from '@testing-library/react';
import type { YAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { type EChartsType } from 'lib/echarts/echarts';
import { yAxisAt } from 'lib/echarts/timePan';
import { readGridRect } from 'lib/echarts/touchNav';

/** A point on the labels of y axis `yAxisIndex` of `chart`, at the middle of the height of the plot grid. */
export function yAxisLabelsPoint(chart: EChartsType, yAxisIndex = 0): { zrX: number; zrY: number } {
  const grid = readGridRect(chart);
  const zrY = grid ? grid.y + grid.height / 2 : 0;
  // `getOption` gives each axis with the keys that the panel set, which are the keys that `yAxisAt` reads.
  const axes = chart.getOption().yAxis as YAXisOption[];
  let zrX = chart.getWidth();
  while (zrX > 0 && yAxisAt(chart, axes, zrX, zrY) !== yAxisIndex) {
    zrX--;
  }
  expect(zrX).toBeGreaterThan(0);
  return { zrX, zrY };
}

/**
 * Drags the labels of y axis `yAxisIndex` of `chart` down by `dragPixels`. The press goes through the real ECharts
 * handler, and the drag through the document mouse events, as a user drag does (`useValueAxisPan`).
 * https://echarts.apache.org/en/api.html#echartsInstance.getZr
 */
export function dragYAxis(chart: EChartsType, dragPixels: number, yAxisIndex = 0) {
  const point = yAxisLabelsPoint(chart, yAxisIndex);
  act(() => {
    chart.getZr().handler.dispatch('mousedown', point);
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: point.zrY + dragPixels / 2 }));
    document.dispatchEvent(new MouseEvent('mouseup', { clientY: point.zrY + dragPixels }));
  });
}
