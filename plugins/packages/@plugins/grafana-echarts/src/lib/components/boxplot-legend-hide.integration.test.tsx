import { type FieldConfigSource, FieldType, toDataFrame } from '@grafana/data';
import { SeriesVisibilityChangeMode } from '@grafana/ui';
import { render } from '@testing-library/react';
import { toggleSeriesVisibilityConfig } from 'lib/grafana/fields/seriesConfig';
import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';

// A legend click hides one boxplot series and keeps the others (#495). The legend items are frames, so the
// override names no field.
// https://grafana.com/docs/grafana/latest/panels-visualizations/configure-legend/#isolate-series-data-in-a-visualization
const query = (name: string) =>
  toDataFrame({
    name,
    fields: [
      { name: 'category', type: FieldType.string, values: ['Sales', 'IT'] },
      { name: 'min', type: FieldType.number, values: [1, 2] },
      { name: 'q1', type: FieldType.number, values: [3, 4] },
      { name: 'median', type: FieldType.number, values: [5, 6] },
      { name: 'q3', type: FieldType.number, values: [7, 8] },
      { name: 'max', type: FieldType.number, values: [9, 10] },
    ],
  });

const drawnSeriesNames = async (fieldConfig?: FieldConfigSource) => {
  const { container } = render(
    getComponent(
      [query('api'), query('db')],
      'boxplot',
      { animation: { enabled: false } },
      undefined,
      undefined,
      'cartesian',
      fieldConfig
    )
  );
  const chart = getChart(container).chart!;
  await waitForFinished(chart);
  const { series } = chart.getOption() as { series: Array<{ type: string; name: string }> };
  return series.filter(({ type }) => type === 'boxplot').map(({ name }) => name);
};

describe('Boxplot: legend visibility', () => {
  it('draws each series with no override', async () => {
    expect(await drawnSeriesNames()).toEqual(['api', 'db']);
  });

  it('hides only the series of a ctrl-click on its legend item', async () => {
    const hideDb = toggleSeriesVisibilityConfig(
      { defaults: {}, overrides: [] },
      'db',
      SeriesVisibilityChangeMode.AppendToSelection,
      ['api', 'db']
    );
    expect(await drawnSeriesNames(hideDb)).toEqual(['api']);
  });
});
