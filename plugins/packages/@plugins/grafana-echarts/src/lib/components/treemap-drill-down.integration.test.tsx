import { type FieldConfigSource, FieldType, toDataFrame } from '@grafana/data';
import { SeriesVisibilityChangeMode } from '@grafana/ui';
import { act, render, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { toggleSeriesVisibilityConfig } from 'lib/grafana/fields/seriesConfig';
import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { tileBox } from 'test/treemap';
import { clickAt, dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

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

/** A chain of nodes from `n0`, in which each node has the value of its parent. A tile is then as large as its parent. */
const chainFrame = (value: number, levels = Array.from({ length: 30 }, (_, level) => level)) =>
  toDataFrame({
    fields: [
      { name: 'level', type: FieldType.number, values: levels },
      { name: 'value', type: FieldType.number, values: levels.map(() => value) },
      { name: 'label', type: FieldType.string, values: levels.map((level) => `n${level}`) },
    ],
  });

/** The labels of the tiles in the chart, also of the tiles that an animation removes. */
const tileLabels = (chart: EChartsType) =>
  chart
    .getZr()
    .storage.getDisplayList(true)
    .flatMap((el) => el.getTextContent?.()?.style.text ?? []);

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

  it('does not pin the tooltip when the pointer leaves the chart and comes back before the click', async () => {
    const chart = await renderTreemap();
    const { x, y, width } = tileBox(chart, 'render')!;
    await dispatch(chart, 'mousemove', x + width / 2, y + 5);
    await dispatch(chart, 'mouseout', x + width / 2, y + 5);

    await hoverAndClick(chart, x + width / 2, y + 5);

    expect(tileBox(chart, 'io')).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('pins the leaf that a drill down puts under the pointer on a click with no move', async () => {
    const chart = await renderTreemap();
    const { x, y, width } = tileBox(chart, 'render')!;
    await hoverAndClick(chart, x + width / 2, y + 5);

    await clickAt(chart, x + width / 2, y + 5);

    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(tooltipText()).toMatch(/^draw/);
  });

  it('does not pin a tile that gets children under the pointer', async () => {
    const element = (levels?: number[]) =>
      getComponent([chainFrame(100, levels)], 'treemap', { hierarchyLeafDepth: 1 }, {}, {}, 'hierarchy');
    const { container, rerender } = render(element([0]));
    const chart = getChart(container).chart!;
    await waitForFinished(chart);
    const { x, y, width, height } = tileBox(chart, 'n0')!;
    await dispatch(chart, 'mousemove', x + width / 2, y + height / 2);
    await act(async () => rerender(element()));
    await waitForFinished(chart);

    await clickAt(chart, x + width / 2, y + height / 2);
    await waitForFinished(chart);

    expect(tileLabels(chart)).toContain('▶ n1');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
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

  // A transition keeps the tiles that it removes for 900 ms.
  it('draws no other tiles while the data refreshes', async () => {
    const element = (value: number) => getComponent([chainFrame(value)], 'treemap', {}, {}, {}, 'hierarchy');
    const { container, rerender } = render(element(100));
    const chart = getChart(container).chart!;
    await waitForFinished(chart);
    const tile = tileBox(chart, '▶ n4')!;
    await hoverAndClick(chart, tile.x + tile.width / 2, tile.y + tile.height / 2);
    const labels = tileLabels(chart);
    expect(labels).toContain('▶ n9');

    await act(async () => rerender(element(200)));

    expect(chart.getOption()).toMatchObject({ series: [{ data: [{ value: 200 }] }] });
    expect(tileLabels(chart)).toEqual(labels);
  });

  // #1328: ECharts lays out only the levels shown, counted from the top. The second root is below them.
  it.each([1, 5])('drills down two times with %i levels shown, and keeps the root', async (hierarchyLeafDepth) => {
    const element = (value: number, height = 400) =>
      getComponent([chainFrame(value)], 'treemap', { hierarchyLeafDepth }, {}, { height }, 'hierarchy');
    const { container, rerender } = render(element(100));
    const chart = getChart(container).chart!;
    await waitForFinished(chart);
    const deepest = (drillDowns: number) => `▶ n${hierarchyLeafDepth * (drillDowns + 1) - 1}`;
    const drillDown = async (label: string) => {
      const { x, y, width, height } = tileBox(chart, label)!;
      await hoverAndClick(chart, x + width / 2, y + height / 2);
    };

    await drillDown(deepest(0));
    const first = tileBox(chart, deepest(1))!;
    await drillDown(deepest(1));
    expect(tileBox(chart, deepest(1))).toBeUndefined();
    expect(tileBox(chart, deepest(2))).toEqual(first);

    await act(async () => rerender(element(90)));
    await waitForFinished(chart);
    expect(chart.getOption()).toMatchObject({ series: [{ data: [{ value: 90 }] }] });
    expect(tileBox(chart, deepest(2))).toEqual(first);

    await act(async () => rerender(element(90, 300)));
    await waitForFinished(chart);
    expect(tileBox(chart, deepest(2))).toEqual({ ...first, height: first.height - 100 });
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
