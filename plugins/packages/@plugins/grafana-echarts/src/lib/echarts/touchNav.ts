import { type AbsoluteTimeRange } from '@grafana/data';
import { graphic } from 'echarts/core';
import { type EChartsType } from 'lib/echarts/echarts';
import { nearestIndex, type SeriesPoints } from 'lib/echarts/tooltip/proximity';

// Touch navigation of a pinned tooltip (spike). A drag along the axis that the data index follows
// (x for time series and vertical bars, y for horizontal bars) moves the pin along the pinned series.
// A drag across that axis moves the pin to the next series at the same point, in the order the
// series are drawn on screen (the next line above or below, the next field of a bar stack).

/** A canvas pixel `[x, y]`. */
export type Px = [number, number];

/** One drawn item. */
export interface NavTarget {
  seriesIndex: number;
  dataIndex: number;
}

/** The drawn items of the chart, in canvas pixels. */
export interface NavGrid {
  seriesCount: number;
  /** The number of data items of the series. */
  count: (seriesIndex: number) => number;
  /** The pixel of the item, or `null` for a gap, a hidden series, or an item that is not drawn. */
  pixel: (target: NavTarget) => Px | null;
  /** The pixel axis that the data index follows: 0 is x, 1 is y. */
  along: 0 | 1;
  /** A fast `nearestAlong` for sorted points, which a grid can give. */
  nearest?: (seriesIndex: number, alongPx: number) => NavTarget | null;
}

/** A series point further than this from the pin on the `along` axis is not at the same point. */
const SAME_POINT_PX = 30;
/** How far `nearest` looks past a gap (a null value) for a drawn point. */
const GAP_SEARCH = 64;

/** The item of the series whose `along` pixel is nearest to `alongPx`. */
export function nearestAlong(grid: NavGrid, seriesIndex: number, alongPx: number): NavTarget | null {
  if (grid.nearest) {
    return grid.nearest(seriesIndex, alongPx);
  }
  // A linear scan, for the bar layout: a few bars per series.
  let best: NavTarget | null = null;
  let bestDistance = Infinity;
  for (let dataIndex = 0; dataIndex < grid.count(seriesIndex); dataIndex++) {
    const p = grid.pixel({ seriesIndex, dataIndex });
    const distance = p == null ? Infinity : Math.abs(p[grid.along] - alongPx);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { seriesIndex, dataIndex };
    }
  }
  return best;
}

/**
 * The item of the next series at the same point as `from`, one step in the pixel direction `dir`
 * across the `along` axis (`1` is down or right). Series with equal pixels keep the series order,
 * so each one can be reached. `null` when `from` is the last one in that direction.
 */
export function stepAcross(grid: NavGrid, from: NavTarget, dir: 1 | -1): NavTarget | null {
  const origin = grid.pixel(from);
  if (origin == null) {
    return null;
  }
  const cross = grid.along === 0 ? 1 : 0;
  const candidates: Array<NavTarget & { at: number }> = [];
  for (let seriesIndex = 0; seriesIndex < grid.seriesCount; seriesIndex++) {
    const item = seriesIndex === from.seriesIndex ? from : nearestAlong(grid, seriesIndex, origin[grid.along]);
    const p = item && grid.pixel(item);
    if (item && p && Math.abs(p[grid.along] - origin[grid.along]) <= SAME_POINT_PX) {
      candidates.push({ ...item, at: p[cross] });
    }
  }
  candidates.sort((a, b) => a.at - b.at || a.seriesIndex - b.seriesIndex);
  const index = candidates.findIndex((c) => c.seriesIndex === from.seriesIndex);
  const next = candidates[index + dir];
  return next ? { seriesIndex: next.seriesIndex, dataIndex: next.dataIndex } : null;
}

/**
 * The time range after a pinch, which zooms in when the fingers move apart and out when they move
 * together. The time under the first midpoint (`anchorMs`) stays under the midpoint, which can move
 * `shiftPx` on the x axis, so a two-finger drag also pans. `scale` is the finger distance now divided
 * by the finger distance at the start.
 */
