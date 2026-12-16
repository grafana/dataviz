import { FieldType, toDataFrame } from '@grafana/data';
import { GraphTransform } from '@grafana/schema';
import { render } from '@testing-library/react';
import { SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent } from 'test/panel';

// Core "Transform: Constant" (`custom.transform`, see `isConstant`) as drawn primitives: the series is
// one horizontal line at its first value, across the plot. No baselines.

// Four rows in the middle hour of the 3 h test time range, so the data does not touch the plot edges.
const START = 1783137094497 + 60 * 60_000;

const renderLines = async (transform?: GraphTransform) => {
  const frame = toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [0, 1, 2, 3].map((i) => START + i * 15 * 60_000) },
      { name: 'limit', type: FieldType.number, values: [5, 9, 2, 7], config: { custom: { transform } } },
    ],
  });
  const { container, unmount } = render(
    getComponent([frame], 'line', { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false } })
  );
  const { seriesEvents } = await getCanvasEvents(container);
  unmount();
  // The end points of each drawn line, in canvas pixels.
  return seriesEvents
    .filter((event) => event.type === 'moveTo' || event.type === 'lineTo')
    .map((event) => {
      const [, , , , tx = 0, ty = 0] = event.transform ?? [];
      return { x: Number(event.props.x) + tx, y: Number(event.props.y) + ty };
    });
};

describe('Transform: Constant', () => {
  it('draws one horizontal line that is wider than the data', async () => {
    const data = await renderLines();
    const constant = await renderLines(GraphTransform.Constant);

    // ECharts draws the mark line on the half pixel, so the line and the first point differ by 0.5 px.
    expect(new Set(constant.map((point) => Math.floor(point.y))).size).toBe(1);
    const width = (points: Array<{ x: number }>) =>
      Math.max(...points.map((point) => point.x)) - Math.min(...points.map((point) => point.x));
    expect(width(constant)).toBeGreaterThan(width(data));
  });
});
