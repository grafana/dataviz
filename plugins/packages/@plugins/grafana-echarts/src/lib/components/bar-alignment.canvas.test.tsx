import { FieldType, toDataFrame } from '@grafana/data';
import { BarAlignment } from '@grafana/schema';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent, height, width } from 'test/panel';

// Canvas baseline of the core "Bar alignment" of bar series on a time axis (#122): `before` ends at its time,
// `center` has its middle at its time, and `after` starts at its time. The bar width is 30% of the band. The
// claims are in `integration-tests/bars/style.integration.test.tsx`.

const START = 1783137094497;
const times = [1, 2, 3, 4].map((i) => START + i * 30 * 60_000);

describe('cartesian bar alignment', () => {
  it('draws the bars of Before, Center and After at each time', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: times },
        ...[
          { name: 'before', barAlignment: BarAlignment.Before, values: [6, 5, 8, 7] },
          { name: 'center', barAlignment: BarAlignment.Center, values: [3, 4, 2, 5] },
          { name: 'after', barAlignment: BarAlignment.After, values: [1, 3, 2, 4] },
        ].map(({ name, barAlignment, values }) => ({
          name,
          type: FieldType.number,
          values,
          config: { custom: { barAlignment } },
        })),
      ],
    });
    const { container } = render(
      getComponent([frame], 'bar', {
        barWidth: 30,
        editorMode: 'advanced',
        showValues: 'never',
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
      })
    );
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  // Core "Bar width factor" (#128): `narrow` is 20% of the band and `panel` is the panel width, 80%. The two have
  // their middle at their time.
  it('draws the bars of a field with a bar width factor at the center of each time', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: times },
        { name: 'narrow', type: FieldType.number, values: [6, 5, 8, 7], config: { custom: { barWidthFactor: 0.2 } } },
        { name: 'panel', type: FieldType.number, values: [3, 4, 2, 5] },
      ],
    });
    const { container } = render(
      getComponent([frame], 'bar', {
        barWidth: 80,
        editorMode: 'advanced',
        showValues: 'never',
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
      })
    );
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
