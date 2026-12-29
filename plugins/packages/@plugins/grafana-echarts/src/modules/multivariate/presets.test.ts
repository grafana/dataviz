import { createDataFrame, DataFrameType, FieldType, getPanelDataSummary } from '@grafana/data';
import { MULTIVARIATE_PREVIEW_MAX_ROWS } from 'lib/echarts/charts/suggestionLimits';
import {
  MULTIVARIATE_FILL_MAX_ROWS,
  MULTIVARIATE_OPAQUE_MAX_ROWS,
  MULTIVARIATE_PRESETS,
  multivariatePresetsSupplier,
} from './presets';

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

// The options that each preset sets, at their defaults: all the style options of the panel.
const base = {
  radarFillArea: false,
  radarShape: 'polygon',
  radarLineWidth: undefined,
  radarSymbolSize: undefined,
  radarSplitNumber: undefined,
  radarTickLabels: false,
  parallelSmooth: false,
  parallelLayout: 'horizontal',
  parallelLineWidth: undefined,
  parallelLineOpacity: 100,
};

// One frame for each series: `queries` x `services` frames, each with one value.
const seriesFrames = (queries: number, services: number) =>
  Array.from({ length: queries * services }, (_, index) =>
    createDataFrame({
      refId: `Q${index % queries}`,
      meta: { type: DataFrameType.NumericMulti },
      fields: [
        {
          name: 'Value',
          type: FieldType.number,
          values: [index],
          labels: { service: `s${Math.floor(index / queries)}` },
        },
      ],
    })
  );

describe('multivariatePresetsSupplier', () => {
  it('gives Radar and Parallel for three axes or more', () => {
    expect(names(3, 1)).toEqual(['Radar', 'Parallel']);
    expect(names(3, MULTIVARIATE_OPAQUE_MAX_ROWS + 1)).toEqual(['Radar', 'Parallel']);
  });

  it('gives no Radar for fewer than three axes', () => {
    expect(names(2, 3)).toEqual(['Parallel']);
  });

  it.each([
    [MULTIVARIATE_FILL_MAX_ROWS, true],
    [MULTIVARIATE_FILL_MAX_ROWS + 1, false],
  ])('Radar at %i rows has fill area %s, and all the style options', (rows, radarFillArea) => {
    const [radar] = presets(3, rows);

    // Strict: an option that the preset does not set is different from an option that it sets to `undefined`.
    expect(radar.options).toStrictEqual({ ...base, seriesType: 'radar', radarFillArea });
  });

  it.each([
    [MULTIVARIATE_OPAQUE_MAX_ROWS, {}],
    [MULTIVARIATE_OPAQUE_MAX_ROWS + 1, { editorMode: 'advanced', parallelLineOpacity: 40 }],
  ])('Parallel at %i rows is smooth, with faint lines only past the row limit', (rows, dense) => {
    const [, parallel] = presets(3, rows);

    expect(parallel.options).toStrictEqual({ ...base, seriesType: 'parallel', parallelSmooth: true, ...dense });
  });

  it('counts the series shape as one wide frame: each query is one axis, each label set one row', () => {
    // Three queries for six services: 18 frames with one value each.
    const frames = seriesFrames(3, 6);

    expect(
      multivariatePresetsSupplier({ dataSummary: getPanelDataSummary(frames) })?.map((preset) => preset.name)
    ).toEqual(['Radar', 'Parallel']);
    // Six label sets are six rows: no fill area.
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary(frames) })?.[0].options?.radarFillArea).toBe(
      false
    );
  });

  // `chart-options.json` of the Renderer has the presets of the list only.
  it('gives only presets of MULTIVARIATE_PRESETS', () => {
    expect(MULTIVARIATE_PRESETS.map((preset) => preset.name)).toEqual(names(3, 2));
  });

  it('gives no preset for no data and for data with no number field', () => {
    expect(multivariatePresetsSupplier({})).toEqual([]);
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([]) })).toEqual([]);
    const text = createDataFrame({ fields: [{ name: 'host', type: FieldType.string, values: ['a'] }] });
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([text]) })).toEqual([]);
  });

  it('gives no preset for one axis, which Parallel does not draw', () => {
    expect(names(1, 3)).toEqual([]);
  });

  it('gives no preset when all values are empty, which the panel does not draw', () => {
    const empty = createDataFrame({
      fields: ['a', 'b', 'c'].map((name) => ({ name, type: FieldType.number, values: [null, null] })),
    });

    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary([empty]) })).toEqual([]);
  });

  it('gives no preset for a frame with number fields and no rows', () => {
    expect(presets(3, 0)).toEqual([]);
  });

  it('gives no preset for more cells than the panel draws', () => {
    // 101 axes x 100 rows is more than `MULTIVARIATE_MAX_CELLS`: the panel shows a data issue.
    expect(multivariatePresetsSupplier({ dataSummary: getPanelDataSummary(seriesFrames(101, 100)) })).toEqual([]);
  });

  it('sets no field config, and limits the rows of the preview card', () => {
    for (const preset of presets(3, 3)) {
      expect(preset.fieldConfig).toBeUndefined();
      expect(preset.cardOptions?.maxRows).toBe(MULTIVARIATE_PREVIEW_MAX_ROWS);
    }
  });
});
