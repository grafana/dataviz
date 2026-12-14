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
  it('gives Radar and Parallel for three axes or more', () => {
    expect(names(3, 1)).toEqual(['Radar', 'Parallel']);
    expect(names(3, MULTIVARIATE_MAX_SERIES + 1)).toEqual(['Radar', 'Parallel']);
  });

  it('gives no Radar for fewer than three axes', () => {
    expect(names(2, 3)).toEqual(['Parallel']);
  });

  it.each([
    [MULTIVARIATE_FILL_MAX_ROWS, true],
    [MULTIVARIATE_FILL_MAX_ROWS + 1, false],
  ])('Radar at %i rows has fill area %s, and all the style options', (rows, radarFillArea) => {
    const [radar] = presets(3, rows);

    expect(radar.options).toEqual({ ...base, seriesType: 'radar', radarFillArea });
  });

  it.each([
    [MULTIVARIATE_MAX_SERIES, {}],
    [MULTIVARIATE_MAX_SERIES + 1, { editorMode: 'advanced', parallelLineOpacity: 40 }],
  ])('Parallel at %i rows is smooth, with faint lines only past the row limit', (rows, dense) => {
    const [, parallel] = presets(3, rows);

    expect(parallel.options).toEqual({ ...base, seriesType: 'parallel', parallelSmooth: true, ...dense });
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
    ).toEqual(['Radar', 'Parallel']);
    // Six label sets are six rows: no fill area.
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary(frames) })?.[0].options?.radarFillArea).toBe(
      false
    );
  });

  it('gives no preset for no data and for data with no number field', () => {
    expect(multivariatePresetsSupplier({})).toEqual([]);
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([]) })).toEqual([]);
    const text = createDataFrame({ fields: [{ name: 'host', type: FieldType.string, values: ['a'] }] });
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([text]) })).toEqual([]);
  });

  it('sets no field config, and limits the rows of the preview card', () => {
    for (const preset of presets(3, 3)) {
      expect(preset.fieldConfig).toBeUndefined();
      expect(preset.cardOptions?.maxRows).toBe(MULTIVARIATE_PREVIEW_MAX_ROWS);
    }
  });
});
