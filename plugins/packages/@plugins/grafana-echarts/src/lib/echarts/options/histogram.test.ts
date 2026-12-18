import {
  ByNamesMatcherMode,
  createTheme,
  DataFrameType,
  dateTime,
  type DataFrame,
  type Field,
  type FieldConfig,
  type FieldConfigSource,
  FieldMatcherID,
  FieldType,
  MappingType,
  toDataFrame,
  type ValueMapping,
} from '@grafana/data';
import {
  AxisColorMode,
  AxisPlacement,
  GraphGradientMode,
  LegendDisplayMode,
  ScaleDistribution,
  StackingMode,
  TooltipDisplayMode,
} from '@grafana/schema';
import { type CustomSeriesOption } from 'echarts';
import { type GridOption, type TopLevelFormatterParams } from 'echarts/types/dist/shared';
import { type ValueAxisBaseOption } from 'echarts/types/src/coord/axisCommonTypes';
import { type YAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { cartesianChartModule } from 'lib/echarts/charts/cartesian';
import { type ChartContext } from 'lib/echarts/charts/types';
import { buildHistogramModel } from 'lib/echarts/converters/histogram';
import { type TooltipModel } from 'lib/echarts/tooltip/types';
import { type PanelOptions } from 'types';
import {
  buildHistogramOption,
  getHistogramFill,
  getHistogramScheme,
  getHistogramSchemeFill,
  getHistogramTopRange,
} from './histogram';
import { buildPanelChartOption } from './panelOption';

const theme = createTheme();
const legend = { showLegend: true, displayMode: LegendDisplayMode.List, placement: 'bottom' as const, calcs: [] };
const noOverrides = { defaults: {}, overrides: [] };

const frame = (fields: Record<string, number[]>, unit?: string): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: Object.values(fields)[0].map((_, i) => 1783137094497 + i) },
      ...Object.entries(fields).map(([name, values]) => ({ name, type: FieldType.number, values, config: { unit } })),
    ],
  });

/** The series of the histogram option. The tooltip models go to `sink`. */
const optionFor = (frames: DataFrame[], options: Partial<PanelOptions> = {}, sink?: (model: TooltipModel) => void) => {
  const option = buildHistogramOption({
    model: buildHistogramModel(frames, { bucketSize: 10 }, theme)!,
    theme,
    options: { legend, ...options } as PanelOptions,
    fieldConfig: noOverrides,
    isGrafanaLegend: true,
    tooltipSink: sink,
  });
  return option.series as CustomSeriesOption[];
};

/** The `[xMin, xMax, base, top, count]` rows of each series. */
const rowsOf = (series: CustomSeriesOption[]) => series.map((entry) => entry.data);

/** The tooltip model of series `seriesIndex` at bucket `dataIndex`. */
const tooltipOf = (frames: DataFrame[], options: Partial<PanelOptions>, seriesIndex: number, dataIndex: number) => {
  const models: TooltipModel[] = [];
  const series = optionFor(frames, options, (model) => models.push(model));
  const { formatter } = series[seriesIndex].tooltip as { formatter: (params: TopLevelFormatterParams) => string };
  formatter({ dataIndex, seriesIndex } as TopLevelFormatterParams);
  return models[0];
};

