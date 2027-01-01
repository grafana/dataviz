import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { type ChartType, HIERARCHY_OPTION_BASELINES } from 'test/hierarchyOptionBaselines';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';

// The baselines of the options that no other hierarchy suite draws, as `test/hierarchyOptionBaselines.ts` lists them.
// `test/hierarchyOptionCoverage.test.ts` fails for an option without an entry there.
const baselines = Object.entries(HIERARCHY_OPTION_BASELINES).flatMap(([option, types]) =>
  Object.entries(types).flatMap(([type, entry]) =>
    'baseline' in entry ? [[`${option} (${type})`, type as ChartType, entry.baseline] as const] : []
  )
);

describe('hierarchy option baselines', () => {
  it.each(baselines)('%s', async (_name, type, { frame, options }) => {
    const { container } = render(
      getComponent(
        [frame],
        type,
        { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false }, ...options },
        undefined,
        undefined,
        'hierarchy'
      )
    );
    const { defaultEvents, seriesEvents } = await getSeriesCanvasEvents(container);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
