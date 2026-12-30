import { type FieldConfigSource, FieldType, toDataFrame } from '@grafana/data';
import { SeriesVisibilityChangeMode } from '@grafana/ui';
import { fireEvent, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { toggleSeriesVisibilityConfig } from 'lib/grafana/fields/seriesConfig';
import { defaultTimeRange } from 'test/panel';
import { clickAt, dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

// "Hide in area" on the chart types that draw one row for each item (#72): pie, radar, treemap
// and stream. A "Fields with name" override that names the item sets the toggle. Each test goes
// from the override to the DOM through the real override pass of Grafana and the real pointer
// pipeline of zrender (see `test/tooltipPointer.tsx`).

const hideFrom = (name: string, area: 'legend' | 'tooltip'): FieldConfigSource => ({
  defaults: {},
  overrides: [
    {
      matcher: { id: 'byName', options: name },
      properties: [
        { id: 'custom.hideFrom', value: { viz: false, legend: area === 'legend', tooltip: area === 'tooltip' } },
      ],
    },
  ],
});

/** The layout that ECharts gave to data item `index` of the first series. Not in the public typings. */
const itemLayout = <T,>(chart: EChartsType, index: number): T =>
  (
    chart as unknown as {
      getModel: () => { getSeriesByIndex: (i: number) => { getData: () => { getItemLayout: (i: number) => T } } };
    }
  )
    .getModel()
    .getSeriesByIndex(0)
    .getData()
    .getItemLayout(index);

const options = { animation: { enabled: false } };

describe('pie "Hide in area" by slice name', () => {
  const frame = toDataFrame({
    fields: [
      { name: 'category', type: FieldType.string, values: ['Sales', 'Admin', 'IT'] },
      { name: 'value', type: FieldType.number, values: [43, 10, 30] },
    ],
  });

  const renderPie = (fieldConfig: FieldConfigSource, onFieldConfigChange = jest.fn()) =>
    renderTooltipPanel({
      frames: [frame],
      seriesType: 'pie',
      family: 'part-to-whole',
      options: { ...options, reduceOptions: { values: true, calcs: [] } },
      fieldConfig,
      panelProps: { onFieldConfigChange },
    });

  /** A point in the middle of slice `index`. */
  const slicePoint = (chart: EChartsType, index: number): [number, number] => {
    const { cx, cy, r0, r, startAngle, endAngle } = itemLayout<Record<string, number>>(chart, index);
    const angle = (startAngle + endAngle) / 2;
    const radius = (r0 + r) / 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  };

  // The legend click writes "hide all except these names". The name of IT must be in the list.
  it('keeps the slice with the Legend toggle on the chart after a legend click on another slice', async () => {
    const onFieldConfigChange = jest.fn();
    await renderPie(hideFrom('IT', 'legend'), onFieldConfigChange);
    expect(screen.queryByText('IT')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Sales'));

    const [written] = onFieldConfigChange.mock.calls[0];
    expect(written.overrides.at(-1).matcher.options.names).toEqual(['IT', 'Admin']);
  });

  it('shows no tooltip for the slice with the Tooltip toggle, and a click on it does not pin', async () => {
    const chart = await renderPie(hideFrom('Admin', 'tooltip'));
    // The slices draw in the order of their values: Sales, IT, Admin.
    const admin = slicePoint(chart, 2);
    const sales = slicePoint(chart, 0);

    await dispatch(chart, 'mousemove', ...admin);
    expect(tooltipText()).toBe('');

    // Before the fix, the click pinned the empty tooltip, and no hover tooltip showed after it.
    await clickAt(chart, ...admin);
    await dispatch(chart, 'mousemove', ...sales);
    expect(tooltipText()).toContain('Sales');
  });
});

describe('radar "Hide in area"', () => {
  const frame = toDataFrame({
    fields: [
      { name: 'team', type: FieldType.string, values: ['Team A', 'Team B', 'Team C'] },
      { name: 'speed', type: FieldType.number, values: [10, 20, 30] },
      { name: 'power', type: FieldType.number, values: [20, 30, 10] },
      { name: 'range', type: FieldType.number, values: [30, 10, 20] },
    ],
  });
  const names = ['Team A', 'Team B', 'Team C'];

  const renderRadar = (fieldConfig: FieldConfigSource) =>
    renderTooltipPanel({ frames: [frame], seriesType: 'radar', family: 'multivariate', options, fieldConfig });

  /** The point of polygon `index` on the first axis. */
  const vertex = (chart: EChartsType, index: number) => itemLayout<Array<[number, number]>>(chart, index)[0];

  // The override of the legend click sets `hideFrom.tooltip` on each axis field: no axis is in its list.
  it('lists the axis values in the tooltip after a legend click isolates a row', async () => {
    const isolated = toggleSeriesVisibilityConfig(
      { defaults: {}, overrides: [] },
      'Team A',
      SeriesVisibilityChangeMode.ToggleSelection,
      names
    );
    const chart = await renderRadar(isolated);

    await dispatch(chart, 'mousemove', ...vertex(chart, 0));
    expect(tooltipText()).toContain('speed');
    expect(tooltipText()).toContain('range');
  });

  it('drops the row of an axis field with the Tooltip toggle', async () => {
    const chart = await renderRadar(hideFrom('power', 'tooltip'));

    await dispatch(chart, 'mousemove', ...vertex(chart, 2));
    expect(tooltipText()).toContain('speed');
    expect(tooltipText()).not.toContain('power');
  });

  it('shows no tooltip for a row with the Tooltip toggle', async () => {
    const chart = await renderRadar(hideFrom('Team C', 'tooltip'));

    // Team C has the largest value on the first axis, so no other polygon is at this point.
    await dispatch(chart, 'mousemove', ...vertex(chart, 2));
    expect(tooltipText()).toBe('');
  });
});

describe('stream "Hide in area" by layer name', () => {
  const from = defaultTimeRange.from.valueOf();
  const step = (defaultTimeRange.to.valueOf() - from) / 4;
  const frame = toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [from + step, from + 2 * step, from + 3 * step] },
      { name: 'A', type: FieldType.number, values: [5, 5, 5] },
      { name: 'B', type: FieldType.number, values: [5, 5, 5] },
      { name: 'C', type: FieldType.number, values: [5, 5, 5] },
    ],
  });

  /** A point in the ribbon of layer `layer`, at the middle time. Each layer has three data items. */
  const ribbonPoint = (chart: EChartsType, layer: number): [number, number] => {
    const data = (
      chart as unknown as {
        getModel: () => {
          getSeriesByIndex: (i: number) => {
            getData: () => { getLayout: (key: string) => { rect: { y: number }; boundaryGap: number[] } };
          };
        };
      }
    )
      .getModel()
      .getSeriesByIndex(0)
      .getData();
    const { rect, boundaryGap } = data.getLayout('layoutInfo');
    const { x, y0, y } = itemLayout<Record<string, number>>(chart, layer * 3 + 1);
    return [x, rect.y + boundaryGap[0] + y0 + y / 2];
  };

  it('shows no tooltip on the ribbon of the layer with the Tooltip toggle', async () => {
    const chart = await renderTooltipPanel({
      frames: [frame],
      seriesType: 'themeRiver',
      family: 'stream',
      options,
      fieldConfig: hideFrom('C', 'tooltip'),
    });

    await dispatch(chart, 'mousemove', ...ribbonPoint(chart, 2));
    expect(tooltipText()).toBe('');

    await dispatch(chart, 'mousemove', ...ribbonPoint(chart, 1));
    expect(tooltipText()).not.toBe('');
  });
});
