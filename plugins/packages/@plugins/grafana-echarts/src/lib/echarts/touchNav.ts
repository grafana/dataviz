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

/** The points that the series draw, from the chart module (`ChartModule.getNavPoints`). */
export interface NavPoints {
  /** One entry for each series, in series order. `x` is the time or the category index, in ascending order. */
  series: readonly SeriesPoints[];
  /** True for horizontal bars: the `x` of a point is on the y axis. */
  horizontal: boolean;
}

/** The drawn items of the chart, in canvas pixels. */
export interface NavGrid {
  seriesCount: number;
  /** The pixel of the item, or `null` for a gap or an item that is not drawn. */
  pixel: (target: NavTarget) => Px | null;
  /** The pixel axis that the data index follows: 0 is x, 1 is y. */
  along: 0 | 1;
  /** The drawn item of the series whose `along` pixel is nearest to `alongPx`. */
  nearest: (seriesIndex: number, alongPx: number) => NavTarget | null;
}

/** A series point further than this from the pin on the `along` axis is not at the same point. */
const SAME_POINT_PX = 30;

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
    const item = seriesIndex === from.seriesIndex ? from : grid.nearest(seriesIndex, origin[grid.along]);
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
 * by the finger distance at the start. With `bounds`, the range moves into `bounds` with the same width, and a
 * range wider than `bounds` is `bounds` (see `panTimeRange`).
 */
export function pinchTimeRange(
  range: AbsoluteTimeRange,
  anchorMs: number,
  msPerPx: number,
  scale: number,
  shiftPx: number,
  bounds?: AbsoluteTimeRange
): AbsoluteTimeRange {
  const zoomedMsPerPx = msPerPx / scale;
  const at = (t: number) => Math.round(anchorMs + ((t - anchorMs) / msPerPx - shiftPx) * zoomedMsPerPx);
  const from = at(range.from);
  const to = at(range.to);
  if (!bounds) {
    return { from, to };
  }
  const shift = Math.max(bounds.from - from, Math.min(bounds.to - to, 0));
  return { from: from + shift, to: Math.min(bounds.to, to + shift) };
}

/** A canvas rectangle. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The plot area of the first grid, to one pixel, or `null` when the center of the chart is not in a grid.
 * ECharts gives no rectangle of the grid, so a search from the center finds each edge with `containPixel`.
 * https://echarts.apache.org/en/api.html#echartsInstance.containPixel
 */
export function readGridRect(chart: EChartsType): Rect | null {
  const cx = chart.getWidth() / 2;
  const cy = chart.getHeight() / 2;
  const inGrid = (x: number, y: number) => chart.containPixel({ gridIndex: 0 }, [x, y]);
  if (!inGrid(cx, cy)) {
    return null;
  }
  // The last value in the grid between `inside` and `outside`.
  const edge = (inside: number, outside: number, contains: (v: number) => boolean) => {
    while (Math.abs(outside - inside) > 0.5) {
      const middle = (inside + outside) / 2;
      if (contains(middle)) {
        inside = middle;
      } else {
        outside = middle;
      }
    }
    return Math.round(inside);
  };
  const x = edge(cx, -1, (v) => inGrid(v, cy));
  const y = edge(cy, -1, (v) => inGrid(cx, v));
  const right = edge(cx, chart.getWidth() + 1, (v) => inGrid(v, cy));
  const bottom = edge(cy, chart.getHeight() + 1, (v) => inGrid(cx, v));
  return { x, y, width: right - x, height: bottom - y };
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
  // The plot area does not change during a drag.
  const grid = readGridRect(chart);
  return {
    move: ([x, y]) => {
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

/**
 * The grid of a drawn cartesian chart, from the points of the chart module. The points are the rows of the frame,
 * so a data index is the same row as in the tooltip. With no points, the grid has no items.
 * https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
 */
export function readNavGrid(chart: EChartsType, points?: NavPoints): NavGrid {
  const series = points?.series ?? [];
  // Horizontal bars put the categories on the y axis.
  const along = points?.horizontal ? 1 : 0;
  const drawn = (i: number, dataIndex: number) => {
    const y = series[i].y[dataIndex];
    return y != null && Number.isFinite(y);
  };
  return {
    seriesCount: series.length,
    pixel: ({ seriesIndex, dataIndex }) => {
      if (!series[seriesIndex] || !drawn(seriesIndex, dataIndex)) {
        return null;
      }
      const { x, y } = series[seriesIndex];
      const value = along === 0 ? [x[dataIndex], y[dataIndex]] : [y[dataIndex], x[dataIndex]];
      const p: unknown = chart.convertToPixel({ seriesIndex }, value);
      return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [p[0], p[1]] : null;
    },
    along,
    // The x values are sorted, so a binary search finds the value under the pixel, and a gap looks to its sides.
    // https://echarts.apache.org/en/api.html#echartsInstance.convertFromPixel
    nearest: (seriesIndex, alongPx) => {
      const v: unknown = chart.convertFromPixel({ seriesIndex }, along === 0 ? [alongPx, 0] : [0, alongPx]);
      const x: unknown = Array.isArray(v) ? v[along] : undefined;
      if (!series[seriesIndex] || typeof x !== 'number') {
        return null;
      }
      const xs = series[seriesIndex].x;
      const i = nearestIndex(xs, x);
      // The first drawn row from row `i` in one direction, or -1.
      const scan = (step: -1 | 1) => {
        for (let row = i; row >= 0 && row < xs.length; row += step) {
          if (drawn(seriesIndex, row)) {
            return row;
          }
        }
        return -1;
      };
      // The nearest row can be a gap of any length. Then the drawn rows on its two sides are the candidates, and
      // the one nearer on the axis wins. On a tie, the left one wins, as in the hover (`refineByX`).
      const left = scan(-1);
      const right = scan(1);
      if (left < 0 || right < 0) {
        const dataIndex = Math.max(left, right);
        return dataIndex < 0 ? null : { seriesIndex, dataIndex };
      }
      return { seriesIndex, dataIndex: x - xs[left] <= xs[right] - x ? left : right };
    },
  };
}
