import type TooltipModel from 'echarts/types/src/component/tooltip/TooltipModel';
import type { AxisBaseModel } from 'echarts/types/src/coord/AxisBaseModel';
import type GridModel from 'echarts/types/src/coord/cartesian/GridModel';
import type SingleAxisModel from 'echarts/types/src/coord/single/AxisModel';
import { type EChartsType } from 'lib/echarts/echarts';

interface PlotModelHost {
  getModel(): {
    getComponent(main: 'tooltip'): TooltipModel | null;
    getComponent(main: 'xAxis' | 'yAxis'): AxisBaseModel | null;
    getComponent(main: string): GridModel | SingleAxisModel | null;
    queryComponents(condition: { mainType: 'singleAxis' }): SingleAxisModel[];
  };
}

/** A rectangle in the chart, in pixels. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getModel(chart: EChartsType) {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the model of ECharts has no public type
  return (chart as unknown as PlotModelHost).getModel();
}

/**
 * The rectangle of the first cartesian grid, or `undefined` for a chart with no grid. With `singleAxis`, also the
 * rectangle of the first single axis (the stream family). ECharts gives the rectangle only in its model, which
 * has no public API.
 * https://github.com/apache/echarts/blob/master/src/coord/cartesian/Grid.ts
 */
export function getPlotRect(chart: EChartsType, singleAxis = false): Rect | undefined {
  if (chart.isDisposed()) {
    return undefined;
  }
  const model = getModel(chart);
  const component = model.getComponent('grid') ?? (singleAxis ? model.getComponent('singleAxis') : null);
  return component?.coordinateSystem?.getRect();
}

/**
 * The rectangle of each single axis, from the first row to the last row. `queryComponents` is in the model of ECharts,
 * which has no public API.
 * https://github.com/apache/echarts/blob/master/src/model/Global.ts
 */
export function getSingleAxisRects(chart: EChartsType): Rect[] {
  if (chart.isDisposed()) {
    return [];
  }
  return getModel(chart)
    .queryComponents({ mainType: 'singleAxis' })
    .flatMap((axis) => axis.coordinateSystem?.getRect() ?? []);
}

/** Rounds the edges and not the size, so the right edge and the bottom edge are at most half a pixel off. */
export function toWholePixels(rect: Rect): Rect {
  const x = Math.round(rect.x);
  const y = Math.round(rect.y);
  return { x, y, width: Math.round(rect.x + rect.width) - x, height: Math.round(rect.y + rect.height) - y };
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

export function plotValueAtPixel(chart: EChartsType, x: number, y: number): [number, number] | undefined {
  if (chart.isDisposed() || !chart.containPixel({ gridIndex: 0 }, [x, y])) {
    return undefined;
  }
  const value = chart.convertFromPixel({ gridIndex: 0 }, [x, y]);
  if (!Array.isArray(value) || !Number.isFinite(value[0]) || !Number.isFinite(value[1])) {
    return undefined;
  }
  return [value[0], value[1]];
}
