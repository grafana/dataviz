import {
  createTheme,
  type DataFrame,
  FieldMatcherID,
  FieldType,
  type FieldConfigSource,
  getDefaultTimeRange,
  MappingType,
  ThresholdsMode,
  toDataFrame,
} from '@grafana/data';
import {
  AxisPlacement,
  GraphThresholdsStyleMode,
  GraphTransform,
  ScaleDistribution,
  StackingMode,
  VizOrientation,
} from '@grafana/schema';
import { type CartesianSingleValueSeriesType } from 'editor/types';
import { type CallbackDataParams } from 'echarts/types/dist/shared';
import { toSymlog } from 'lib/echarts/axes/symlog';
import { cartesianChartModule } from 'lib/echarts/charts/cartesian';
import { type ChartContext } from 'lib/echarts/charts/types';
import { getTimeBandCount } from 'lib/echarts/converters/timeSeries';
import { OUTER_BOUNDS_GRID } from 'lib/echarts/grid/grid';
import { applyGrafanaFieldDefaults } from 'test/panel';
import { type PanelOptions } from 'types';

// Option-level claims of the core Bar chart parity rules in the cartesian chart
// module: orientation, the category axis, stacking on a time axis.

const theme = createTheme();

const context = (
  frames: DataFrame[],
  options: Partial<PanelOptions> = {},
  seriesType: CartesianSingleValueSeriesType = 'bar'
): ChartContext<CartesianSingleValueSeriesType> => ({
  frames: applyGrafanaFieldDefaults(frames),
  theme,
  timeZone: 'utc',
  timeRange: getDefaultTimeRange(),
  options: { seriesType, ...options } as PanelOptions,
  seriesType,
  formatValue: (value) => ({ text: `${value}` }),
  fieldConfig: { defaults: {}, overrides: [] },
  replaceVariables: (value) => value,
});

const build = (ctx: ChartContext<CartesianSingleValueSeriesType>, plotWidth = 400, plotHeight = 300) => {
  const option = cartesianChartModule.buildOption(ctx, { isGrafanaLegend: true, plotWidth, plotHeight });
  if (!option) {
    throw new Error('no option');
  }
  return option;
};

const categoryFrame = () =>
  toDataFrame({
    fields: [
      { name: 'category', type: FieldType.string, values: ['a long label', 'b', 'c'] },
      { name: 'A', type: FieldType.number, values: [1, 2, 3] },
    ],
  });

describe('cartesian bars: orientation', () => {
  it('puts the categories on y in a tall panel, as core Auto orientation', () => {
    const option = build(context([categoryFrame()], { orientation: VizOrientation.Auto }), 300, 600);
    expect(option.yAxis).toMatchObject({ type: 'category', inverse: true });
    expect(option.xAxis).toEqual([expect.objectContaining({ type: 'value', position: 'bottom' })]);
    expect(option.series).toEqual([expect.objectContaining({ xAxisIndex: 0, yAxisIndex: 0 })]);
  });

  it('keeps a category line chart upright', () => {
    const option = build(context([categoryFrame()], { orientation: VizOrientation.Horizontal }, 'line'), 300, 600);
    expect(option.xAxis).toMatchObject({ type: 'category' });
  });
});

