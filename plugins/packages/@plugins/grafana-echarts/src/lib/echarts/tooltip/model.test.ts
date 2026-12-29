import { type Field, type FieldConfigSource, FieldType, toDataFrame, type ValueFormatter } from '@grafana/data';
import { SortOrder } from '@grafana/schema';
import { type CallbackDataParams, type TopLevelFormatterParams } from 'echarts/types/dist/shared';
import {
  applyTooltipRowOptions,
  buildTooltipModel,
  indexedFormatterResolver,
  isEmptyTooltipModel,
  toEmittingFormatter,
} from 'lib/echarts/tooltip/model';
import { type TooltipFieldResolver, type TooltipModel } from 'lib/echarts/tooltip/types';

// Mirrors getValueFormatter: empty values (null/undefined/NaN) render No value text.
const formatValue: ValueFormatter = (value) => ({ text: value == null || Number.isNaN(value) ? 'null' : `${value}` });
const resolveValue = () => formatValue;
const asParams = (params: unknown) => params as TopLevelFormatterParams;

describe('indexedFormatterResolver', () => {
  it('selects the per-index formatter and falls back when out of range', () => {
    const fmtA: ValueFormatter = () => ({ text: 'A' });
    const fmtB: ValueFormatter = () => ({ text: 'B' });
    const fallback: ValueFormatter = () => ({ text: 'F' });
    const resolve = indexedFormatterResolver([fmtA, fmtB], fallback, 'seriesIndex');

    expect(resolve({ seriesIndex: 0 })(0).text).toBe('A');
    expect(resolve({ seriesIndex: 1 })(0).text).toBe('B');
    expect(resolve({ seriesIndex: 5 })(0).text).toBe('F');
    expect(resolve({})(0).text).toBe('F');
  });
});

describe('applyTooltipRowOptions', () => {
  const rows = [
    { name: 'A', v: 10 },
    { name: 'Z', v: 0 },
    { name: 'B', v: 30 },
    { name: 'N', v: undefined },
  ];
  const getValue = (row: { v: number | undefined }) => row.v;

  it('hides zero-value rows but keeps nulls', () => {
    const result = applyTooltipRowOptions(rows, getValue, { hideZeros: true });
    expect(result.map((row) => row.name)).toEqual(['A', 'B', 'N']);
  });

  it('sorts descending with missing numerics sinking to the end', () => {
    const result = applyTooltipRowOptions(rows, getValue, { sort: SortOrder.Descending });
    expect(result.map((row) => row.name)).toEqual(['B', 'A', 'Z', 'N']);
  });

  it('preserves input order when sort is None', () => {
    const result = applyTooltipRowOptions(rows, getValue, { sort: SortOrder.None });
    expect(result.map((row) => row.name)).toEqual(['A', 'Z', 'B', 'N']);
  });
});

