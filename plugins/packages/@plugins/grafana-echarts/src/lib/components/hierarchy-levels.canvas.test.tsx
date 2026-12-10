import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';

// Baselines of the levels of a flat frame (#712): the three panels of the row
// "Levels from fields and labels" in provisioning/dashboards/hierarchy.json.

// A table frame, for example SQL `GROUP BY region, country, city`.
const table = () =>
  toDataFrame({
    fields: [
      { name: 'region', type: FieldType.string, values: ['Europe', 'Europe', 'Europe', 'Americas', 'Americas'] },
      { name: 'country', type: FieldType.string, values: ['Germany', 'Germany', 'France', 'USA', 'Brazil'] },
      { name: 'city', type: FieldType.string, values: ['Berlin', 'Munich', 'Paris', 'New York', 'Sao Paulo'] },
      { name: 'requests', type: FieldType.number, values: [420, 310, 510, 640, 330] },
    ],
  });

// One time series for each pod, as a Prometheus range query gives them. The last value is null,
// so the node is the value before it.
const series = (namespace: string, pod: string, value: number) =>
  toDataFrame({
    fields: [
      { name: 'Time', type: FieldType.time, values: [1000, 2000, 3000] },
      { name: 'Value', type: FieldType.number, values: [1, value, null], labels: { namespace, pod } },
    ],
  });

const renderLevels = async (frames: DataFrame[], seriesType: 'treemap' | 'sunburst', hierarchyLevels?: string[]) => {
  const { container } = render(
    getComponent(
      frames,
      seriesType,
      { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false }, hierarchyLevels },
      undefined,
      undefined,
      'hierarchy'
    )
  );
  return getSeriesCanvasEvents(container);
};

describe('hierarchy levels canvas renders', () => {
  describe.each(['treemap', 'sunburst'] as const)('%s', (seriesType) => {
    it('one level for each text field', async () => {
      const { defaultEvents, seriesEvents } = await renderLevels([table()], seriesType);
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    it('Levels option: country, city', async () => {
      const { defaultEvents, seriesEvents } = await renderLevels([table()], seriesType, ['country', 'city']);
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });

    it('Levels option: the labels of time series', async () => {
      const frames = [series('prod', 'api-1', 60), series('prod', 'db-1', 30), series('dev', 'api-1', 10)];
      const { defaultEvents, seriesEvents } = await renderLevels(frames, seriesType, ['namespace', 'pod']);
      expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
    });
  });
});