describe('cartesian bars: category axis', () => {
  it('draws no grid lines or ticks on the category axis, as core', () => {
    expect(build(context([categoryFrame()])).xAxis).toMatchObject({
      splitLine: { show: false },
      axisTick: { show: false },
    });
  });

  it('cuts rotated tick labels at the max length and skips labels closer than the minimum spacing', () => {
    const { xAxis } = build(
      context([categoryFrame()], { xTickRotate: -45, xTickLabelMaxLength: 4, xTickLabelSpacing: 200 })
    );
    const axisLabel = (xAxis as { axisLabel: { formatter: (label: string) => string; interval: number } }).axisLabel;
    expect(axisLabel.formatter('a long label')).toBe('a lo...');
    expect(axisLabel.formatter('b')).toBe('b');
    // 400 px over 3 categories: a 200 px spacing shows every second label.
    expect(axisLabel.interval).toBe(1);
  });

  it('keeps full tick labels without rotation, as core', () => {
    const { xAxis } = build(context([categoryFrame()], { xTickLabelMaxLength: 4 }));
    expect((xAxis as { axisLabel: object }).axisLabel).not.toHaveProperty('formatter');
  });

  it('draws a band over the hovered category with "Highlight full area on hover"', () => {
    expect(build(context([categoryFrame()], { fullHighlight: true })).xAxis).toMatchObject({
      axisPointer: { show: true, type: 'shadow' },
    });
    expect(
      build(context([categoryFrame()], { fullHighlight: true, stacking: StackingMode.Normal })).xAxis
    ).not.toHaveProperty('axisPointer');
  });
});

describe('cartesian bars: time axis', () => {
  const timeFrame = (name: string, times: number[], values: number[]) =>
    toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: times },
        { name, type: FieldType.number, values },
      ],
    });

  it('joins stacked frames on time, so each stack sums the values at one timestamp', () => {
    const frames = [timeFrame('A', [1000, 2000], [10, 20]), timeFrame('B', [2000, 3000], [5, 6])];
    const { series } = build(context(frames, { stacking: StackingMode.Normal }));
    expect((series as Array<{ data: unknown }>).map(({ data }) => data)).toEqual([
      [
        [1000, 10],
        [2000, 20],
        [3000, null],
      ],
      [
        [1000, null],
        [2000, 5],
        [3000, 6],
      ],
    ]);
  });

  it('leaves unstacked frames apart', () => {
    const frames = [timeFrame('A', [1000], [10]), timeFrame('B', [2000], [5])];
    const { series } = build(context(frames));
    expect((series as Array<{ data: unknown }>).map(({ data }) => data)).toEqual([[[1000, 10]], [[2000, 5]]]);
  });

  it('counts the time bands from the smallest gap between two points', () => {
    expect(getTimeBandCount([[0, 10, 30]], 100)).toBe(10);
    expect(getTimeBandCount([[5]], 100)).toBe(0);
  });
});

describe('cartesian bars: value axis range (#999)', () => {
  const timeFrame = () =>
    toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1000, 2000, 3000] },
        { name: 'A', type: FieldType.number, values: [5, 7, 9] },
      ],
    });

  it('includes zero on a bar axis by default, as core Bar chart', () => {
    const option = build(context([timeFrame()]));
    expect(option.yAxis).toEqual([expect.objectContaining({ scale: false })]);
  });

  it('fits a bar axis to the data with barsIncludeZero false, as core Time series', () => {
    const option = build(context([timeFrame()], { barsIncludeZero: false }));
    expect(option.yAxis).toEqual([expect.objectContaining({ scale: true })]);
  });
});