export function pinchTimeRange(
  range: AbsoluteTimeRange,
  anchorMs: number,
  msPerPx: number,
  scale: number,
  shiftPx: number
): AbsoluteTimeRange {
  const zoomedMsPerPx = msPerPx / scale;
  const at = (t: number) => Math.round(anchorMs + ((t - anchorMs) / msPerPx - shiftPx) * zoomedMsPerPx);
  return { from: at(range.from), to: at(range.to) };
}

// ECharts' model is not part of the public typings. These are the only parts the grid reads.
interface ItemData {
  count: () => number;
  getItemLayout: (i: number) => unknown;
  getLayout: (key: string) => unknown;
}
interface SeriesModelLike {
  getData: () => ItemData;
}
interface ModelLike {
  getSeriesByIndex: (i: number) => SeriesModelLike | undefined;
  isSeriesFiltered: (s: SeriesModelLike) => boolean;
  getComponent: (
    type: string,
    index: number
  ) => { coordinateSystem?: { getRect?: () => Rect }; get?: (key: string) => unknown } | undefined;
  getSeriesCount: () => number;
}

/** A canvas rectangle. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function readModel(chart: EChartsType): ModelLike {
  // `getModel` is private in the ECharts typings.
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  return (chart as unknown as { getModel: () => ModelLike }).getModel();
}

/** The plot area of the first grid, or `null` for a chart with no grid. */
export function readGridRect(chart: EChartsType): Rect | null {
  const rect = readModel(chart).getComponent('grid', 0)?.coordinateSystem?.getRect?.();
  return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
}

/** One line of the crosshair during a drag. */
export interface DragLine {
  move: (px: Px) => void;
  clear: () => void;
}

/**
 * Show one line of the crosshair, the line that moves with a drag (`vertical` for a horizontal drag). It hides the
 * ECharts crosshair (an `updateAxisPointer` leave) and draws the line in the crosshair style with ZRender, so it
 * costs no `setOption`, which draws every series again. `clear` removes the line; the next `updateAxisPointer`
 * shows the ECharts crosshair again.
 * https://echarts.apache.org/en/api.html#action.axisPointer.updateAxisPointer
 */
export function drawDragLine(chart: EChartsType, line: 'vertical' | 'horizontal', style: { stroke: string }): DragLine {
  const zr = chart.getZr();
  const el = new graphic.Line({
    shape: { x1: 0, y1: 0, x2: 0, y2: 0 },
    style: { stroke: style.stroke, lineWidth: 1, lineDash: [4, 4] },
    silent: true,
    z: 10000,
  });
  zr.add(el);
  return {
    move: ([x, y]) => {
      const grid = readGridRect(chart);
      if (!grid) {
        return;
      }
      chart.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' });
      el.setShape(
        line === 'vertical'
          ? { x1: x, y1: grid.y, x2: x, y2: grid.y + grid.height }
          : { x1: grid.x, y1: y, x2: grid.x + grid.width, y2: y }
      );
    },
    clear: () => {
      if (!chart.isDisposed()) {
        zr.remove(el);
      }
    },
  };
}

/**
 * Draw a rectangle over the chart, for the touch feedback, and give the function that removes it.
 * ZRender draws it in the same canvas, over the series, and it takes no events.
 * https://echarts.apache.org/en/api.html#echarts.graphic
 */
export function drawOverlay(chart: EChartsType, rect: Rect, style: { stroke: string; fill?: string }): () => void {
  const el = new graphic.Rect({
    shape: { ...rect, r: 4 },
    style: { stroke: style.stroke, fill: style.fill ?? 'transparent', lineWidth: 2 },
    silent: true,
    z: 10000,
  });
  const zr = chart.getZr();
  zr.add(el);
  return () => {
    if (!chart.isDisposed()) {
      zr.remove(el);
    }
  };
}