describe('buildTooltipModel', () => {
  it('drops the row of a series with hideFrom.tooltip, as core', () => {
    const hidden = toDataFrame({
      fields: [{ name: 'B', type: FieldType.number, values: [1], config: { custom: { hideFrom: { tooltip: true } } } }],
    }).fields[0];
    const shown = toDataFrame({ fields: [{ name: 'A', type: FieldType.number, values: [1] }] }).fields[0];
    const model = buildTooltipModel(
      asParams([
        { seriesName: 'A', seriesIndex: 0, value: 10 },
        { seriesName: 'B', seriesIndex: 1, value: 30 },
      ]),
      resolveValue,
      { resolveField: ({ seriesIndex }) => ({ field: seriesIndex === 0 ? shown : hidden, rowIndex: 0 }) }
    );
    expect(model.rows.map((row) => row.label)).toEqual(['A']);
  });

  describe('multi-value items and hideFrom.tooltip', () => {
    // A legend click sets the toggle on the config of each field that is not in its list, as here.
    const field = (name: string) =>
      toDataFrame({
        fields: [{ name, type: FieldType.number, values: [1], config: { custom: { hideFrom: { tooltip: true } } } }],
      }).fields[0];
    const fields = [field('open'), field('close')];
    const byName = (name: string): FieldConfigSource => ({
      defaults: {},
      overrides: [
        {
          matcher: { id: 'byName', options: name },
          properties: [{ id: 'custom.hideFrom', value: { viz: false, legend: false, tooltip: true } }],
        },
      ],
    });
    const build = (fieldConfig: FieldConfigSource) =>
      buildTooltipModel(
        asParams({ seriesName: 'Stock', seriesIndex: 0, dataIndex: 0, value: [0, 5, 7] }),
        resolveValue,
        {
          multiValueDimensions: ['Open', 'Close'],
          resolveField: ({ dimensionIndex }) => ({ field: fields[dimensionIndex ?? 0], rowIndex: 0 }),
          fieldConfig,
        }
      );

    it('does not read the toggle from the config of the field', () => {
      expect(build({ defaults: {}, overrides: [] }).rows.map((row) => row.label)).toEqual(['Open', 'Close']);
    });

    it('drops the dimension row of a field that an override names', () => {
      expect(build(byName('close')).rows.map((row) => row.label)).toEqual(['Open']);
    });

    it('gives an empty model for an item that an override names', () => {
      const model = build(byName('Stock'));
      expect(model).toEqual({ header: { label: '', value: '' }, rows: [] });
      expect(isEmptyTooltipModel(model)).toBe(true);
    });
  });

  it('builds a single-item model with the item name as the header value (core composition)', () => {
    const model = buildTooltipModel(asParams({ seriesName: 'A', name: 'x', value: 5 }), resolveValue);
    // The x value goes in `header.value` with an empty label, like core's
    // TimeSeriesTooltip header item.
    expect(model.header).toEqual({ label: '', value: 'x' });
    expect(model.rows).toMatchObject([{ label: 'A', value: '5' }]);
  });

  it('builds an axis (All) model with the axis label as header and one row per series', () => {
    const model = buildTooltipModel(
      asParams([
        { seriesName: 'A', value: [1, 10], color: '#f00', axisValueLabel: 'x' },
        { seriesName: 'B', value: [1, 30], color: '#0f0' },
      ]),
      resolveValue
    );
    expect(model.header).toEqual({ label: '', value: 'x' });
    expect(model.rows.map((row) => `${row.label}:${row.value}`)).toEqual(['A:10', 'B:30']);
  });

  it('gives the swatch of an XY chart point its solid stroke color, and other series their fill color', () => {
    const item = { seriesName: 'A', value: [1, 10], color: 'rgba(255, 0, 0, 0)', borderColor: '#f00' };
    const color = (seriesType: string) =>
      buildTooltipModel(asParams({ ...item, seriesType }), resolveValue).rows[0].color;
    expect(color('scatter')).toBe('#f00');
    expect(color('pie')).toBe(item.color);
  });

  it('formats the header with the supplied time formatter, overriding axisValueLabel', () => {
    const formatHeader = (item: { value?: unknown }) =>
      Array.isArray(item.value) ? { label: '', value: `t${item.value[0]}` } : undefined;
    // Item-trigger (Single): no axisValueLabel at all — recovered from the tuple.
    const single = buildTooltipModel(asParams({ seriesName: 'A', value: [1000, 5] }), resolveValue, {
      formatHeader,
    });
    expect(single.header).toEqual({ label: '', value: 't1000' });
    // Axis-trigger: Grafana formatting wins over ECharts' axisValueLabel.
    const multi = buildTooltipModel(
      asParams([{ seriesName: 'A', value: [1000, 5], axisValueLabel: 'echarts-format' }]),
      resolveValue,
      { formatHeader }
    );
    expect(multi.header).toEqual({ label: '', value: 't1000' });
  });

  it('applies sort and hideZeros to the rows', () => {
    const model = buildTooltipModel(
      asParams([
        { seriesName: 'A', value: [1, 10], axisValueLabel: 'x' },
        { seriesName: 'Z', value: [1, 0] },
        { seriesName: 'B', value: [1, 30] },
      ]),
      resolveValue,
      { rowOptions: { sort: SortOrder.Descending, hideZeros: true } }
    );
    expect(model.rows.map((row) => row.label)).toEqual(['B', 'A']);
  });

  it('appends the percent share for slice items', () => {
    const model = buildTooltipModel(asParams({ name: 'p', value: 5, percent: 25 }), resolveValue);
    expect(model.rows[0].value).toBe('5 (25%)');
  });

  it('resolves a model-level source for a single item and per-row sources for All tooltips', () => {
    const field: Field = toDataFrame({ fields: [{ name: 'v', type: FieldType.number, values: [1, 2] }] }).fields[0];
    const resolveField: TooltipFieldResolver = (item) =>
      item.seriesIndex != null || item.dataIndex != null ? { field, rowIndex: item.dataIndex ?? 0 } : undefined;

    const single = buildTooltipModel(asParams({ name: 'x', value: 5, dataIndex: 1 }), resolveValue, { resolveField });
    expect(single.source).toEqual({ field, rowIndex: 1 });

    const all = buildTooltipModel(
      asParams([
        { seriesName: 'A', seriesIndex: 0, dataIndex: 1, value: [1, 10], axisValueLabel: 'x' },
        { seriesName: 'B', seriesIndex: 1, dataIndex: 1, value: [1, 30] },
      ]),
      resolveValue,
      { resolveField }
    );
    // No single focused item, so no model-level source — but every row carries
    // its own, so the overlay can pick the clicked series' footer.
    expect(all.source).toBeUndefined();
    expect(all.rows.map((row) => ({ seriesIndex: row.seriesIndex, source: row.source }))).toEqual([
      { seriesIndex: 0, source: { field, rowIndex: 1 } },
      { seriesIndex: 1, source: { field, rowIndex: 1 } },
    ]);
  });
});

describe('toEmittingFormatter', () => {
  it('pushes the produced model to the sink and returns an empty string', () => {
    const emitted: TooltipModel[] = [];
    const model: TooltipModel = { header: { label: '', value: 'h' }, rows: [{ label: 'a', value: '1' }] };
    const formatter = toEmittingFormatter(
      () => model,
      (produced) => emitted.push(produced)
    );

    const rendered = formatter(asParams({} as CallbackDataParams));

    expect(rendered).toBe('');
    expect(emitted).toEqual([model]);
  });
});