describe('cartesian bars: axis label', () => {
  const labeledFrame = (axisPlacement: AxisPlacement) =>
    toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B', 'C'] },
        {
          name: 'requests',
          type: FieldType.number,
          values: [1, 2, 3],
          config: { custom: { axisLabel: 'Requests', axisPlacement } },
        },
      ],
    });

  it.each([AxisPlacement.Auto, AxisPlacement.Left, AxisPlacement.Right])(
    'reserves outer bounds for the axis label with %s placement',
    (placement) => {
      const option = build(context([labeledFrame(placement)]));
      expect(option.grid).toMatchObject({
        containLabel: false,
        outerBoundsMode: 'same',
        outerBoundsContain: 'all',
      });
      expect(option.yAxis).toEqual([expect.objectContaining({ name: 'Requests' })]);
    }
  );

  it('keeps containLabel enabled when no axis label is configured', () => {
    const option = build(context([categoryFrame()]));
    expect(option.grid).toMatchObject({ containLabel: true });
  });

  it('keeps the outer bounds with no bottom spacing on horizontal bars with an axis label', () => {
    const option = build(context([labeledFrame(AxisPlacement.Left)], { orientation: VizOrientation.Horizontal }));
    expect(option.grid).toMatchObject(OUTER_BOUNDS_GRID);
    expect(option.grid).toMatchObject({ bottom: 0 });
  });

  it('does not add extra axis spacing when outerBoundsContain handles named axes', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B', 'C'] },
        {
          name: 'requests',
          type: FieldType.number,
          values: [1, 2, 3],
          config: { unit: 'reqps', custom: { axisLabel: 'Requests', axisPlacement: AxisPlacement.Left } },
        },
        {
          name: 'errors',
          type: FieldType.number,
          values: [1, 2, 3],
          config: { unit: 'short', custom: { axisLabel: 'Errors', axisPlacement: AxisPlacement.Left } },
        },
        {
          name: 'latency',
          type: FieldType.number,
          values: [1, 2, 3],
          config: { unit: 'ms', custom: { axisLabel: 'Latency', axisPlacement: AxisPlacement.Left } },
        },
      ],
    });
    const option = build(context([frame]));
    expect(option.grid).toMatchObject({
      left: 8,
      right: 0,
      containLabel: false,
      outerBoundsMode: 'same',
      outerBoundsContain: 'all',
    });
  });
});

describe('cartesian: Transform Constant', () => {
  it('keeps the Constant line of the first series, and its layer, next to the threshold lines', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['a', 'b'] },
        {
          name: 'A',
          type: FieldType.number,
          values: [40, 90],
          config: {
            thresholds: {
              mode: ThresholdsMode.Absolute,
              steps: [
                { value: -Infinity, color: 'green' },
                { value: 100, color: 'red' },
              ],
            },
            custom: {
              thresholdsStyle: { mode: GraphThresholdsStyleMode.Line },
              transform: GraphTransform.Constant,
            },
          },
        },
      ],
    });
    const [series] = build(context([frame], { zLevel: { series: 3 } } as Partial<PanelOptions>, 'line'))
      .series as Array<{ markLine: { zlevel: number; animation: boolean; data: Array<{ yAxis: number }> } }>;
    expect(series.markLine.data.map((line) => line.yAxis)).toEqual([40, 100]);
    expect(series.markLine).toMatchObject({ zlevel: 3, animation: false });
  });
});

