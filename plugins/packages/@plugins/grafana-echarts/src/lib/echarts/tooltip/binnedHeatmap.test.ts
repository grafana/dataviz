import { createTheme, type Field, FieldType, type ValueFormatter } from '@grafana/data';
import { type TopLevelFormatterParams } from 'echarts/types/dist/shared';
import { type BinnedHeatmapCell, type BinnedHeatmapData } from 'lib/echarts/converters/binnedHeatmap';
import { buildBinnedHeatmapSyncedTooltip, buildBinnedHeatmapTooltipModel } from 'lib/echarts/tooltip/binnedHeatmap';
import { type BinnedHeatmapTooltipContext } from 'lib/echarts/tooltip/types';

const valueField: Field<number> = { name: 'value', type: FieldType.number, values: [], config: {} };

const baseData = (overrides: Partial<BinnedHeatmapData>): BinnedHeatmapData => ({
  cells: [],
  ordinalRows: false,
  valueMin: 0,
  valueMax: 1,
  yMin: 0,
  yMax: 1,
  xIsTime: true,
  yBuckets: [],
  yLabelPlacement: 'bound',
  valueField,
  valueName: 'Value',
  ...overrides,
});

describe('buildBinnedHeatmapTooltipModel', () => {
  const theme = createTheme();
  // Mirrors getValueFormatter: empty values (null/undefined/NaN) render No value text.
  const formatValue: ValueFormatter = (value) => ({ text: value == null || Number.isNaN(value) ? 'null' : `${value}` });
  const ctx = { theme, timeZone: 'utc', formatValue };
  // Encoded cell tuple: [xStart, yStart, xEnd, yEnd, value].
  const asParams = (tuple: Array<number | null>, extra: object = {}) =>
    ({ value: tuple, ...extra }) as unknown as TopLevelFormatterParams;
  const rowsOf = (
    data: BinnedHeatmapData,
    params: TopLevelFormatterParams,
    context: BinnedHeatmapTooltipContext = ctx
  ) => buildBinnedHeatmapTooltipModel(data, context)(params).rows.map(({ label, value }) => [label, value]);

  it('formats the x header as time', () => {
    const model = buildBinnedHeatmapTooltipModel(baseData({}), ctx)(asParams([0, 10, 60000, 20, 7]));

    // xStart = 0 -> unix epoch in the forced-UTC test timezone.
    expect(model.header?.value).toContain('1970-01-01 00:00:00');
  });

  it('formats a numeric x header when the axis is not time', () => {
    const model = buildBinnedHeatmapTooltipModel(baseData({ xIsTime: false }), ctx)(asParams([5, 0, 6, 1, 3]));

    expect(model.header?.value).toBe('5');
  });

  it('shows the end of the cell in the header of a heatmap-cells frame, with the same coordinate', () => {
    const data = baseData({ xIsTime: false, xHeaderAtEnd: true });
    const { header } = buildBinnedHeatmapTooltipModel(data, ctx)(asParams([5, 0, 6, 1, 3]));

    // The Renderer sends both in one message: the text and the coordinate must be the same point.
    expect(header).toMatchObject({ value: '6', coordinate: { value: 6 } });
  });

  it('shows the value with its name and the numeric bounds of the bucket', () => {
    const data = baseData({ valueName: 'Requests', yBuckets: [{ start: 10, end: 20, label: '20' }] });

    expect(rowsOf(data, asParams([0, 10, 60000, 20, 7]))).toEqual([
      ['Requests', '7'],
      ['Bucket', '10-20'],
    ]);
  });

  it('shows the labels of the bounds of an ordinal bucket', () => {
    const data = baseData({ yBuckets: [{ start: 1, end: 2, label: '0.5', boundLabels: ['0.1', '0.5'] }] });

    expect(rowsOf(data, asParams([0, 1, 60000, 2, 7]))).toContainEqual(['Bucket', '0.1-0.5']);
  });

  it('shows only the label of a bucket with its label at the center', () => {
    const data = baseData({
      cells: [{ xStart: 0, xEnd: 60000, yStart: 1, yEnd: 2, value: 7, field: valueField, rowIndex: 0 }],
      yBuckets: [{ start: 1, end: 2, label: '0.5', boundLabels: ['0.5'] }],
    });
    const params = asParams([0, 1, 60000, 2, 7], { dataIndex: 0 });

    expect(rowsOf(data, params)).toEqual([
      ['Value', '7'],
      ['', '0.5'],
    ]);
    expect(rowsOf(data, params, { ...ctx, allBuckets: true })).toEqual([['0.5', '7']]);
  });

  it('shows the name of a row that a field name labels', () => {
    const data = baseData({ yBuckets: [{ start: 0, end: 1, label: 'pod-a', isName: true }] });

    expect(rowsOf(data, asParams([0, 0, 60000, 1, 7]))).toContainEqual(['Name', 'pod-a']);
  });

  it('formats the bounds with the Y formatter', () => {
    const formatY = (bound: number | string) => `${bound} ms`;

    expect(rowsOf(baseData({}), asParams([0, 100, 1, 200, 9]), { ...ctx, formatY })).toContainEqual([
      'Bucket',
      '100 ms-200 ms',
    ]);
  });

  it('shows the duration when the x field has an interval', () => {
    expect(rowsOf(baseData({ xInterval: 60000 }), asParams([0, 0, 60000, 1, 7]))).toContainEqual(['Duration', '1 m']);
    expect(rowsOf(baseData({}), asParams([0, 0, 60000, 1, 7]))).toHaveLength(2);
  });

  it('routes null cells through the field formatter for its No value text', () => {
    // The representative formatter (stub) emits the field's No value text; in
    // production this is `config.noValue` (default '-'). See getValueFormatter.
    expect(rowsOf(baseData({ xIsTime: false }), asParams([0, 0, 1, 1, null]))[0]).toEqual(['Value', 'null']);
  });

  describe('All mode', () => {
    const cell = (xStart: number, yStart: number, value: number | null): BinnedHeatmapCell => ({
      xStart,
      xEnd: xStart + 10,
      yStart,
      yEnd: yStart + 1,
      value,
      field: valueField,
      rowIndex: 0,
    });
    // The cells are not in bucket order, and one column has an empty and a zero bucket.
    const data = baseData({
      cells: [cell(0, 2, 5), cell(0, 0, 3), cell(10, 0, 9), cell(0, 1, 0), cell(0, 3, null)],
    });
    const all = { ...ctx, allBuckets: true, colorOf: (value: number) => `color-${value}` };
    const hover = asParams([0, 0, 10, 1, 3], { dataIndex: 1, color: 'hovered' });

    it('shows one row for each bucket of the hovered column that has a value, lowest bucket first', () => {
      expect(rowsOf(data, hover, all)).toEqual([
        ['Bucket 0-1', '3'],
        ['Bucket 2-3', '5'],
      ]);
    });

    it('makes the row of the hovered cell active, with the color of the item', () => {
      const { rows } = buildBinnedHeatmapTooltipModel(data, all)(hover);

      expect(rows.map(({ emphasis, color }) => [emphasis, color])).toEqual([
        [true, 'hovered'],
        [false, 'color-5'],
      ]);
    });

    it('gives the rows of the hovered cell for the pinned tooltip, as core', () => {
      const { pinnedRows } = buildBinnedHeatmapTooltipModel(data, all)(hover);

      expect(pinnedRows?.map(({ label, value }) => [label, value])).toEqual([
        ['Value', '3'],
        ['Bucket', '0-1'],
      ]);
      // Single mode has one set of rows.
      expect(buildBinnedHeatmapTooltipModel(data, ctx)(hover).pinnedRows).toBeUndefined();
    });
  });
});

