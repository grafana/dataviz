import { FieldType, toDataFrame } from '@grafana/data';
import { SortOrder } from '@grafana/schema';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';
import { type PanelOptions } from 'types';

// Baselines of the hierarchy options that set an ECharts series option: Labels
// (`label.formatter`), Sort (`sort`) and Levels shown (`leafDepth`).

// Requests for each service of each namespace. The rows are not in the order of the values, so
// the Sort option changes the chart. The unit shows in the Value label.
const table = () =>
  toDataFrame({
    fields: [
      { name: 'namespace', type: FieldType.string, values: ['dev', 'prod', 'prod', 'dev', 'prod'] },
      { name: 'service', type: FieldType.string, values: ['api', 'api', 'db', 'web', 'web'] },
      { name: 'requests', type: FieldType.number, values: [120, 640, 310, 60, 420], config: { unit: 'reqps' } },
    ],
  });

const smallNodes = () =>
  toDataFrame({
    fields: [
      { name: 'namespace', type: FieldType.string, values: ['prod', 'prod', 'dev', 'staging', 'staging'] },
      { name: 'service', type: FieldType.string, values: ['api', 'db', 'api', 'api', 'web'] },
      { name: 'requests', type: FieldType.number, values: [900, 400, 120, 60, 20], config: { unit: 'reqps' } },
    ],
  });

const renderOptions = async (seriesType: 'treemap' | 'sunburst', options: Partial<PanelOptions>, frame = table()) => {
  const { container } = render(
    getComponent(
      [frame],
      seriesType,
      { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false }, ...options },
      undefined,
      undefined,
      'hierarchy'
    )
  );
  return getSeriesCanvasEvents(container);
};

describe('hierarchy option canvas renders', () => {
  describe.each(['treemap', 'sunburst'] as const)('%s', (seriesType) => {
    // The name alone is the default: the other hierarchy canvas suites cover it.
    it.each<[string, PanelOptions['displayLabels']]>([
      ['name, value and percent', ['name', 'value', 'percent']],
      ['value', ['value']],
      ['percent', ['percent']],
      ['none', []],
    ])('Labels: %s', async (_name, displayLabels) => {
      const { defaultEvents, seriesEvents } = await renderOptions(seriesType, { displayLabels });
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    it('Sort: none keeps the order of the data', async () => {
      const { defaultEvents, seriesEvents } = await renderOptions(seriesType, { sort: SortOrder.None });
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    it('Sort: ascending', async () => {
      const { defaultEvents, seriesEvents } = await renderOptions(seriesType, { sort: SortOrder.Ascending });
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });
  });

  it.each(['treemap', 'sunburst'] as const)('%s Labels: small nodes', async (seriesType) => {
    const { defaultEvents, seriesEvents } = await renderOptions(
      seriesType,
      { displayLabels: ['name', 'value', 'percent'] },
      smallNodes()
    );
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  it('treemap Levels shown: 1 shows the top level only', async () => {
    const { defaultEvents, seriesEvents } = await renderOptions('treemap', { hierarchyLeafDepth: 1 });
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