describe('cartesian: Show thresholds', () => {
  const thresholdConfig = (mode: ThresholdsMode, values: number[], custom: object = {}) => ({
    thresholds: { mode, steps: [-Infinity, ...values].map((value) => ({ value, color: 'red' })) },
    custom: { thresholdsStyle: { mode: GraphThresholdsStyleMode.Line }, ...custom },
  });
  const lines = (frame: DataFrame) =>
    (build(context([frame], {}, 'line')).series as Array<{ markLine?: { data: Array<{ yAxis: number }> } }>).map(
      (series) => series.markLine?.data.map((line) => line.yAxis)
    );
  const category = { name: 'category', type: FieldType.string, values: ['a', 'b'] };

  it('puts a percentage step in the range of the values on the axis', () => {
    const config = thresholdConfig(ThresholdsMode.Percentage, [50, 80]);
    expect(
      lines(toDataFrame({ fields: [category, { name: 'A', type: FieldType.number, values: [10, 95], config }] }))
    ).toEqual([[52.5, 78]]);
  });

  it('puts a percentage step in the range of the soft limits', () => {
    const config = thresholdConfig(ThresholdsMode.Percentage, [50, 80], { axisSoftMin: 0, axisSoftMax: 200 });
    expect(
      lines(toDataFrame({ fields: [category, { name: 'A', type: FieldType.number, values: [10, 95], config }] }))
    ).toEqual([[100, 160]]);
  });

  it('draws the steps of a field on a second axis on the series of that axis', () => {
    const frame = toDataFrame({
      fields: [
        category,
        { name: 'A', type: FieldType.number, values: [1, 2] },
        {
          name: 'B',
          type: FieldType.number,
          values: [4000, 6000],
          config: { unit: 'bytes', ...thresholdConfig(ThresholdsMode.Absolute, [5000]) },
        },
      ],
    });
    expect(lines(frame)).toEqual([undefined, [5000]]);
  });

  it('draws the steps of a field on a second axis of a time axis on the series of that axis', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1000, 2000] },
        { name: 'A', type: FieldType.number, values: [1, 2] },
        {
          name: 'B',
          type: FieldType.number,
          values: [4000, 6000],
          config: { unit: 'bytes', ...thresholdConfig(ThresholdsMode.Absolute, [5000]) },
        },
      ],
    });
    expect(lines(frame)).toEqual([undefined, [5000]]);
  });

  it('puts a percentage step in the range of Min and Max', () => {
    const config = { min: 0, max: 200, ...thresholdConfig(ThresholdsMode.Percentage, [50, 80]) };
    expect(
      lines(toDataFrame({ fields: [category, { name: 'A', type: FieldType.number, values: [10, 95], config }] }))
    ).toEqual([[100, 160]]);
  });

  it('keeps a field that is hidden from the visualization out of the range of a percentage step', () => {
    const config = thresholdConfig(ThresholdsMode.Percentage, [50, 80]);
    const hidden = { custom: { hideFrom: { viz: true, legend: false, tooltip: true } } };
    const frame = toDataFrame({
      fields: [
        category,
        { name: 'A', type: FieldType.number, values: [10, 95], config },
        { name: 'B', type: FieldType.number, values: [0, 1000], config: hidden },
      ],
    });
    expect(lines(frame)[0]).toEqual([52.5, 78]);
  });

  it('puts a percentage step in the range of the one drawn value of a Constant line', () => {
    const constant = { custom: { transform: GraphTransform.Constant } };
    const frame = toDataFrame({
      fields: [
        category,
        {
          name: 'A',
          type: FieldType.number,
          values: [0, 20],
          config: thresholdConfig(ThresholdsMode.Percentage, [50]),
        },
        { name: 'B', type: FieldType.number, values: [10, 1000], config: constant },
      ],
    });
    expect(lines(frame)[0]).toEqual([10]);
  });

  it('puts a percentage step in the range of the drawn values of a Negative Y field', () => {
    const config = thresholdConfig(ThresholdsMode.Percentage, [50, 80], { transform: GraphTransform.NegativeY });
    expect(
      lines(toDataFrame({ fields: [category, { name: 'A', type: FieldType.number, values: [10, 95], config }] }))
    ).toEqual([[-52.5, -27]]);
  });
});

describe('cartesian: symlog axis', () => {
  it('puts the threshold marks at the symlog positions of the steps', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['a', 'b'] },
        {
          name: 'A',
          type: FieldType.number,
          values: [-40, 9000],
          config: {
            thresholds: {
              mode: ThresholdsMode.Absolute,
              steps: [
                { value: -Infinity, color: 'green' },
                { value: 100, color: 'red' },
              ],
            },
            custom: {
              thresholdsStyle: { mode: GraphThresholdsStyleMode.LineAndArea },
              scaleDistribution: { type: ScaleDistribution.Symlog, log: 10, linearThreshold: 2 },
            },
          },
        },
      ],
    });
    const [series] = build(context([frame], {}, 'line')).series as Array<{
      markLine: { data: Array<{ yAxis: number }> };
      markArea: { data: Array<Array<{ yAxis?: number }>> };
    }>;
    expect(series.markLine.data.map((line) => line.yAxis)).toEqual([toSymlog(100, 2)]);
    expect(series.markArea.data[0][1].yAxis).toBe(toSymlog(100, 2));
  });
});

