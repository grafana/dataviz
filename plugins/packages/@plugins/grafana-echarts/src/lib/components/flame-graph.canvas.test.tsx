import { type DataFrame, FieldColorModeId, FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';

// One color, so that these baselines show the layout only. hierarchy-color-schemes.canvas.test.tsx has the colors.
const color = { mode: FieldColorModeId.Fixed, fixedColor: 'green' };

const profile = (rows: Array<[level: number, value: number, label: string]>): DataFrame =>
  toDataFrame({
    meta: { preferredVisualisationType: 'flamegraph' },
    fields: [
      { name: 'level', type: FieldType.number, values: rows.map(([level]) => level) },
      { name: 'value', type: FieldType.number, values: rows.map(([, value]) => value), config: { color } },
      { name: 'label', type: FieldType.string, values: rows.map(([, , label]) => label) },
    ],
  });

const renderFlameGraph = (frame: DataFrame) => {
  const options = { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false } };
  const { container } = render(getComponent([frame], 'flamegraph', options, undefined, undefined, 'hierarchy'));
  return getSeriesCanvasEvents(container);
};

describe('flame graph canvas renders', () => {
  it('a small profile', async () => {
    const { defaultEvents, seriesEvents } = await renderFlameGraph(
      profile([
        [0, 100, 'total'],
        [1, 60, 'render'],
        [2, 40, 'draw'],
        [1, 30, 'io'],
      ])
    );
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  it('a profile that is deeper than the panel', async () => {
    const levels = 14;
    const { defaultEvents, seriesEvents } = await renderFlameGraph(
      profile(
        Array.from({ length: levels }, (_, level) => [level, 1e6 * 0.3 ** level, `pkg/stack.(*Frame).call${level}`])
      )
    );
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height: levels * 22 });
  });
});
