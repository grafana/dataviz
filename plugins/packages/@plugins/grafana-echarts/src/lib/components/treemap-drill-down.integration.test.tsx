import { type FieldConfigSource, FieldType, toDataFrame } from '@grafana/data';
import { SeriesVisibilityChangeMode } from '@grafana/ui';
import { act, render, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { toggleSeriesVisibilityConfig } from 'lib/grafana/fields/seriesConfig';
import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { tileBox } from 'test/treemap';
import { clickAt, dispatch, renderTooltipPanel } from 'test/tooltipPointer';

// Treemap drill down (#813): a click on a parent header makes that node the view root, and a leaf click pins
// the tooltip and does not zoom. Each test compares the render before and after the click.
// https://echarts.apache.org/en/option.html#series-treemap.upperLabel

// total > render > draw, with an io sibling under total.
const nestedSetFrame = toDataFrame({
  fields: [
    { name: 'level', type: FieldType.number, values: [0, 1, 2, 1] },
    { name: 'value', type: FieldType.number, values: [100, 60, 40, 30] },
    { name: 'self', type: FieldType.number, values: [10, 20, 40, 30] },
    { name: 'label', type: FieldType.string, values: ['total', 'render', 'draw', 'io'] },
  ],
});

/** Hover, then click a point through the real zrender handler. */
async function hoverAndClick(chart: EChartsType, x: number, y: number) {
  await dispatch(chart, 'mousemove', x, y);
  await clickAt(chart, x, y);
  await waitForFinished(chart);
}

const renderTreemap = () =>
  renderTooltipPanel({
    frames: [nestedSetFrame],
    seriesType: 'treemap',
    family: 'hierarchy',
    options: { animation: { enabled: false } },
  });

describe('treemap drill down', () => {
  it('zooms to a parent node when its header is clicked', async () => {
    const chart = await renderTreemap();
    const before = tileBox(chart, 'draw')!;
    const header = tileBox(chart, 'render')!;
    expect(tileBox(chart, 'io')).toBeDefined();

    // The header strip is the top 20px of the parent tile.
    await hoverAndClick(chart, header.x + header.width / 2, header.y + 5);

    // The sibling is no longer drawn and the child fills more of the panel.
    expect(tileBox(chart, 'io')).toBeUndefined();
    const after = tileBox(chart, 'draw')!;
    expect(after.width * after.height).toBeGreaterThan(before.width * before.height);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('shows no breadcrumb at the top level and goes back to it from the All item', async () => {
    const chart = await renderTreemap();
    expect(tileBox(chart, 'All')).toBeUndefined();
    expect(chart.getOption()).toMatchObject({ series: [{ breadcrumb: { show: false } }] });

    const header = tileBox(chart, 'render')!;
    await hoverAndClick(chart, header.x + header.width / 2, header.y + 5);
    expect(tileBox(chart, 'io')).toBeUndefined();

    const all = tileBox(chart, 'All')!;
    expect(all).toBeDefined();
    await hoverAndClick(chart, all.x + all.width / 2, all.y + all.height / 2);

    expect(tileBox(chart, 'io')).toBeDefined();
    expect(tileBox(chart, 'All')).toBeUndefined();
    expect(chart.getOption()).toMatchObject({ series: [{ breadcrumb: { show: false } }] });
  });

  it('pins the tooltip and does not zoom when a leaf is clicked', async () => {
    const chart = await renderTreemap();
    const before = tileBox(chart, 'io')!;

    await hoverAndClick(chart, before.x + before.width / 2, before.y + before.height / 2);

    expect(tileBox(chart, 'io')).toEqual(before);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  // #843: the panel sets each option with `notMerge`, which resets the view root. The drilled-down root stays.
  it('keeps the drilled-down root when the data refreshes', async () => {
    const element = (frame: typeof nestedSetFrame) =>
      getComponent([frame], 'treemap', { animation: { enabled: false } }, {}, {}, 'hierarchy');
    const { container, rerender } = render(element(nestedSetFrame));
    const chart = getChart(container).chart!;
    await waitForFinished(chart);
    const header = tileBox(chart, 'render')!;
    await hoverAndClick(chart, header.x + header.width / 2, header.y + 5);
    const drilled = tileBox(chart, 'draw')!;
    expect(tileBox(chart, 'io')).toBeUndefined();

    // New data with the same node ids: a refresh.
    const refreshed = toDataFrame({
      fields: nestedSetFrame.fields.map((f) => (f.name === 'value' ? { ...f, values: [110, 60, 40, 40] } : { ...f })),
    });
    await act(async () => rerender(element(refreshed)));
    await waitForFinished(chart);

    expect(tileBox(chart, 'io')).toBeUndefined();
    expect(tileBox(chart, 'draw')).toEqual(drilled);
    expect(tileBox(chart, 'All')).toBeDefined();
  });

  it('hides the breadcrumb when the drilled-down node leaves the data', async () => {
    const withOtherRoot = toDataFrame({
      fields: [
        { name: 'level', type: FieldType.number, values: [0, 1, 2, 1, 0] },
        { name: 'value', type: FieldType.number, values: [100, 60, 40, 30, 20] },
        { name: 'self', type: FieldType.number, values: [10, 20, 40, 30, 20] },
        { name: 'label', type: FieldType.string, values: ['total', 'render', 'draw', 'io', 'other'] },
      ],
    });
    const element = (frame: typeof withOtherRoot, fieldConfig?: FieldConfigSource) =>
      getComponent([frame], 'treemap', { animation: { enabled: false } }, {}, {}, 'hierarchy', fieldConfig);
    const hideTotal = toggleSeriesVisibilityConfig(
      { defaults: {}, overrides: [] },
      'total',
      SeriesVisibilityChangeMode.AppendToSelection,
      ['total', 'other']
    );
    const { container, rerender } = render(element(withOtherRoot));
    const chart = getChart(container).chart!;
    await waitForFinished(chart);
    const header = tileBox(chart, 'render')!;
    await hoverAndClick(chart, header.x + header.width / 2, header.y + 5);
    expect(tileBox(chart, 'draw')).toBeDefined();

    await act(async () => rerender(element(withOtherRoot, hideTotal)));
    await waitForFinished(chart);

    expect(tileBox(chart, 'other')).toBeDefined();
    expect(tileBox(chart, 'All')).toBeUndefined();
    expect(chart.getOption()).toMatchObject({ series: [{ breadcrumb: { show: false } }] });
  });
});