describe('cartesian scatter: number x axis (#1065)', () => {
  const xyFrame = () =>
    toDataFrame({
      fields: [
        { name: 'host', type: FieldType.string, values: ['a', 'b', 'c'] },
        { name: 'duration', type: FieldType.number, values: [10, 1, 5], config: { unit: 'ms', decimals: 1 } },
        { name: 'size', type: FieldType.number, values: [3, 4, 5] },
        { name: 'count', type: FieldType.number, values: [6, 7, 8] },
      ],
    });

  it('draws each other number field against the first number field, also with a string field', () => {
    const option = build(context([xyFrame()], {}, 'scatter'));
    expect(option.xAxis).toMatchObject({ type: 'value', scale: true });
    expect(option.series).toEqual([
      expect.objectContaining({
        name: 'size',
        type: 'scatter',
        data: [
          [10, 3],
          [1, 4],
          [5, 5],
        ],
      }),
      expect.objectContaining({
        name: 'count',
        type: 'scatter',
        data: [
          [10, 6],
          [1, 7],
          [5, 8],
        ],
      }),
    ]);
  });

  it('gives the x tick labels and the X row of the tooltip the unit and the decimals of the X field', () => {
    const ctx = context([xyFrame()], {}, 'scatter');
    const { xAxis } = build(ctx) as { xAxis: { axisLabel: { formatter: (value: number) => string } } };
    expect(xAxis.axisLabel.formatter(5)).toBe('5.0 ms');
    const model = cartesianChartModule.getTooltipItemModel?.(ctx)?.({
      componentType: 'series',
      seriesIndex: 1,
      dataIndex: 2,
    } as CallbackDataParams);
    expect(model?.rows[0]).toEqual({ label: 'duration', value: '5.0 ms' });
  });

  it('keeps the X field out of the legend', () => {
    const items = cartesianChartModule.buildLegendItems(context([xyFrame()], {}, 'scatter'), []);
    expect(items.map((item) => item.label)).toEqual(['size', 'count']);
  });

  it('shows the name of the X field below the axis, as core XY chart', () => {
    expect(build(context([xyFrame()], {}, 'scatter')).xAxis).toMatchObject({
      name: 'duration',
      nameLocation: 'middle',
    });
  });

  it('gives the first series the first palette color, as core XY chart: the X field takes no color', () => {
    const ctx = context([xyFrame()], {}, 'scatter');
    const palette = theme.visualization.palette.map((name) => theme.visualization.getColorByName(name));
    const items = cartesianChartModule.buildLegendItems(ctx, []);
    expect(items.map((item) => item.color)).toEqual([palette[0], palette[1]]);
    expect(build(ctx).series).toEqual([
      expect.objectContaining({ itemStyle: expect.objectContaining({ color: palette[0] }) }),
      expect.objectContaining({ itemStyle: expect.objectContaining({ color: palette[1] }) }),
    ]);
  });

  it('keeps the category axis for a scatter override on a bar panel', () => {
    const frame = xyFrame();
    frame.fields[2].config = { custom: { seriesType: 'scatter' } };
    expect(build(context([frame])).xAxis).toMatchObject({ type: 'category' });
  });
});

