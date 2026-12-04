import { init } from 'lib/echarts/echarts';
import { drawDragLine, nearestAlong, readGridRect, readNavGrid, stepAcross } from './touchNav';

const mount = (option: object) => {
  const chart = init(document.createElement('div'), null, { width: 400, height: 300 });
  chart.setOption({ animation: false, grid: { left: 40, right: 10, top: 10, bottom: 30 }, ...option });
  return chart;
};

describe('readNavGrid on a drawn chart', () => {
  it('reads the points of time series lines', () => {
    const t0 = 1_700_000_000_000;
    const line = (values: number[]) => ({ type: 'line', data: values.map((v, i) => [t0 + i * 60_000, v]) });
    const chart = mount({
      xAxis: { type: 'time' },
      yAxis: { type: 'value' },
      series: [line([1, 2, 3, 4]), line([5, 6, 7, 8]), line([3, 3, 3, 3])],
    });
    const grid = readNavGrid(chart);
    expect(grid.along).toBe(0);
    const p0 = grid.pixel({ seriesIndex: 0, dataIndex: 0 });
    const p1 = grid.pixel({ seriesIndex: 0, dataIndex: 1 });
    expect(p0).not.toBeNull();
    expect(p1![0]).toBeGreaterThan(p0![0]);
    expect(nearestAlong(grid, 0, p1![0] + 2)).toEqual({ seriesIndex: 0, dataIndex: 1 });
    // Up from series 0 (value 2) is series 2 (3), then series 1 (6); back down is series 2.
    const up = stepAcross(grid, { seriesIndex: 0, dataIndex: 1 }, -1);
    expect(up).toEqual({ seriesIndex: 2, dataIndex: 1 });
    expect(stepAcross(grid, up!, -1)).toEqual({ seriesIndex: 1, dataIndex: 1 });
    expect(stepAcross(grid, { seriesIndex: 1, dataIndex: 1 }, 1)).toEqual({ seriesIndex: 2, dataIndex: 1 });
    expect(readGridRect(chart)).toMatchObject({ x: 40, y: 10, height: 260 });
    // From the tooltip's points, the data index is the row of the frame.
    const fromPoints = readNavGrid(chart, [
      { x: [t0, t0 + 60_000], y: [1, 2] },
      { x: [t0, t0 + 60_000], y: [5, 6] },
    ]);
    // ECharts keeps line points in a Float32Array, so the two agree to about 4 decimals.
    const q1 = fromPoints.pixel({ seriesIndex: 0, dataIndex: 1 });
    expect(q1![0]).toBeCloseTo(p1![0], 3);
    expect(q1![1]).toBeCloseTo(p1![1], 3);
    expect(stepAcross(fromPoints, { seriesIndex: 0, dataIndex: 1 }, -1)).toEqual({ seriesIndex: 1, dataIndex: 1 });
    chart.dispose();
  });

  it('reads the bars of a stack, and steps between the stacked fields', () => {
    const chart = mount({
      xAxis: { type: 'category', data: ['a', 'b'] },
      yAxis: { type: 'value' },
      series: [
        { type: 'bar', stack: 's', data: [1, 2] },
        { type: 'bar', stack: 's', data: [3, 4] },
      ],
    });
    const grid = readNavGrid(chart);
    expect(stepAcross(grid, { seriesIndex: 0, dataIndex: 1 }, -1)).toEqual({ seriesIndex: 1, dataIndex: 1 });
    chart.dispose();
  });

  it('draws one crosshair line across the plot, and removes it', () => {
    const chart = mount({
      axisPointer: { show: true },
      xAxis: { type: 'time' },
      yAxis: { type: 'value' },
      series: [{ type: 'line', data: [[1_700_000_000_000, 1]] }],
    });
    const lines = () =>
      chart
        .getZr()
        .storage.getDisplayList(true)
        .filter((e) => e.z === 10000)
        .map((e) => ('shape' in e ? e.shape : null));
    const grid = readGridRect(chart)!;
    const line = drawDragLine(chart, 'vertical', { stroke: 'red' });
    line.move([100, 50]);
    expect(lines()).toEqual([expect.objectContaining({ x1: 100, x2: 100, y1: grid.y, y2: grid.y + grid.height })]);
    line.clear();
    expect(lines()).toEqual([]);
    chart.dispose();
  });

  it('finds the drawn point nearest the pixel by binary search, past a gap', () => {
    const t0 = 1_700_000_000_000;
    const chart = mount({
      xAxis: { type: 'time' },
      yAxis: { type: 'value' },
      series: [{ type: 'line', data: [0, 1, 2].map((i) => [t0 + i * 60_000, i]) }],
    });
    const grid = readNavGrid(chart, [{ x: [t0, t0 + 60_000, t0 + 120_000], y: [0, null, 2] }]);
    const middle = chart.convertToPixel({ seriesIndex: 0 }, [t0 + 60_000, 1]) as number[];
    // The point under the pixel is a gap, so the search gives a drawn neighbour.
    expect([0, 2]).toContain(nearestAlong(grid, 0, middle[0])?.dataIndex);
    chart.dispose();
  });

  it('follows y for horizontal bars', () => {
    const chart = mount({
      yAxis: { type: 'category', data: ['a', 'b', 'c'] },
      xAxis: { type: 'value' },
      series: [{ type: 'bar', data: [1, 2, 3] }],
    });
    const grid = readNavGrid(chart);
    expect(grid.along).toBe(1);
    const b = grid.pixel({ seriesIndex: 0, dataIndex: 1 });
    expect(nearestAlong(grid, 0, b![1])).toEqual({ seriesIndex: 0, dataIndex: 1 });
    chart.dispose();
  });
});
