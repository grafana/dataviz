import { type DataFrame, FieldColorModeId, FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';

// Baselines of a treemap and a sunburst for each by-series color scheme (#197).
// The test helper pins palette-classic on a field without a color, so the scheme
// goes on the value field itself.
const frameWith = (mode: FieldColorModeId, fixedColor?: string) =>
  toDataFrame({
    fields: [
      { name: 'category', type: FieldType.string, values: ['Sales', 'Admin', 'IT'] },
      { name: 'value', type: FieldType.number, values: [43, 10, 30], config: { color: { mode, fixedColor } } },
    ],
  });

const schemes: Array<[string, FieldColorModeId, string | undefined]> = [
  ['Single color', FieldColorModeId.Fixed, 'dark-red'],
  ['Shades', FieldColorModeId.Shades, 'green'],
  ['Gradient', FieldColorModeId.Gradient, 'blue'],
  ['Color blind safe', FieldColorModeId.PaletteColorblind, undefined],
  ['Classic palette (by name)', FieldColorModeId.PaletteClassicByName, undefined],
];

// Baselines of a flame graph (#709). The classic palette, the default, gives each package the color of core Flame
// graph. A diff profile shows the change of each frame. The rows are the diff profile of the Hierarchy dashboard.
const PROFILE_COLUMNS = ['level', 'value', 'self', 'label', 'valueRight', 'selfRight'];
const PROFILE_ROWS = [
  [0, 1000, 0, 'total', 1000, 0],
  [1, 400, 100, 'net/http.(*conn).serve', 200, 100],
  [2, 300, 300, 'encoding/json.Marshal', 100, 100],
  [1, 300, 100, 'runtime.mcall', 300, 50],
  [2, 200, 200, 'runtime.schedule', 250, 250],
  [1, 300, 300, 'main.handler', 500, 300],
  [2, 0, 0, 'main.newFeature', 200, 200],
];

/** The profile with its first `columns` columns. Six columns make a diff profile. */
const profileWith = (columns: number) =>
  toDataFrame({
    meta: { preferredVisualisationType: 'flamegraph' },
    fields: PROFILE_COLUMNS.slice(0, columns).map((name, index) => ({
      name,
      type: name === 'label' ? FieldType.string : FieldType.number,
      values: PROFILE_ROWS.map((row) => row[index]),
    })),
  });

const renderScheme = async (seriesType: 'treemap' | 'sunburst' | 'flamegraph', frame: DataFrame) => {
  const { container } = render(
    getComponent(
      [frame],
      seriesType,
      { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false } },
      undefined,
      undefined,
      'hierarchy'
    )
  );
  return getSeriesCanvasEvents(container);
};

describe('hierarchy color scheme canvas renders', () => {
  describe.each(['treemap', 'sunburst'] as const)('%s', (seriesType) => {
    it.each(schemes)('%s', async (_name, mode, fixedColor) => {
      const { defaultEvents, seriesEvents } = await renderScheme(seriesType, frameWith(mode, fixedColor));
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });
  });

  describe('flamegraph', () => {
    it.each([
      ['Classic palette (by package)', 4],
      ['Diff profile', 6],
    ])('%s', async (_name, columns) => {
      const { defaultEvents, seriesEvents } = await renderScheme('flamegraph', profileWith(columns));
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });
  });
});