describe('buildBinnedHeatmapSyncedTooltip', () => {
  const theme = createTheme();
  const formatValue: ValueFormatter = (value) => ({ text: `${value}` });
  const ctx = { theme, timeZone: 'utc', formatValue, colorOf: (value: number) => `color-${value}` };
  const cell = (xStart: number, yStart: number, value: number | null): BinnedHeatmapCell => ({
    xStart,
    xEnd: xStart + 10,
    yStart,
    yEnd: yStart + 1,
    value,
    field: valueField,
    rowIndex: 0,
  });
  const data = baseData({
    xIsTime: false,
    cells: [cell(10, 1, 4), cell(0, 1, 5), cell(0, 0, 3), cell(10, 0, 0), cell(0, 2, null)],
  });
  const rowsAt = (time: number, from = data) =>
    buildBinnedHeatmapSyncedTooltip(
      from,
      ctx
    )(time)?.rows.map(({ label, value, color, emphasis }) => [label, value, color, emphasis]);

  it('shows each bucket with a value of the column at the time, lowest bucket first, as the All tooltip', () => {
    expect(rowsAt(4)).toEqual([
      ['Bucket 0-1', '3', 'color-3', false],
      ['Bucket 1-2', '5', 'color-5', false],
    ]);
  });

  it('takes the column that starts at the time, because a cell is [start, end)', () => {
    expect(rowsAt(10)).toEqual([['Bucket 1-2', '4', 'color-4', false]]);
  });

  it('shows the start of the column in the header, and the end for a heatmap-cells frame', () => {
    expect(buildBinnedHeatmapSyncedTooltip(data, ctx)(4)?.header.value).toBe('0');
    expect(buildBinnedHeatmapSyncedTooltip({ ...data, xHeaderAtEnd: true }, ctx)(4)?.header.value).toBe('10');
  });

  it('gives no tooltip out of the columns, or in a column with no value', () => {
    expect(rowsAt(-1)).toBeUndefined();
    expect(rowsAt(20)).toBeUndefined();
    expect(rowsAt(4, baseData({ cells: [cell(0, 0, 0)] }))).toBeUndefined();
  });
});