describe('buildHistogramOption', () => {
  const twoSeries = [frame({ A: [1, 2, 11], B: [3, 12, 13] })];

  it('centers a narrower bar before clipping and preserves the full bucket hover area', () => {
    const renderItem = optionFor(twoSeries, { barWidth: 60 })[0].renderItem!;
    const coordSys = { type: 'cartesian2d', x: 3, y: 0, width: 12, height: 10 };
    const params = {
      context: {},
      dataIndex: 0,
      seriesId: 'A',
      seriesName: 'A',
      seriesIndex: 0,
      coordSys,
      encode: {},
      dataIndexInside: 0,
      dataInsideLength: 2,
      itemPayload: {},
    };
    const api = {
      value: (i: number) => [0, 10, 0, 2, 2][i],
      coord: (point: number[]) => point,
    } as Parameters<typeof renderItem>[1];
    expect(renderItem(params, api)).toMatchObject({
      children: [{ shape: { x: 3, width: 5 } }, { shape: { x: 3, width: 7 }, invisible: true }],
    });
  });

  it('draws each series from zero with Stacking Off', () => {
    expect(rowsOf(optionFor(twoSeries))).toEqual([
      [
        [0, 10, 0, 2, 2],
        [10, 20, 0, 1, 1],
      ],
      [
        [0, 10, 0, 1, 1],
        [10, 20, 0, 2, 2],
      ],
    ]);
  });

  it('starts each series on the top of the series before it with Stacking Normal', () => {
    expect(rowsOf(optionFor(twoSeries, { stacking: StackingMode.Normal }))[1]).toEqual([
      [0, 10, 2, 3, 1],
      [10, 20, 1, 3, 2],
    ]);
  });

  it('divides by the total of the bucket with Stacking 100%', () => {
    const series = optionFor(twoSeries, { stacking: StackingMode.Percent });
    const tops = (rowsOf(series)[1] as number[][]).map((row) => row[3]);
    expect(tops).toEqual([1, 1]);
  });

  it('spans the x axis from the first lower bound to the last upper bound', () => {
    const model = buildHistogramModel(twoSeries, { bucketSize: 10 }, theme)!;
    const option = buildHistogramOption({
      model,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({ type: 'value', min: 0, max: 20, interval: 10 });
  });

  it('puts the x ticks on multiples of the bucket size with a bucket offset, as core xSplits', () => {
    // The buckets are -5 to 5 and 5 to 15. Core starts the ticks at -10, which is out of the range.
    const model = buildHistogramModel(twoSeries, { bucketSize: 10, bucketOffset: 5 }, theme)!;
    const option = buildHistogramOption({
      model,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({
      min: -5,
      max: 15,
      axisTick: { customValues: [0, 10] },
      axisLabel: { customValues: [0, 10] },
    });
    expect(option.xAxis).not.toHaveProperty('interval');
  });

  it.each([
    ['epoch millisecond values', 3600000, [1783145520000, 1783150200000, 1783153800000, 1783158120000]],
    ['values near 1e10', 10, [10000000012, 10000000025, 10000000035, 10000000047]],
  ])('keeps the interval for %s with no bucket offset', (_name, bucketSize, values) => {
    const model = buildHistogramModel([frame({ A: values })], { bucketSize }, theme)!;
    const option = buildHistogramOption({
      model,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({ interval: bucketSize });
    expect(option.xAxis).not.toHaveProperty('axisTick.customValues');
  });

  it('gives each tick in the range for large values with a bucket offset', () => {
    const model = buildHistogramModel(
      [frame({ A: [10000000012, 10000000025, 10000000035, 10000000047] })],
      { bucketSize: 10, bucketOffset: 5 },
      theme
    )!;
    const option = buildHistogramOption({
      model,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({
      min: 10000000005,
      max: 10000000055,
      axisTick: { customValues: [10000000010, 10000000020, 10000000030, 10000000040, 10000000050] },
    });
  });

  it('rotates the x labels with "X tick rotation", and sets no rotation for 0', () => {
    const xAxisFor = (xTickRotate: number) =>
      buildHistogramOption({
        model: buildHistogramModel(twoSeries, { bucketSize: 10 }, theme)!,
        theme,
        options: { legend, xTickRotate } as unknown as PanelOptions,
        fieldConfig: noOverrides,
        isGrafanaLegend: true,
      }).xAxis;
    expect(xAxisFor(-45)).toMatchObject({ axisLabel: { rotate: -45 } });
    expect(xAxisFor(0)).not.toHaveProperty('axisLabel.rotate');
  });

  it('draws buckets of different sizes on a log 2 x axis, with the range of core rangeLog', () => {
    // A sparse native histogram: each bucket is 2 times the bucket below it, and the bucket 3 to 6 has no cell.
    const cells = toDataFrame({
      meta: { type: DataFrameType.HeatmapCells },
      fields: [
        { name: 'xMax', type: FieldType.time, values: [1, 1, 2, 2] },
        { name: 'yMin', type: FieldType.number, values: [0.75, 1.5, 0.75, 6] },
        { name: 'yMax', type: FieldType.number, values: [1.5, 3, 1.5, 12] },
        { name: 'count', type: FieldType.number, values: [1, 2, 3, 4] },
      ],
    });
    const option = buildHistogramOption({
      model: buildHistogramModel([cells], {}, theme)!,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    // The min rounds down and the max rounds up to a power of 2. The interval is an exponent: a tick on each power.
    expect(option.xAxis).toMatchObject({ type: 'log', logBase: 2, min: 0.5, max: 16, interval: 1 });
    expect(rowsOf(option.series as CustomSeriesOption[])[0]).toEqual([
      [0.75, 1.5, 0, 4, 4],
      [1.5, 3, 0, 2, 2],
      [3, 6, 0, 0, 0],
      [6, 12, 0, 4, 4],
    ]);
  });

  it('keeps uniform time buckets linear when their ratios are close to 1', () => {
    const hours = [0, 0.5, 1, 1.2, 2, 2.2, 2.4, 3, 4, 4.2, 5, 6, 6.2, 7, 8, 9];
    const started = hours.map((hour) => 1783137600000 + hour * 3_600_000);
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: started.map((_, i) => 1783137600000 + i * 60_000) },
        { name: 'Started', type: FieldType.number, values: started, config: { unit: 'dateTimeAsIso' } },
      ],
    });
    const option = buildHistogramOption({
      model: buildHistogramModel([frame], { bucketSize: 3_600_000 }, theme)!,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({ type: 'value', min: 1783137600000, max: 1783173600000, interval: 7200000 });
    expect(option.xAxis).not.toHaveProperty('logBase');
    const rows = rowsOf(option.series as CustomSeriesOption[])[0] as number[][];
    expect(rows[0]).toEqual([1783137600000, 1783141200000, 0, 2, 2]);
  });

  it('ignores the tiny zero threshold when it sets the symlog threshold', () => {
    // A native histogram with the default Prometheus zero threshold (2^-128) and 16 exponential buckets.
    const threshold = 2 ** -128;
    const yMin = [-threshold];
    const yMax = [threshold];
    const count = [40];
    for (let i = 0; i < 16; i++) {
      yMin.push(0.001 * 2 ** i);
      yMax.push(0.001 * 2 ** (i + 1));
      count.push(i + 1);
    }
    const cells = toDataFrame({
      meta: { type: DataFrameType.HeatmapCells },
      fields: [
        { name: 'xMax', type: FieldType.time, values: yMin.map(() => 1) },
        { name: 'yMin', type: FieldType.number, values: yMin },
        { name: 'yMax', type: FieldType.number, values: yMax },
        { name: 'count', type: FieldType.number, values: count },
      ],
    });
    const option = buildHistogramOption({
      model: buildHistogramModel([cells], {}, theme)!,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    // The tiny zero bounds map to almost 0, and the positive buckets start at 1, so each bucket spans one axis unit.
    expect(option.xAxis).toMatchObject({ type: 'value', min: 0 });
    const maxBound = yMax[yMax.length - 1];
    expect((option.xAxis as { max: number }).max).toBeCloseTo(1 + Math.log2(maxBound / 0.001), 10);
    const rows = rowsOf(option.series as CustomSeriesOption[])[0] as number[][];
    expect(rows[0].slice(2)).toEqual([0, 40, 40]);
    expect(rows[0][0]).toBeLessThan(0);
    expect(rows[0][1]).toBeGreaterThan(0);
    expect(rows[0][0]).toBeCloseTo(0, 10);
    expect(rows[0][1]).toBeCloseTo(0, 10);
    expect(rows[1]).toEqual([1, 2, 0, 1, 1]);
    for (const [min, max] of rows.slice(1)) {
      expect(max - min).toBeCloseTo(1, 10);
    }
  });

  it('draws six negative and six positive exponential buckets on a symlog x axis', () => {
    // Real Prometheus bounds for schema 1: 2 ** (k / 2), with six buckets on each side and a zero bucket.
    const yMin: number[] = [];
    const yMax: number[] = [];
    const count: number[] = [];
    for (let i = 5; i >= 0; i--) {
      yMin.push(-(2 ** ((i + 1) / 2)));
      yMax.push(-(2 ** (i / 2)));
      count.push(6 - i);
    }
    yMin.push(-1);
    yMax.push(1);
    count.push(40);
    for (let i = 0; i < 6; i++) {
      yMin.push(2 ** (i / 2));
      yMax.push(2 ** ((i + 1) / 2));
      count.push(i + 1);
    }
    const cells = toDataFrame({
      meta: { type: DataFrameType.HeatmapCells },
      fields: [
        { name: 'xMax', type: FieldType.time, values: yMin.map(() => 1) },
        { name: 'yMin', type: FieldType.number, values: yMin },
        { name: 'yMax', type: FieldType.number, values: yMax },
        { name: 'count', type: FieldType.number, values: count },
      ],
    });
    const option = buildHistogramOption({
      model: buildHistogramModel([cells], {}, theme)!,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 800,
    });
    // The lowest bound is close to -7 after the transform. Its float error must not add an empty step at -8.
    expect(option.xAxis).toMatchObject({ type: 'value', min: -7, interval: 2 });
    expect(option.xAxis).not.toHaveProperty('logBase');
    const rows = rowsOf(option.series as CustomSeriesOption[])[0] as number[][];
    const expectedRows = [
      [-7, -6, 1],
      [-6, -5, 2],
      [-5, -4, 3],
      [-4, -3, 4],
      [-3, -2, 5],
      [-2, -1, 6],
      [-1, 1, 40],
      [1, 2, 1],
      [2, 3, 2],
      [3, 4, 3],
      [4, 5, 4],
      [5, 6, 5],
      [6, 7, 6],
    ];
    expect(rows).toHaveLength(expectedRows.length);
    for (const [i, [min, max, count]] of expectedRows.entries()) {
      expect(rows[i][0]).toBeCloseTo(min, 10);
      expect(rows[i][1]).toBeCloseTo(max, 10);
      expect(rows[i].slice(2)).toEqual([0, count, count]);
    }
    const { axisLabel } = option.xAxis as { axisLabel: { formatter: (value: number) => string } };
    expect([-7, 0, 7].map(axisLabel.formatter)).toEqual(['-8', '0', '8']);
  });

  it('keeps the width of a zero bucket that is below the symlog threshold', () => {
    const cellsFor = (positiveMins: number[]) =>
      toDataFrame({
        meta: { type: DataFrameType.HeatmapCells },
        fields: [
          { name: 'xMax', type: FieldType.time, values: positiveMins.map(() => 1) },
          { name: 'yMin', type: FieldType.number, values: [-0.001, ...positiveMins] },
          { name: 'yMax', type: FieldType.number, values: [0.001, ...positiveMins.map((value) => value * 2)] },
          { name: 'count', type: FieldType.number, values: [40, ...positiveMins.map((_, i) => i + 1)] },
        ],
      });
    const optionForCells = (positiveMins: number[]) =>
      buildHistogramOption({
        model: buildHistogramModel([cellsFor(positiveMins)], {}, theme)!,
        theme,
        options: { legend } as unknown as PanelOptions,
        fieldConfig: noOverrides,
        isGrafanaLegend: true,
        plotWidth: 400,
      });

    // The first present positive bucket is 0.004, so the zero bucket is below the threshold and keeps 0.5 axis units.
    const gap = optionForCells([0.004, 0.008]);
    expect(gap.xAxis).toMatchObject({ type: 'value', min: -1, max: 3 });
    const gapRows = rowsOf(gap.series as CustomSeriesOption[])[0] as number[][];
    expect(gapRows[0][0]).toBeCloseTo(-0.25, 10);
    expect(gapRows[0][1]).toBeCloseTo(0.25, 10);

    // Adding the bucket 0.001 to 0.002 lowers the threshold to 0.001, so the same zero bucket is 2 axis units wide.
    const adjacent = optionForCells([0.001, 0.004, 0.008]);
    const adjacentRows = rowsOf(adjacent.series as CustomSeriesOption[])[0] as number[][];
    expect(adjacentRows[0][0]).toBeCloseTo(-1, 10);
    expect(adjacentRows[0][1]).toBeCloseTo(1, 10);
  });

  it('draws exponential buckets that start at 0 on a symlog x axis', () => {
    const cells = toDataFrame({
      meta: { type: DataFrameType.HeatmapCells },
      fields: [
        { name: 'xMax', type: FieldType.time, values: [1, 1, 1, 1] },
        { name: 'yMin', type: FieldType.number, values: [0, 1, 2, 4] },
        { name: 'yMax', type: FieldType.number, values: [1, 2, 4, 8] },
        { name: 'count', type: FieldType.number, values: [1, 2, 3, 4] },
      ],
    });
    const option = buildHistogramOption({
      model: buildHistogramModel([cells], {}, theme)!,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({ type: 'value', min: 0, max: 4, interval: 1 });
    expect(option.xAxis).not.toHaveProperty('logBase');
    expect(rowsOf(option.series as CustomSeriesOption[])[0]).toEqual([
      [0, 1, 0, 1, 1],
      [1, 2, 0, 2, 2],
      [2, 3, 0, 3, 3],
      [3, 4, 0, 4, 4],
    ]);
  });

  it('keeps a linear x axis for buckets of different sizes with a lower bound of 0', () => {
    // A bucket at 0 has no position on a log axis.
    const buckets = toDataFrame({
      fields: [
        { name: 'xMin', type: FieldType.number, values: [0, 1, 3] },
        { name: 'xMax', type: FieldType.number, values: [1, 3, 7] },
        { name: 'count', type: FieldType.number, values: [1, 2, 3] },
      ],
    });
    const option = buildHistogramOption({
      model: buildHistogramModel([buckets], {}, theme)!,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({ type: 'value', min: 0, max: 7 });
    expect(option.xAxis).not.toHaveProperty('logBase');
    expect(option.xAxis).not.toHaveProperty('interval');
  });

  describe('the field min and max, as core prepConfig', () => {
    const limited = (config: { min?: number; max?: number }) =>
      toDataFrame({ fields: [{ name: 'A', type: FieldType.number, values: [1, 2, 11, 25], config }] });
    const optionOf = (config: { min?: number; max?: number }) =>
      buildHistogramOption({
        model: buildHistogramModel([limited(config)], { bucketSize: 10 }, theme)!,
        theme,
        options: { legend } as unknown as PanelOptions,
        fieldConfig: noOverrides,
        isGrafanaLegend: true,
        plotWidth: 400,
      });

    it('rounds the min up and the max down to a multiple of the bucket size', () => {
      expect(optionOf({ min: 5, max: 25 }).xAxis).toMatchObject({ min: 10, max: 20, interval: 10 });
    });

    it('adds one bucket when the max is the lower bound of the last bucket, as core', () => {
      expect(optionOf({ max: 20 }).xAxis).toMatchObject({ min: 0, max: 30 });
      expect(optionOf({ max: 19 }).xAxis).toMatchObject({ min: 0, max: 10 });
    });

    it('keeps the upper bound of the last bucket when only the min is set', () => {
      expect(optionOf({ min: 5 }).xAxis).toMatchObject({ min: 10, max: 30 });
    });

    it('gives the buckets out of the range no bar, so they do not change the count axis', () => {
      const [rows] = rowsOf(optionOf({ min: 5, max: 25 }).series as CustomSeriesOption[]);
      expect(rows).toEqual([
        [0, 10, 0, 0, 0],
        [10, 20, 0, 1, 1],
        [20, 30, 0, 0, 0],
      ]);
    });
  });

  it('gives no more than 50 x ticks when the plot width is not known', () => {
    // Two buckets of size 1, 1000 buckets apart: one tick for each bucket would give 1001 ticks.
    const model = buildHistogramModel([frame({ A: [0.5, 1000.5] })], { bucketSize: 1 }, theme)!;
    const option = buildHistogramOption({
      model,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: undefined,
    });
    expect(option.xAxis).toMatchObject({ min: 0, max: 1001, interval: 21 });
  });
});

// Core draws buckets with names on an ordinal x axis: bucket `i` is from position `i` to `i + 1`, the axis ends
// at the last position, and each position has a tick with the name of its lower bound (`isOrdinalX`).
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/histogram/Histogram.tsx
// Core reads the stacking, the fill and the line width from each count field (`prepConfig`, `preparePlotData2`).
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/histogram/Histogram.tsx
describe('histogram field settings', () => {
  /** One frame with a field for each entry, with its custom field config. */
  const customFrame = (fields: Array<[string, number[], Record<string, unknown>]>): DataFrame =>
    toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: fields[0][1].map((_, i) => 1783137094497 + i) },
        ...fields.map(([name, values, custom]) => ({ name, type: FieldType.number, values, config: { custom } })),
      ],
    });
  const stack = (mode: StackingMode, group = 'A') => ({ stacking: { mode, group } });
  const noPanelOptions: Partial<PanelOptions> = {};

  it('stacks the fields of each stacking group on their own, as core getStackingGroups', () => {
    const frames = [
      customFrame([
        ['A', [1, 2, 11], stack(StackingMode.Normal)],
        ['B', [3, 12, 13], stack(StackingMode.Normal, 'B')],
        ['C', [4, 14, 15], stack(StackingMode.Normal)],
        ['D', [5, 16, 17], stack(StackingMode.Normal, 'B')],
      ]),
    ];
    const [a, b, c, d] = rowsOf(optionFor(frames));
    // Group A: C is on A. Group B: D is on B. A and B start at 0.
    expect(a).toEqual([
      [0, 10, 0, 2, 2],
      [10, 20, 0, 1, 1],
    ]);
    expect(b).toEqual([
      [0, 10, 0, 1, 1],
      [10, 20, 0, 2, 2],
    ]);
    expect(c).toEqual([
      [0, 10, 2, 3, 1],
      [10, 20, 1, 3, 2],
    ]);
    expect(d).toEqual([
      [0, 10, 1, 2, 1],
      [10, 20, 2, 4, 2],
    ]);
  });

  it('divides by the total of the bucket in the group with Stacking 100%, and keeps the count axis for a mix', () => {
    const frames = [
      customFrame([
        ['A', [1, 2, 11], stack(StackingMode.Percent)],
        ['B', [3, 12, 13], stack(StackingMode.Percent)],
        ['C', [4, 14, 15], stack(StackingMode.None)],
      ]),
    ];
    const option = buildHistogramOption({
      model: buildHistogramModel(frames, { bucketSize: 10 }, theme)!,
      theme,
      options: { legend, ...noPanelOptions } as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
    });
    const [a, b, c] = rowsOf(option.series as CustomSeriesOption[]) as number[][][];
    expect(a.map((row) => row[3])).toEqual([2 / 3, 1 / 3]);
    expect(b.map((row) => row[3])).toEqual([1, 1]);
    expect(c.map((row) => row[3])).toEqual([1, 2]);
    expect(option.yAxis).toEqual(expect.objectContaining({ minInterval: 1 }));
    expect(option.yAxis).not.toEqual(expect.objectContaining({ max: 1 }));
  });

  // The Axis options of the first count field set the count axis (#411).
  describe('the Axis options', () => {
    const yAxisOf = (
      custom: Record<string, unknown>,
      config: FieldConfig = {},
      second?: Record<string, unknown>,
      plotHeight?: number
    ) => {
      const fields: Parameters<typeof customFrame>[0] = [['A', [1, 2, 11], custom]];
      if (second) {
        fields.push(['B', [3, 4, 12], second]);
      }
      const frames = [customFrame(fields)];
      frames[0].fields[1].config = { ...frames[0].fields[1].config, ...config };
      const option = buildHistogramOption({
        model: buildHistogramModel(frames, { bucketSize: 10 }, theme)!,
        theme,
        options: { legend, ...noPanelOptions } as PanelOptions,
        fieldConfig: noOverrides,
        isGrafanaLegend: true,
        plotHeight,
      });
      const color = (option.series as CustomSeriesOption[])[0].itemStyle?.color;
      return { yAxis: option.yAxis as ValueAxisBaseOption & YAXisOption, grid: option.grid as GridOption, color };
    };
    const range = (yAxis: ValueAxisBaseOption) => {
      const end = (bound: unknown) => (typeof bound === 'function' ? bound({ min: 0, max: 2 }) : bound);
      return [end(yAxis.min), end(yAxis.max)];
    };

    it('draws the count axis on the left, with grid lines and no name, with no Axis option', () => {
      const { yAxis } = yAxisOf({});
      expect(yAxis).toEqual(expect.objectContaining({ type: 'value', position: 'left', minInterval: 1 }));
      expect(yAxis.splitLine?.show).toBe(true);
      expect(yAxis.name).toBeUndefined();
      // The axis includes zero, and fits the counts.
      expect(yAxis.scale).toBe(false);
      expect(range(yAxis)).toEqual([undefined, undefined]);
    });

    it('applies Placement, Label, Width, Show grid lines, Color and Show border', () => {
      const { yAxis, grid, color } = yAxisOf({
        axisPlacement: AxisPlacement.Right,
        axisLabel: 'Requests',
        axisWidth: 80,
        axisGridShow: false,
        axisColorMode: AxisColorMode.Series,
        axisBorderShow: true,
      });
      expect(yAxis).toEqual(expect.objectContaining({ position: 'right', name: 'Requests' }));
      // The label box of the width 80, for an axis with a name (`AXIS_WIDTH_SPACE` in `yAxes.ts`).
      expect(yAxis.axisLabel).toEqual(expect.objectContaining({ width: 53, color }));
      expect(yAxis.splitLine?.show).toBe(false);
      // The line is on the axis side, not where x is 0.
      expect(yAxis.axisLine).toEqual({ show: true, onZero: false, lineStyle: { color } });
      // The grid keeps space for the axis name.
      expect(grid.right).toBeGreaterThan(yAxisOf({ axisPlacement: AxisPlacement.Right }).grid.right as number);
    });

    it('draws no axis labels with Placement Hidden', () => {
      expect(yAxisOf({ axisPlacement: AxisPlacement.Hidden }).yAxis.axisLabel).toEqual(
        expect.objectContaining({ show: false })
      );
    });

    it('draws no border, no ticks and no name with Placement Hidden and Show border', () => {
      const { yAxis } = yAxisOf({ axisPlacement: AxisPlacement.Hidden, axisBorderShow: true, axisLabel: 'Requests' });
      expect(yAxis.axisLine?.show).not.toBe(true);
      expect(yAxis.axisTick?.show).toBe(false);
      expect(yAxis.name).toBeUndefined();
    });

    it('keeps space in the grid for the labels and the name of the axis, also on the left', () => {
      const named = { containLabel: false, outerBoundsMode: 'same', outerBoundsContain: 'all' };
      expect(yAxisOf({ axisLabel: 'Requests' }).grid).toEqual(expect.objectContaining(named));
      expect(yAxisOf({}).grid).toEqual(expect.objectContaining({ containLabel: true }));
    });

    it('uses the Placement of any count field, and the other options of the first count field', () => {
      const { yAxis } = yAxisOf({ axisLabel: 'First' }, {}, { axisPlacement: AxisPlacement.Right, axisLabel: 'B' });
      expect(yAxis).toEqual(expect.objectContaining({ position: 'right', name: 'First' }));
    });

    it('extends the count axis to Soft max', () => {
      expect(range(yAxisOf({ axisSoftMax: 50 }).yAxis)).toEqual([undefined, 50]);
      // A soft limit in the range of the counts does not change the axis.
      expect(range(yAxisOf({ axisSoftMax: 1 }).yAxis)).toEqual([undefined, 2]);
    });

    it('does not read Scale, Centered zero, Soft min, and the field min and max, which are the x range', () => {
      const { yAxis } = yAxisOf(
        { scaleDistribution: { type: ScaleDistribution.Log, log: 10 }, axisCenteredZero: true, axisSoftMin: -5 },
        { min: 0, max: 10 }
      );
      expect(yAxis.type).toBe('value');
      expect(range(yAxis)).toEqual([undefined, undefined]);
    });

    it('keeps the axis at 0 to 100% with Stacking 100%', () => {
      const { yAxis } = yAxisOf({ ...stack(StackingMode.Percent), axisSoftMax: 50 });
      expect(range(yAxis)).toEqual([0, 1]);
      expect(range(yAxisOf({ ...stack(StackingMode.Percent) }, {}, undefined, 330).yAxis)).toEqual([0, 1]);
    });

    // The bar tops are 2 and 1. Core pads 10% of that range above the highest bar (#1001).
    it('pads the count axis above the highest bar as core, with whole ticks, when the plot height is known', () => {
      const { yAxis } = yAxisOf({}, {}, undefined, 330);
      expect(range(yAxis)).toEqual([undefined, 2.1]);
      expect(yAxis.axisTick?.customValues).toEqual([0, 1, 2]);
      expect(yAxis.axisLabel?.customValues).toEqual([0, 1, 2]);
      // A Soft max above the bars is the end of the axis. A Soft max below them does not remove the pad.
      expect(range(yAxisOf({ axisSoftMax: 50 }, {}, undefined, 330).yAxis)).toEqual([undefined, 50]);
      expect(range(yAxisOf({ axisSoftMax: 1 }, {}, undefined, 330).yAxis)).toEqual([undefined, 2.1]);
    });

    /** The count axis of a frame that has buckets, at a plot height of 330 px. */
    const bucketAxisOf = (counts: Record<string, number[]>, fieldConfig: FieldConfigSource = noOverrides) => {
      const buckets = toDataFrame({
        fields: [
          { name: 'xMin', type: FieldType.number, values: [0, 1, 2] },
          { name: 'xMax', type: FieldType.number, values: [1, 2, 3] },
          ...Object.entries(counts).map(([name, values]) => ({ name, type: FieldType.number, values })),
        ],
      });
      const option = buildHistogramOption({
        model: buildHistogramModel([buckets], {}, theme)!,
        theme,
        options: { legend } as unknown as PanelOptions,
        fieldConfig,
        isGrafanaLegend: true,
        plotHeight: 330,
      });
      return option.yAxis as ValueAxisBaseOption & YAXisOption;
    };
    const labelsOf = (yAxis: ValueAxisBaseOption) => {
      const format = yAxis.axisLabel?.formatter as (value: number) => string;
      return (yAxis.axisLabel?.customValues as number[]).map(format);
    };

    it('uses the ticks of core, with decimals, for counts that are not whole numbers', () => {
      const yAxis = bucketAxisOf({ count: [0.2, 0.5, 0.1] });
      expect(range(yAxis)).toEqual([undefined, 0.54]);
      expect(yAxis.axisTick?.customValues).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
      expect(labelsOf(yAxis)).toEqual(['0', '0.1', '0.2', '0.3', '0.4', '0.5']);
      // The end of the axis is not a tick. Its label is empty, so ECharts keeps no space for it.
      expect((yAxis.axisLabel?.formatter as (value: number) => string)(0.54)).toBe('');
    });

    // Regression: the tick step of these counts is below 1e-12, and the loop of the ticks did not end.
    it('draws ticks for counts below 1e-12', () => {
      const yAxis = bucketAxisOf({ count: [0, 1e-12, 0] });
      expect(range(yAxis)).toEqual([undefined, 1.1e-12]);
      expect(yAxis.axisTick?.customValues).toEqual([0, 2e-13, 4e-13, 6e-13, 8e-13, 1e-12]);
      expect(labelsOf(yAxis).every((label) => label !== '')).toBe(true);
    });

    it('does not count a hidden series for the pad', () => {
      const hideHigh = {
        defaults: {},
        overrides: [
          {
            __systemRef: 'hideSeriesFrom',
            matcher: { id: FieldMatcherID.byNames, options: { mode: ByNamesMatcherMode.exclude, names: ['low'] } },
            properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: true } }],
          },
        ],
      };
      const counts = { low: [1, 2, 1], high: [10, 20, 10] };
      expect(range(bucketAxisOf(counts))).toEqual([undefined, 22]);
      // The tops of `low` are 1 and 2: the pad is 10% of that range.
      expect(range(bucketAxisOf(counts, hideHigh))).toEqual([undefined, 2.1]);
    });

    it('keeps the axis of ECharts when each count is 0', () => {
      const yAxis = bucketAxisOf({ count: [0, 0, 0] });
      expect(range(yAxis)).toEqual([undefined, undefined]);
      expect(yAxis.axisTick?.customValues).toBeUndefined();
    });
  });

  it('uses the stacking of the field before the panel option', () => {
    const frames = [
      customFrame([
        ['A', [1, 2, 11], stack(StackingMode.None)],
        ['B', [3, 12, 13], {}],
      ]),
    ];
    const [, b] = rowsOf(optionFor(frames, { stacking: StackingMode.Normal }));
    // B stacks with the panel option, but A stacks with nothing, so B starts at 0.
    expect((b as number[][]).map((row) => row[2])).toEqual([0, 0]);
  });
});

describe('getHistogramFill', () => {
  const plot = { y: 10, height: 100 };
  const style = (gradientMode: GraphGradientMode, fillOpacity = 50) => ({
    stacking: StackingMode.None,
    group: 'A',
    fillOpacity,
    lineWidth: 1,
    gradientMode,
  });
  const gradient = (colorStops: unknown) => ({ type: 'linear', x: 0, y: 10, x2: 0, y2: 110, colorStops, global: true });

  it('fills with the color at the fill opacity and a solid border for None, and for Scheme with no colors', () => {
    for (const mode of [GraphGradientMode.None, GraphGradientMode.Scheme]) {
      expect(getHistogramFill('#ff0000', style(mode), theme, plot)).toEqual({ fill: '#ff000080', stroke: '#ff0000' });
    }
  });

  it('fills with a gradient to transparent over the plot for Opacity, with a solid border', () => {
    expect(getHistogramFill('#ff0000', style(GraphGradientMode.Opacity), theme, plot)).toEqual({
      fill: gradient([
        { offset: 0, color: '#ff000080' },
        { offset: 1, color: '#ff000000' },
      ]),
      stroke: '#ff0000',
    });
  });

  it('fills and borders with a hue gradient over the plot for Hue', () => {
    const { fill, stroke } = getHistogramFill('#ff0000', style(GraphGradientMode.Hue), theme, plot);
    expect(fill).toEqual(gradient([expect.objectContaining({ offset: 0 }), expect.objectContaining({ offset: 1 })]));
    expect(stroke).toEqual(gradient([expect.objectContaining({ offset: 0 }), expect.objectContaining({ offset: 1 })]));
    // The fill has the fill opacity, and the border is solid.
    expect(typeof fill === 'object' && fill.colorStops[0].color).toMatch(/0\.5\)$/);
    expect(typeof stroke === 'object' && stroke.colorStops[0].color).toMatch(/^#/);
  });
});

describe('getHistogramSchemeFill', () => {
  // A count axis from 0 (y 110) to 10 (y 10).
  const toPx = (count: number) => 110 - count * 10;

  it('puts the colors of a scheme over the range of the bar tops, with the fill opacity on the fill only', () => {
    const scheme = {
      stops: [
        [0, '#00ff00'],
        [1, '#ff0000'],
      ] as Array<[number, string]>,
      discrete: false,
      range: {},
    };
    const { fill, stroke } = getHistogramSchemeFill(scheme, 50, [0, 10], [2, 8], toPx);
    expect(stroke).toEqual({
      type: 'linear',
      x: 0,
      y: 90,
      x2: 0,
      y2: 30,
      global: true,
      colorStops: [
        { offset: 0, color: '#00ff00' },
        { offset: 1, color: '#ff0000' },
      ],
    });
    expect(fill).toEqual({
      ...stroke,
      colorStops: [
        { offset: 0, color: '#00ff0080' },
        { offset: 1, color: '#ff000080' },
      ],
    });
  });

  it('puts the colors over the range of the axis when all bars have one height', () => {
    const scheme = {
      stops: [
        [0, '#00ff00'],
        [1, '#ff0000'],
      ] as Array<[number, string]>,
      discrete: false,
      range: {},
    };
    expect(getHistogramSchemeFill(scheme, 50, [0, 10], [5, 5], toPx).stroke).toMatchObject({ y: 110, y2: 10 });
  });

  it('draws a band for each threshold step, from the count of the step', () => {
    const scheme = {
      stops: [
        [-Infinity, '#00ff00'],
        [5, '#ff0000'],
      ] as Array<[number, string]>,
      discrete: true,
    };
    const { stroke } = getHistogramSchemeFill(scheme, 50, [0, 10], [2, 8], toPx);
    expect(stroke).toMatchObject({
      y: 110,
      y2: 60,
      colorStops: [
        { offset: 0, color: '#00ff00' },
        { offset: 1, color: '#00ff00' },
        { offset: 1, color: '#ff0000' },
      ],
    });
  });
});

describe('getHistogramTopRange', () => {
  // `[xMin, xMax, base, top, count]` rows of two fields.
  const rows = [
    [
      [0, 1, 0, 2, 2],
      [1, 2, 0, 4, 4],
    ],
    [
      [0, 1, 0, 1, 1],
      [1, 2, 0, 9, 9],
    ],
  ];

  const all = () => true;

  it('gives the lowest and the highest bar top of the shown fields', () => {
    expect(getHistogramTopRange(rows, () => true, all)).toEqual([1, 9]);
    expect(getHistogramTopRange(rows, (i) => i === 0, all)).toEqual([2, 4]);
  });

  it('leaves out a bucket that is out of the x range, and keeps an empty bucket that is in it', () => {
    // The third bucket has a top of 0: it is out of the x range, or it is empty.
    const withZero = [
      [
        [0, 1, 0, 4, 4],
        [1, 2, 0, 9, 9],
        [2, 3, 0, 0, 0],
      ],
    ];
    expect(
      getHistogramTopRange(
        withZero,
        () => true,
        (j) => j < 2
      )
    ).toEqual([4, 9]);
    expect(getHistogramTopRange(withZero, () => true, all)).toEqual([0, 9]);
  });

  it('reads more bars than a function call has arguments', () => {
    const many = [Array.from({ length: 200_000 }, (_, j) => [j, j + 1, 0, j, j])];
    expect(getHistogramTopRange(many, () => true, all)).toEqual([0, 199_999]);
  });
});

describe('getHistogramScheme', () => {
  const field = (custom: Record<string, unknown>): Field => ({
    name: 'A',
    type: FieldType.number,
    values: [1],
    config: { color: { mode: 'continuous-GrYlRd' }, custom },
  });

  it('gives the scheme of the gradient mode Scheme, also with a saved Symlog scale', () => {
    const scheme = getHistogramScheme(field({ gradientMode: GraphGradientMode.Scheme }), theme);
    expect(scheme?.stops.length).toBeGreaterThan(1);
    const symlog = { gradientMode: GraphGradientMode.Scheme, scaleDistribution: { type: ScaleDistribution.Symlog } };
    expect(getHistogramScheme(field(symlog), theme)).toEqual(scheme);
  });

  it('gives no scheme for another gradient mode', () => {
    expect(getHistogramScheme(field({ gradientMode: GraphGradientMode.Hue }), theme)).toBeUndefined();
  });
});

describe('histogram with buckets that have names', () => {
  const leFrame = toDataFrame({
    meta: { type: DataFrameType.HeatmapRows },
    fields: [
      { name: 'time', type: FieldType.time, values: [1, 2] },
      { name: '0.1', type: FieldType.number, values: [1, 2] },
      { name: '1', type: FieldType.number, values: [3, 4] },
      { name: '+Inf', type: FieldType.number, values: [0, 1] },
    ],
  });
  const ordinalOption = (options: Partial<PanelOptions> = {}, sink?: (model: TooltipModel) => void) =>
    buildHistogramOption({
      model: buildHistogramModel([leFrame], {}, theme)!,
      theme,
      options: { legend, ...options } as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
      tooltipSink: sink,
    });

  it('puts bucket i from position i to i + 1', () => {
    expect(rowsOf(ordinalOption().series as CustomSeriesOption[])).toEqual([
      [
        [0, 1, 0, 3, 3],
        [1, 2, 0, 7, 7],
        [2, 3, 0, 1, 1],
        [3, 4, 0, 0, 0],
      ],
    ]);
  });

  it('ends the x axis at the last position, with a tick for each position', () => {
    expect(ordinalOption().xAxis).toMatchObject({ type: 'value', min: 0, max: 3, interval: 1 });
  });

  it('does not read the field min and max, as core with isOrdinalX', () => {
    const model = buildHistogramModel([leFrame], {}, theme)!;
    model.counts[0].config = { ...model.counts[0].config, min: 1, max: 2 };
    const option = buildHistogramOption({
      model,
      theme,
      options: { legend } as unknown as PanelOptions,
      fieldConfig: noOverrides,
      isGrafanaLegend: true,
      plotWidth: 400,
    });
    expect(option.xAxis).toMatchObject({ min: 0, max: 3, interval: 1 });
    expect(rowsOf(option.series as CustomSeriesOption[])).toEqual(
      rowsOf(ordinalOption().series as CustomSeriesOption[])
    );
  });

  it('labels each tick with the name of the lower bound of its bucket', () => {
    const { axisLabel } = ordinalOption().xAxis as { axisLabel: { formatter: (value: number) => string } };
    expect([0, 1, 2, 3].map(axisLabel.formatter)).toEqual(['0', '0.1', '1', '+Inf']);
  });

  it('gives the bucket names in the tooltip header', () => {
    const models: TooltipModel[] = [];
    const [series] = ordinalOption({}, (model) => models.push(model)).series as CustomSeriesOption[];
    const { formatter } = series.tooltip as { formatter: (params: TopLevelFormatterParams) => string };
    formatter({ dataIndex: 1, seriesIndex: 0 } as TopLevelFormatterParams);
    expect(models[0].header).toEqual({ label: 'Bucket', value: '0.1 - 1' });
  });
});

describe('histogram tooltip', () => {
  const frames = [frame({ A: [1, 2, 11], B: [3, 12, 13] })];

  it('gives the bucket range in the header and the hovered count in Single mode', () => {
    const model = tooltipOf(frames, {}, 1, 1);
    expect(model.header).toEqual({ label: 'Bucket', value: '10 - 20', coordinate: { type: 'number', value: 10 } });
    expect(model.rows.map(({ label, value, rawValue }) => [label, value, rawValue])).toEqual([['B', '2', 2]]);
    expect(model.source?.rowIndex).toBe(1);
  });

  it('lists the count of each series in the bucket in "All" mode', () => {
    const model = tooltipOf(frames, { tooltip: { mode: TooltipDisplayMode.Multi } as never }, 1, 0);
    expect(model.rows.map(({ label, value, emphasis }) => [label, value, emphasis])).toEqual([
      ['A', '2', false],
      ['B', '1', true],
    ]);
  });

  // Core changes a count of 0 to null (`preparePlotData` in `Histogram.tsx`), so a value mapping of 0 does not
  // apply. The row shows the "No value" text, or the row is not shown (`getFieldDisplayItems`).
  describe('a count of 0', () => {
    const multi = { tooltip: { mode: TooltipDisplayMode.Multi } as never };
    const zeroMapping: ValueMapping[] = [{ type: MappingType.ValueToText, options: { '0': { text: 'zero' } } }];
    const withConfig = (config: FieldConfig) =>
      toDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: [1, 2, 3] },
          { name: 'A', type: FieldType.number, values: [1, 2, 11], config },
          { name: 'B', type: FieldType.number, values: [12, 13, 14], config },
        ],
      });

    it('shows the "No value" text of the field, not the value mapping of 0', () => {
      const model = tooltipOf([withConfig({ mappings: zeroMapping, noValue: 'none' })], multi, 0, 0);
      expect(model.rows.map(({ label, value }) => [label, value])).toEqual([
        ['A', '2'],
        ['B', 'none'],
      ]);
    });

    it('shows no row for a field with no "No value" text', () => {
      const model = tooltipOf([withConfig({ mappings: zeroMapping })], multi, 0, 0);
      expect(model.rows.map(({ label, value }) => [label, value])).toEqual([['A', '2']]);
    });
  });

  it('formats the bucket range with the unit of the bucketed field', () => {
    const model = tooltipOf([frame({ A: [100, 250] }, 'ms')], {}, 0, 0);
    expect(model.header.value).toBe('100 ms - 110 ms');
  });
});

describe('the histogram series type in the panel option', () => {
  const ctx = (options: Partial<PanelOptions>, seriesType: ChartContext['seriesType'] = 'histogram'): ChartContext => ({
    frames: [frame({ A: [1, 2, 11] })],
    theme,
    timeZone: 'utc',
    timeRange: { from: dateTime(1783137094497), to: dateTime(1783147894497), raw: { from: 'now-3h', to: 'now' } },
    options: { legend, bucketSize: 10, ...options } as PanelOptions,
    seriesType,
    formatValue: (value) => ({ text: String(value) }),
    replaceVariables: (value: string) => value,
    fieldConfig: noOverrides,
  });

  it('draws custom bar series on a value x axis, also for frames with a time field', () => {
    const option = buildPanelChartOption(ctx({}), { isGrafanaLegend: true })!;
    expect(option.xAxis).toMatchObject({ type: 'value' });
    expect((option.series as CustomSeriesOption[]).map((entry) => entry.type)).toEqual(['custom']);
    // No drag-to-zoom brush: the x axis is not a time axis.
    expect(option.brush).toBeUndefined();
  });

  it('uses the tooltip of each bar in "All" mode, which lists every count of the bucket', () => {
    const option = buildPanelChartOption(ctx({ tooltip: { mode: TooltipDisplayMode.Multi } as never }), {
      isGrafanaLegend: true,
    })!;
    expect(option.tooltip).toMatchObject({ trigger: 'item' });
  });

  it('lists one legend item for each series', () => {
    const items = cartesianChartModule.buildLegendItems(ctx({}), []);
    expect(items.map((item) => item.label)).toEqual(['A']);
  });

  it('draws the normal chart for another series type', () => {
    const option = buildPanelChartOption(ctx({}, 'line'), { isGrafanaLegend: true })!;
    expect(option.xAxis).toMatchObject({ type: 'time' });
  });
});