/** The pixel of a line, scatter or bar item, from the layout that ECharts drew. */
function layoutPixel(data: ItemData, dataIndex: number): Px | null {
  const layout = data.getItemLayout(dataIndex);
  if (Array.isArray(layout) && Number.isFinite(layout[0]) && Number.isFinite(layout[1])) {
    return [layout[0], layout[1]];
  }
  // A bar is its rectangle.
  if (
    layout != null &&
    typeof layout === 'object' &&
    'x' in layout &&
    'y' in layout &&
    'width' in layout &&
    'height' in layout &&
    typeof layout.x === 'number' &&
    typeof layout.y === 'number' &&
    typeof layout.width === 'number' &&
    typeof layout.height === 'number'
  ) {
    return [layout.x + layout.width / 2, layout.y + layout.height / 2];
  }
  // A line with many points stores all of them in one typed array (`echarts/lib/layout/points`).
  const points = data.getLayout('points');
  const range = data.getLayout('pointsRange');
  const start =
    range != null && typeof range === 'object' && 'start' in range && typeof range.start === 'number' ? range.start : 0;
  if (points instanceof Float32Array) {
    const i = (dataIndex - start) * 2;
    const p: Px = [points[i], points[i + 1]];
    return Number.isFinite(p[0]) && Number.isFinite(p[1]) ? p : null;
  }
  return null;
}

/**
 * The grid of a drawn cartesian chart.
 * shortcut: reads ECharts' private model (`getModel`), which can change in a minor release;
 * before the implementation, read the pixels from the chart module's own points with `convertToPixel`.
 */
export function readNavGrid(chart: EChartsType, points?: SeriesPoints[]): NavGrid {
  const model = readModel(chart);
  if (points != null && points.length > 0) {
    // The tooltip's own points (`getHoverPoints`), so a data index is the same row as in the tooltip. ECharts'
    // layout has the rows after sampling (LTTB), which are not the rows of the frame.
    // https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
    const shown = (i: number) => {
      const s = model.getSeriesByIndex(i);
      return s != null && !model.isSeriesFiltered(s);
    };
    const drawn = (i: number, dataIndex: number) => {
      const y = points[i].y[dataIndex];
      return y != null && Number.isFinite(y);
    };
    return {
      seriesCount: points.length,
      count: (i) => (shown(i) ? points[i].x.length : 0),
      pixel: ({ seriesIndex, dataIndex }) => {
        if (!points[seriesIndex] || !drawn(seriesIndex, dataIndex) || !shown(seriesIndex)) {
          return null;
        }
        const p: unknown = chart.convertToPixel({ seriesIndex }, [
          points[seriesIndex].x[dataIndex],
          points[seriesIndex].y[dataIndex],
        ]);
        return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [p[0], p[1]] : null;
      },
      along: 0,
      // The x values are sorted, so a binary search finds the time under the pixel, and a gap looks to its sides.
      // https://echarts.apache.org/en/api.html#echartsInstance.convertFromPixel
      nearest: (seriesIndex, alongPx) => {
        const v: unknown = chart.convertFromPixel({ seriesIndex }, [alongPx, 0]);
        const x: unknown = Array.isArray(v) ? v[0] : undefined;
        if (!points[seriesIndex] || !shown(seriesIndex) || typeof x !== 'number') {
          return null;
        }
        const i = nearestIndex(points[seriesIndex].x, x);
        for (let d = 0; i >= 0 && d <= GAP_SEARCH; d++) {
          for (const dataIndex of [i - d, i + d]) {
            if (dataIndex >= 0 && dataIndex < points[seriesIndex].x.length && drawn(seriesIndex, dataIndex)) {
              return { seriesIndex, dataIndex };
            }
          }
        }
        return null;
      },
    };
  }
  // The model, not `getOption`, which copies the data of every series.
  const categoryY = model.getComponent('yAxis', 0)?.get?.('type') === 'category';
  const series = (i: number) => {
    const s = model.getSeriesByIndex(i);
    return s && !model.isSeriesFiltered(s) ? s.getData() : null;
  };
  return {
    seriesCount: model.getSeriesCount(),
    count: (i) => series(i)?.count() ?? 0,
    pixel: ({ seriesIndex, dataIndex }) => {
      const data = series(seriesIndex);
      return data ? layoutPixel(data, dataIndex) : null;
    },
    // Horizontal bars put the categories on the y axis.
    along: categoryY ? 1 : 0,
  };
}
