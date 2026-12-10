import { type DataFrame, FieldType, type ReduceDataOptions, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, height, width } from 'test/panel';

// Baselines of the standard Value options (#721): the panels of the row
// "Value options" in provisioning/dashboards/hierarchy.json.

// One time series for each pod, as a Prometheus range query gives them. The mean, the maximum and the
// last value of a series are different numbers, so each calculation draws different sizes.
const series = (namespace: string, pod: string, values: number[]) =>
  toDataFrame({
    fields: [
      { name: 'Time', type: FieldType.time, values: values.map((_, row) => (row + 1) * 1000) },
      { name: 'Value', type: FieldType.number, values, labels: { namespace, pod } },
    ],
  });
const timeSeries = () => [
  series('prod', 'api-1', [90, 60, 10]),
  series('prod', 'db-1', [10, 20, 40]),
  series('dev', 'api-1', [30, 5, 30]),
];

// A table frame with two number fields. The first one gives the value, unless the Fields option selects the other.
const table = () =>
  toDataFrame({
    fields: [
      { name: 'region', type: FieldType.string, values: ['Europe', 'Europe', 'Americas', 'Americas'] },
      { name: 'country', type: FieldType.string, values: ['Germany', 'France', 'USA', 'Brazil'] },
      { name: 'requests', type: FieldType.number, values: [420, 510, 640, 330] },
      { name: 'errors', type: FieldType.number, values: [40, 5, 12, 60] },
    ],
  });

const renderValueOptions = async (frames: DataFrame[], reduceOptions: ReduceDataOptions) => {
  const { container } = render(
    getComponent(
      frames,
      'treemap',
      {
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        hierarchyLevels: ['namespace', 'pod'],
        reduceOptions,
      },
      undefined,
      undefined,
      'hierarchy'
    )
  );
  return getSeriesCanvasEvents(container);
};

describe('hierarchy Value options canvas renders', () => {
  // The treemap only: the sunburst reads the same tree (see hierarchy-levels.canvas.test.tsx).
  it.each([
    ['Calculation: Mean', timeSeries, { calcs: ['mean'] }],
    ['Show: All values', timeSeries, { calcs: ['lastNotNull'], values: true }],
    ['Limit: 4 rows', timeSeries, { calcs: ['lastNotNull'], values: true, limit: 4 }],
    ['Fields: errors', () => [table()], { calcs: ['lastNotNull'], fields: '/^errors$/' }],
  ] as const)('%s', async (_name, frames, reduceOptions) => {
    const { defaultEvents, seriesEvents } = await renderValueOptions(frames(), {
      ...reduceOptions,
      calcs: [...reduceOptions.calcs],
    });
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