describe('cartesian scatter: number x axis, data issue and line override (#1065)', () => {
  const frame = (fields: Array<{ name: string; values: Array<number | null>; custom?: Record<string, unknown> }>) =>
    toDataFrame({
      fields: fields.map(({ name, values, custom }) => ({
        name,
        type: FieldType.number,
        values,
        config: custom ? { custom } : {},
      })),
    });

  it('gives a data issue when no frame has a second number field, as "No data" of core XY chart', () => {
    const one = context([frame([{ name: 'x', values: [1, 2] }])], {}, 'scatter');
    expect(cartesianChartModule.getDataIssue?.(one)).toMatchObject({ reason: 'scatter-y-field-missing' });
    // Two frames with one number field each have an X field and no series.
    const twoFrames = context(
      [frame([{ name: 'x', values: [1, 2] }]), frame([{ name: 'y', values: [3, 4] }])],
      {},
      'scatter'
    );
    expect(cartesianChartModule.getDataIssue?.(twoFrames)).toMatchObject({ reason: 'scatter-y-field-missing' });
  });

  it('gives no data issue with two number fields, or on a bar panel with one', () => {
    const two = context(
      [
        frame([
          { name: 'x', values: [1, 2] },
          { name: 'y', values: [3, 4] },
        ]),
      ],
      {},
      'scatter'
    );
    expect(cartesianChartModule.getDataIssue?.(two)).toBeUndefined();
    expect(cartesianChartModule.getDataIssue?.(context([frame([{ name: 'x', values: [1, 2] }])]))).toBeUndefined();
  });

  // A line override with a "Connect null values" threshold: the number x axis has an x distance, so the line
  // connects, and the series has no point for the null row.
  const lineFrame = () =>
    frame([
      { name: 'x', values: [1, 2, 3] },
      { name: 'y', values: [5, null, 7], custom: { seriesType: 'line', spanNulls: 10 } },
    ]);

  it('gives no "Connect null values" notice for a line override', () => {
    expect(cartesianChartModule.getNotices?.(context([lineFrame()], {}, 'scatter'))).toEqual([]);
  });

  it('maps the data index of a point back to its frame row', () => {
    const resolve = cartesianChartModule.getTooltipFieldResolver?.(context([lineFrame()], {}, 'scatter'));
    expect(resolve?.({ seriesIndex: 0, dataIndex: 1 })).toMatchObject({ rowIndex: 2 });
  });
});

