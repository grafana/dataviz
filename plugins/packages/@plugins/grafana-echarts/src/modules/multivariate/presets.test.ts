import { createDataFrame, DataFrameType, FieldType, getPanelDataSummary } from '@grafana/data';
import { MULTIVARIATE_MAX_SERIES, MULTIVARIATE_PREVIEW_MAX_ROWS } from 'lib/echarts/charts/suggestionLimits';
import { MULTIVARIATE_FILL_MAX_ROWS, multivariatePresetsSupplier } from './presets';

/** An entity table: one string label column plus `metrics` numeric columns. */
const entityFrame = (metrics: number, rows: number) =>
  createDataFrame({
    fields: [
      { name: 'entity', type: FieldType.string, values: Array.from({ length: rows }, (_, row) => `e${row}`) },
      ...Array.from({ length: metrics }, (_, metric) => ({
        name: `metric-${metric}`,
        type: FieldType.number,
        values: Array.from({ length: rows }, (_, row) => row + metric),
      })),
    ],
  });

const presets = (metrics: number, rows: number) =>
  multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([entityFrame(metrics, rows)]) }) ?? [];

const names = (metrics: number, rows: number) => presets(metrics, rows).map((preset) => preset.name);

// The options that each preset sets, at their defaults.
const base = {
  radarFillArea: false,
  radarShape: 'polygon',
  radarLineWidth: undefined,
  parallelSmooth: false,
  parallelLayout: 'horizontal',
  parallelLineOpacity: 100,
};

describe('multivariatePresetsSupplier', () => {
  it(`gives all radar presets and smooth parallel up to ${MULTIVARIATE_FILL_MAX_ROWS} rows`, () => {
    const all = ['Filled radar', 'Line radar', 'Circle radar', 'Smooth parallel'];
    expect(names(3, 1)).toEqual(all);
    expect(names(3, MULTIVARIATE_FILL_MAX_ROWS)).toEqual(all);
  });

  it(`gives no filled radar from ${MULTIVARIATE_FILL_MAX_ROWS + 1} to ${MULTIVARIATE_MAX_SERIES} rows`, () => {
    const lines = ['Line radar', 'Circle radar', 'Smooth parallel'];
    expect(names(3, MULTIVARIATE_FILL_MAX_ROWS + 1)).toEqual(lines);
    expect(names(3, MULTIVARIATE_MAX_SERIES)).toEqual(lines);
  });

  it(`gives only parallel presets, dense first, for more than ${MULTIVARIATE_MAX_SERIES} rows`, () => {
    expect(names(3, MULTIVARIATE_MAX_SERIES + 1)).toEqual(['Dense parallel', 'Smooth parallel']);
  });

  it('gives no radar preset for fewer than three axes', () => {
    expect(names(2, 3)).toEqual(['Smooth parallel']);
  });

  it('counts the series shape as one wide frame: each query is one axis, each label set one row', () => {
    // Three queries for six services: 18 frames with one value each.
    const frames = Array.from({ length: 18 }, (_, index) =>
      createDataFrame({
        refId: `Q${index % 3}`,
        meta: { type: DataFrameType.NumericMulti },
        fields: [
          { name: 'Value', type: FieldType.number, values: [index], labels: { service: `s${Math.floor(index / 3)}` } },
        ],
      })
    );

    expect(
      multivariatePresetsSupplier({ dataSummary: getPanelDataSummary(frames) })?.map((preset) => preset.name)
    ).toEqual(['Line radar', 'Circle radar', 'Smooth parallel']);
  });

  it('gives no preset for no data and for data with no number field', () => {
    expect(multivariatePresetsSupplier({})).toEqual([]);
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([]) })).toEqual([]);
    const text = createDataFrame({ fields: [{ name: 'host', type: FieldType.string, values: ['a'] }] });
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([text]) })).toEqual([]);
  });

  it.each([
    ['Filled radar', 3, { seriesType: 'radar', radarFillArea: true }],
    ['Line radar', 3, { seriesType: 'radar' }],
    ['Circle radar', 3, { seriesType: 'radar', editorMode: 'advanced', radarShape: 'circle' }],
    ['Smooth parallel', 3, { seriesType: 'parallel', parallelSmooth: true }],
    ['Dense parallel', 20, { seriesType: 'parallel', editorMode: 'advanced', parallelLineOpacity: 40 }],
  ])('%s sets all the style options, and no field config', (name, rows, options) => {
    const preset = presets(3, rows).find((candidate) => candidate.name === name);

    expect(preset?.options).toEqual({ ...base, ...options });
    expect(preset?.fieldConfig).toBeUndefined();
    expect(preset?.cardOptions?.maxRows).toBe(MULTIVARIATE_PREVIEW_MAX_ROWS);
  });
});
