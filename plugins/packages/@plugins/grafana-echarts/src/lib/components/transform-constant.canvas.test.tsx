import { FieldType, toDataFrame } from '@grafana/data';
import { GraphTransform } from '@grafana/schema';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent, height, width } from 'test/panel';

// Canvas baseline of core "Transform: Constant" (`custom.transform`, see `isConstant`) on a cartesian line
// series. The claims are in `transform-constant.integration.test.tsx`.

// Four rows in the middle hour of the 3 h test time range, so the data does not touch the plot edges.
const START = 1783137094497 + 60 * 60_000;

describe('cartesian Transform: Constant', () => {
  it('draws a dashed line across the plot at the first value of the field, next to a usual line', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [0, 1, 2, 3].map((i) => START + i * 15 * 60_000) },
        { name: 'cpu', type: FieldType.number, values: [3, 8, 4, 6] },
        {
          name: 'limit',
          type: FieldType.number,
          values: [5, 9, 2, 7],
          config: { custom: { transform: GraphTransform.Constant, lineStyle: { fill: 'dash', dash: [10, 10] } } },
        },
      ],
    });
    const { container } = render(
      getComponent([frame], 'line', { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false } })
    );
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
