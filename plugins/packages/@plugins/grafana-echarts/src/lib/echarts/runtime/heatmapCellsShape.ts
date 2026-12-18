import type * as core from 'echarts/core';
import { type HeatmapCellRects } from 'lib/echarts/options/largeBinnedHeatmap';

export const HEATMAP_CELLS_SHAPE = 'heatmapCells';

function isCellRects(value: unknown): value is HeatmapCellRects {
  return (
    typeof value === 'object' &&
    value !== null &&
    'rects' in value &&
    value.rects instanceof Float32Array &&
    'hit' in value
  );
}

/** The cells of a shape. `shape` is not typed: ECharts does not keep the type of a registered shape. */
function cellsOf(shape: unknown): HeatmapCellRects | undefined {
  const cells: unknown = typeof shape === 'object' && shape !== null && 'cells' in shape ? shape.cells : undefined;
  return isCellRects(cells) ? cells : undefined;
}

/**
 * Register the shape that draws the cells of one color of a large binned heatmap as one path
 * (`getLargeBinnedHeatmapSeries`). One path for many rects draws with one fill.
 * https://echarts.apache.org/en/api.html#echarts.graphic.registerShape
 */
export function registerHeatmapCellsShape(graphic: typeof core.graphic): void {
  const CellsPath = graphic.extendShape({
    type: HEATMAP_CELLS_SHAPE,
    shape: { cells: null },
    buildPath(ctx, shape: unknown) {
      const cells = cellsOf(shape);
      const rects = cells?.rects ?? [];
      for (let at = 0; at < rects.length; at += 4) {
        if (rects[at + 2] > 0 && !cells?.hidden?.[at / 4]) {
          ctx.rect(rects[at], rects[at + 1], rects[at + 2], rects[at + 3]);
        }
      }
    },
  });

  class HeatmapCells extends CellsPath {
    /**
     * The hit test of the pointer. It also records which cell the pointer is on, for the tooltip. The test of
     * zrender examines each line of the path, which is slower and does not give the cell.
     */
    contain(x: number, y: number): boolean {
      const cells: unknown = this.shape.cells;
      if (!isCellRects(cells)) {
        return false;
      }
      const [localX, localY] = this.transformCoordToLocal(x, y);
      const { rects } = cells;
      // From the last rect, which is on top.
      for (let at = rects.length - 4; at >= 0; at -= 4) {
        if (
          localX >= rects[at] &&
          localX <= rects[at] + rects[at + 2] &&
          localY >= rects[at + 1] &&
          localY <= rects[at + 1] + rects[at + 3] &&
          rects[at + 2] > 0
        ) {
          cells.hit = at / 4;
          return true;
        }
      }
      return false;
    }
  }

  graphic.registerShape(HEATMAP_CELLS_SHAPE, HeatmapCells);
}
