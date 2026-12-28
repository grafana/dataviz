import { FieldType, toDataFrame } from '@grafana/data';
import { SortOrder } from '@grafana/schema';
import { render, waitFor } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { cloneElement } from 'react';
import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { getArcLabels, isInsideArc } from 'test/sunburst';
import { type PanelOptions } from 'types';

const table = (rows: Array<[string, string, number]>) =>
  toDataFrame({
    fields: [
      { name: 'namespace', type: FieldType.string, values: rows.map(([namespace]) => namespace) },
      { name: 'service', type: FieldType.string, values: rows.map(([, service]) => service) },
      {
        name: 'requests',
        type: FieldType.number,
        values: rows.map(([, , requests]) => requests),
        config: { unit: 'reqps' },
      },
    ],
  });

const services = table([
  ['dev', 'api', 120],
  ['prod', 'api', 640],
  ['prod', 'db', 310],
  ['dev', 'web', 60],
  ['prod', 'web', 420],
  ['staging', 'api', 90],
  ['staging', 'web', 45],
]);

const panel = (options: Partial<PanelOptions>, frame = services, size = { width: 400, height: 300 }) =>
  getComponent(
    [frame],
    'sunburst',
    { animation: { enabled: false }, sort: SortOrder.None, ...options },
    undefined,
    size,
    'hierarchy'
  );

const renderSunburst = async (...args: Parameters<typeof panel>) => {
  const ui = panel(...args);
  const { container, rerender } = render(ui);
  const chart = getChart(container).chart!;
  await waitForFinished(chart);
  // New data or options would also build the chart again, so only the size changes.
  const resize = (width: number, height: number) =>
    rerender(cloneElement(ui, {}, cloneElement(ui.props.children, { width, height })));
  return { chart, resize };
};

const texts = (chart: EChartsType) => getArcLabels(chart).map(({ text }) => text);

describe('sunburst label fit', () => {
  it.each<[string, PanelOptions['displayLabels']]>([
    ['name', ['name']],
    ['name and percent', ['name', 'percent']],
    ['name, value and percent', ['name', 'value', 'percent']],
  ])('Labels %s: each label is inside its arc', async (_name, displayLabels) => {
    const { chart } = await renderSunburst({ displayLabels });
    const labels = getArcLabels(chart);

    expect(labels.length).toBeGreaterThan(0);
    expect(labels.filter((label) => !isInsideArc(label)).map(({ text }) => text)).toEqual([]);
  });

  it('removes the percent first, then the value', async () => {
    const { chart } = await renderSunburst({ displayLabels: ['name', 'value', 'percent'] });
    const drawn = texts(chart);

    // An arc with sufficient space keeps each part.
    expect(drawn).toContain('db\n310 req/s\n18%');
    // The arc of dev/api has space for two lines, and the arc of dev/web for the name.
    expect(drawn).toContain('api\n120 req/s');
    expect(drawn).toContain('web');
    // The name of the thin inner arc does not fit.
    expect(drawn.filter((text) => text.startsWith('staging'))).toEqual([]);
  });

  it('keeps the label of one node that fills the chart', async () => {
    const { chart } = await renderSunburst({ displayLabels: ['name', 'percent'] }, table([['prod', 'api', 640]]));

    expect(texts(chart)).toEqual(['prod\n100%', 'api\n100%']);
  });

  it('fits the labels again after a panel resize', async () => {
    const { chart, resize } = await renderSunburst({ displayLabels: ['name', 'percent'] });
    const before = texts(chart);

    resize(200, 150);
    await waitFor(() => expect(texts(chart).length).toBeLessThan(before.length));
    expect(getArcLabels(chart).every(isInsideArc)).toBe(true);

    resize(400, 300);
    await waitFor(() => expect(texts(chart)).toEqual(before));
  });
});
