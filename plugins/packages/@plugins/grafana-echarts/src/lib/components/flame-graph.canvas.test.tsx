import { type DataFrame, FieldColorModeId, FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';
import { type PanelOptions } from 'types';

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

const renderFlameGraph = (frame: DataFrame, labelOptions: Partial<PanelOptions> = {}) => {
  const options = { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false }, ...labelOptions };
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

  it.each([
    ['Full', 'Left', { flameGraphSymbolLabel: 'full', flameGraphTextAlign: 'left' }],
    ['Full', 'Right', { flameGraphSymbolLabel: 'full', flameGraphTextAlign: 'right' }],
    ['Name', 'Left', { flameGraphSymbolLabel: 'name', flameGraphTextAlign: 'left' }],
    ['Name', 'Right', { flameGraphSymbolLabel: 'name', flameGraphTextAlign: 'right' }],
  ] as const)('long Go and Java symbols: Symbol label %s, Text align %s', async (_label, _align, options) => {
    const { defaultEvents, seriesEvents } = await renderFlameGraph(
      profile([
        [0, 100, 'total'],
        [1, 52, 'github.com/grafana/mimir/pkg/storegateway.(*BucketStore).Series'],
        [2, 35, 'encoding/json.(*structEncoder).(encoding/json.encode)-fm'],
        [2, 17, 'github.com/cespare/xxhash/v2.Sum64'],
        [1, 48, 'java/util/concurrent/ThreadPoolExecutor$Worker.run'],
        [2, 38, 'org/springframework/web/servlet/DispatcherServlet.doDispatch'],
        [3, 12, 'java/util/concurrent/locks/LockSupport.park'],
      ]),
      options
    );
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
