import { type DataFrame, DataFrameType, FieldType, toDataFrame } from '@grafana/data';
import { HEATMAP_LARGE_THRESHOLD } from 'lib/echarts/options/constants';
import { readCanvasLayer } from 'test/canvas';
import { cellRects, renderHeatmap } from 'test/heatmapCanvas';
import { defaultTimeRange } from 'test/panel';
import { dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

// The large mode of the binned heatmap (`getLargeBinnedHeatmapSeries`): from `HEATMAP_LARGE_THRESHOLD` cells,
// the cells of one color are one path. The frame has exactly that count of cells, over the full time range.
const [COLUMNS, ROWS] = [60, 50];
const START = defaultTimeRange.from.valueOf();
const STEP = (defaultTimeRange.to.valueOf() - START) / COLUMNS;
/** Seven values, so the color scale has seven colors and many cells have the color of an adjacent cell. */
const countOf = (column: number, row: number) => ((column * 3 + row * 5) % 7) + 1;

/** Dense heatmap-cells. `skip` removes one cell, which puts the frame below the threshold. */
const cellsFrame = (skip?: number): DataFrame => {
  const cells = Array.from({ length: COLUMNS * ROWS }, (_, index) => ({
    column: Math.floor(index / ROWS),
    row: index % ROWS,
  })).filter((_, index) => index !== skip);
  return toDataFrame({
    meta: { type: DataFrameType.HeatmapCells },
    fields: [
      { name: 'xMin', type: FieldType.time, values: cells.map(({ column }) => START + column * STEP) },
      { name: 'yMin', type: FieldType.number, values: cells.map(({ row }) => row) },
      { name: 'Count', type: FieldType.number, values: cells.map(({ column, row }) => countOf(column, row)) },
    ],
  });
};

describe('binned heatmap in large mode', () => {
  it('has a frame at the threshold', () => {
    expect(COLUMNS * ROWS).toBe(HEATMAP_LARGE_THRESHOLD);
  });

  it('draws each cell as the per-cell mode does, with one fill for each color', async () => {
    const large = (await renderHeatmap([cellsFrame()])).seriesEvents;
    const perCell = (await renderHeatmap([cellsFrame(1234)])).seriesEvents;
    // Columns are more than 1 px apart, and the two modes give one position to 0.001 px.
    const byPosition = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.abs(a.x - b.x) > 0.01 ? a.x - b.x : a.y - b.y;
    const largeCells = cellRects(large).sort(byPosition);
    const perCellCells = cellRects(perCell).sort(byPosition);

    expect(perCellCells).toHaveLength(HEATMAP_LARGE_THRESHOLD - 1);
    expect(largeCells).toHaveLength(HEATMAP_LARGE_THRESHOLD);
    // The large frame has one more cell. Each other cell has the rect and the color of the per-cell mode.
    let extra = 0;
    perCellCells.forEach((cell, index) => {
      if (extra === 0 && byPosition(largeCells[index], cell) !== 0 && Math.abs(largeCells[index].y - cell.y) > 0.01) {
        extra = 1;
      }
      const largeCell = largeCells[index + extra];
      expect(largeCell.fillStyle).toBe(cell.fillStyle);
      expect(largeCell.x).toBeCloseTo(cell.x, 3);
      expect(largeCell.y).toBeCloseTo(cell.y, 3);
      expect(largeCell.width).toBeCloseTo(cell.width, 3);
      expect(largeCell.height).toBeCloseTo(cell.height, 3);
    });

    const fills = (events: typeof large) => events.filter((event) => event.type === 'fill').length;
    expect(fills(perCell)).toBe(HEATMAP_LARGE_THRESHOLD - 1);
    expect(fills(large)).toBe(7);
  });

  it('draws no more than 256 colors when each cell has a different value', async () => {
    const frame = cellsFrame();
    frame.fields[2].values = frame.fields[2].values.map((_, index) => index);
    const events = (await renderHeatmap([frame])).seriesEvents;

    expect(cellRects(events)).toHaveLength(HEATMAP_LARGE_THRESHOLD);
    const fills = events.filter((event) => event.type === 'fill').length;
    expect(fills).toBeGreaterThan(200);
    expect(fills).toBeLessThanOrEqual(256);
  });

  it('does not paint the cells again on a hover', async () => {
    const chart = await renderTooltipPanel({ frames: [cellsFrame()], seriesType: 'heatmap', family: 'heatmap' });
    // The cells and the axes are on the canvas layer -1. The axis pointer and the color scale, which change on
    // a hover, are on the default layer.
    const cellRectsDrawn = () =>
      readCanvasLayer(chart.getDom(), 'canvas[data-zr-dom-id^="zr_-1"]').filter((event) => event.type === 'rect')
        .length;
    const drawn = cellRectsDrawn();
    expect(drawn).toBeGreaterThanOrEqual(HEATMAP_LARGE_THRESHOLD);

    for (const center of [
      [START + 10.5 * STEP, 7.5],
      [START + 30.5 * STEP, 20.5],
    ]) {
      const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, center);
      await dispatch(chart, 'mousemove', x, y);
      expect(tooltipText()).not.toBe('');
    }
    expect(cellRectsDrawn()).toBe(drawn);
  });

  it('shows the tooltip of the cell below the pointer', async () => {
    const chart = await renderTooltipPanel({ frames: [cellsFrame()], seriesType: 'heatmap', family: 'heatmap' });
    // The first two cells have one value, so they are in one path: the pointer moves in one element.
    const cells = [
      [10, 7],
      [17, 7],
      [40, 33],
    ];
    expect(countOf(10, 7)).toBe(countOf(17, 7));
    for (const [column, row] of cells) {
      const center = [START + (column + 0.5) * STEP, row + 0.5];
      const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, center);
      await dispatch(chart, 'mousemove', x, y);
      expect(tooltipText()).toContain(`Count${countOf(column, row)}Bucket${row}-${row + 1}`);
    }
  });
});
