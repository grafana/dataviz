import type GridModel from 'echarts/types/src/coord/cartesian/GridModel';
import type SingleAxisModel from 'echarts/types/src/coord/single/AxisModel';
import { type EChartsType } from 'lib/echarts/echarts';

interface PlotModelHost {
  getModel(): { getComponent(main: string): GridModel | SingleAxisModel | null };
}

/**
 * The horizontal position of the plot area in the chart, in pixels: the first cartesian grid, or the first single
 * axis (the stream family). `undefined` for a chart with no such area. ECharts gives the rectangle only in its
 * model, which has no public API.
 * https://github.com/apache/echarts/blob/master/src/coord/cartesian/Grid.ts
 */
export function getPlotSpan(chart: EChartsType): { x: number; width: number } | undefined {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the model of ECharts has no public type
  const model = (chart as unknown as PlotModelHost).getModel();
  return (model.getComponent('grid') ?? model.getComponent('singleAxis'))?.coordinateSystem?.getRect();
}

/**
 * True when `[x, y]` is in the plot area: the first cartesian grid, or the first single axis (the stream family).
 * The string finder `'singleAxis'` means `{ singleAxisIndex: 0 }`.
 * https://echarts.apache.org/en/api.html#echartsInstance.containPixel
 */
export function isInPlotArea(chart: EChartsType, x: number, y: number): boolean {
  if (chart.isDisposed()) {
    return false;
  }
  return chart.containPixel({ gridIndex: 0 }, [x, y]) || chart.containPixel('singleAxis', [x, y]);
}
