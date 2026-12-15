import { FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent, height, width } from 'test/panel';

// Canvas baseline of "Disconnect values" (`custom.insertNulls`) on a cartesian line series with one
// gap. The claims are in `insert-nulls.integration.test.tsx`.

// 20 minutes between rows, and one gap of 80 minutes. The data has no null.
const STEP = 20 * 60_000;
const steps = [0, 1, 2, 6, 7, 8];

describe('cartesian Disconnect values', () => {
  it('breaks the line at the 80 min gap with a 30 min threshold', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: steps.map((step) => 1783137094497 + step * STEP) },
        {
          name: 'cpu',
          type: FieldType.number,
          values: [10, 30, 20, 40, 30, 10],
          config: { custom: { insertNulls: 30 * 60_000 } },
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