describe('cartesian scatter: tooltip of a point on the number x axis (#1067)', () => {
  const xyFrame = () =>
    toDataFrame({
      fields: [
        {
          name: 'host',
          type: FieldType.string,
          values: ['web-1', null, 'web-3'],
          config: { mappings: [{ type: MappingType.ValueToText, options: { 'web-1': { text: 'Primary' } } }] },
        },
        { name: 'duration', type: FieldType.number, values: [1, 2, 10], config: { unit: 'ms', decimals: 1 } },
        { name: 'size', type: FieldType.number, values: [5, 8, 30] },
        { name: 'count', type: FieldType.number, values: [12, 9, 22] },
        { name: 'ok', type: FieldType.boolean, values: [true, false, null] },
      ],
    });
  const withConfig = (frames: DataFrame[], fieldConfig: FieldConfigSource) => ({
    ...context([], {}, 'scatter'),
    frames: applyGrafanaFieldDefaults(frames, fieldConfig),
    fieldConfig,
  });
  const hideFrom = (name: string, tooltip: boolean, viz = false) => ({
    matcher: { id: FieldMatcherID.byName, options: name },
    properties: [{ id: 'custom.hideFrom', value: { viz, legend: false, tooltip } }],
  });
  const point = (ctx: ChartContext<CartesianSingleValueSeriesType>, item: Partial<CallbackDataParams>) =>
    cartesianChartModule.getTooltipItemModel?.(ctx)?.({ componentType: 'series', ...item } as CallbackDataParams);
  const rows = (ctx: ChartContext<CartesianSingleValueSeriesType>, seriesIndex: number, dataIndex: number) =>
    point(ctx, { seriesIndex, dataIndex })?.rows.map(({ label, value }) => [label, value]);

  it('has the series name and the point color in the header, as core XY chart', () => {
    const ctx = context([xyFrame()], {}, 'scatter');
    expect(point(ctx, { seriesIndex: 1, dataIndex: 2, color: '#F2CC0C' })?.header).toEqual({
      label: 'count',
      value: '',
      color: '#F2CC0C',
      coordinate: { type: 'number', value: 10, text: '10.0 ms' },
    });
  });

  it('lists X, Y and then the other fields of the row with their display values, and no other series', () => {
    const ctx = context([xyFrame()], {}, 'scatter');
    expect(rows(ctx, 0, 0)).toEqual([
      ['duration', '1.0 ms'],
      ['size', '5'],
      ['host', 'Primary'],
      ['ok', 'true'],
    ]);
    expect(rows(ctx, 1, 1)).toEqual([
      ['duration', '2.0 ms'],
      ['count', '9'],
      ['host', ''],
      ['ok', 'false'],
    ]);
  });

  it('gives the footer the Y field only, so the data links are the links of the Y field', () => {
    const ctx = context([xyFrame()], {}, 'scatter');
    const size = ctx.frames[0].fields[2];
    const model = point(ctx, { seriesIndex: 0, dataIndex: 2 });
    expect(model?.source).toEqual({ field: size, rowIndex: 2 });
    expect(model?.rows.map((row) => row.source)).toEqual([
      undefined,
      { field: size, rowIndex: 2 },
      undefined,
      undefined,
    ]);
  });

  it('leaves out each field with Hide in tooltip, and keeps the header and the other rows for a hidden Y field', () => {
    const fieldConfig = { defaults: {}, overrides: [hideFrom('duration', true), hideFrom('ok', true)] };
    expect(rows(withConfig([xyFrame()], fieldConfig), 0, 0)).toEqual([
      ['size', '5'],
      ['host', 'Primary'],
    ]);
    const hiddenY = withConfig([xyFrame()], { defaults: {}, overrides: [hideFrom('size', true)] });
    const model = point(hiddenY, { seriesIndex: 0, dataIndex: 0 });
    expect(model?.header.label).toBe('size');
    expect(model?.rows.map(({ label }) => label)).toEqual(['duration', 'host', 'ok']);
    expect(model?.source).toEqual({ field: hiddenY.frames[0].fields[2], rowIndex: 0 });
  });

  it('removes the series name from a label with a space, as core stripSeriesName', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'x', type: FieldType.number, values: [1] },
        { name: 'cpu', type: FieldType.number, values: [2] },
        { name: 'cpu host', type: FieldType.string, values: ['a'] },
        { name: 'cpuhost', type: FieldType.string, values: ['b'] },
      ],
    });
    expect(rows(context([frame], {}, 'scatter'), 0, 0)).toEqual([
      ['x', '1'],
      ['cpu', '2'],
      ['host', 'a'],
      ['cpuhost', 'b'],
    ]);
  });

  it('names the series of each frame as the legend does', () => {
    const named = (name: string) => {
      const frame = xyFrame();
      frame.name = name;
      return frame;
    };
    const ctx = context([named('q1'), named('q2')], {}, 'scatter');
    const labels = cartesianChartModule.buildLegendItems(ctx, []).map((item) => item.label);
    expect([0, 1, 2, 3].map((seriesIndex) => point(ctx, { seriesIndex, dataIndex: 0 })?.header.label)).toEqual(labels);
  });

  it('reads the frame row of a point of a line override with a "Connect null values" threshold', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'x', type: FieldType.number, values: [1, 2, 3] },
        {
          name: 'y',
          type: FieldType.number,
          values: [5, null, 7],
          config: { custom: { seriesType: 'line', spanNulls: 10 } },
        },
      ],
    });
    expect(rows(context([frame], {}, 'scatter'), 0, 1)).toEqual([
      ['x', '3'],
      ['y', '7'],
    ]);
  });

  it('leaves a threshold line and a time axis to the tooltip of the other series types', () => {
    const ctx = context([xyFrame()], {}, 'scatter');
    expect(point(ctx, { componentType: 'markLine', seriesIndex: 0, dataIndex: 0 })).toBeUndefined();
    const timeFrame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1, 2] },
        { name: 'size', type: FieldType.number, values: [3, 4] },
      ],
    });
    expect(cartesianChartModule.getTooltipItemModel?.(context([timeFrame], {}, 'scatter'))).toBeUndefined();
    expect(cartesianChartModule.getTooltipItemModel?.(context([xyFrame()], {}, 'line'))).toBeUndefined();
  });

  it('draws the All mode as Single, as core XY chart', () => {
    expect(cartesianChartModule.singleTooltipOnly).toBeInstanceOf(Function);
    const single = cartesianChartModule.singleTooltipOnly as (ctx: ChartContext) => boolean;
    expect(single(context([xyFrame()], {}, 'scatter'))).toBe(true);
    expect(single(context([xyFrame()], {}, 'line'))).toBe(false);
  });
});
