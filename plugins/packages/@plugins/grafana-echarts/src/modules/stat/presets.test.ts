import { createDataFrame, FieldType, getPanelDataSummary } from '@grafana/data';
import { STAT_PREVIEW_MAX_SERIES } from 'lib/echarts/charts/suggestionLimits';
import { STAT_PRESETS, statPresetsSupplier } from './presets';

const frame = () =>
  createDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [1000, 2000, 3000] },
      { name: 'value', type: FieldType.number, values: [1, 2, 3] },
    ],
  });

const presets = (frames: number) =>
  statPresetsSupplier({ dataSummary: getPanelDataSummary(Array.from({ length: frames }, frame)) }) ?? [];

const names = (frames: number) => presets(frames).map((preset) => preset.name);

// The options that each preset sets, and that all presets have.
const base = {
  textMode: 'auto',
  wideLayout: true,
  justifyMode: 'auto',
  showPercentChange: false,
  percentChangeColorMode: 'standard',
};
const thresholds = { defaults: { color: { mode: 'thresholds', fixedColor: '#ad46ff' } }, overrides: [] };
const fixedBlue = { defaults: { color: { mode: 'fixed', fixedColor: 'blue' } }, overrides: [] };

describe('statPresetsSupplier', () => {
  it('gives the presets of core Stat for one series, in the order of core', () => {
    expect(names(1)).toEqual([
      'Threshold value',
      'Threshold value with sparkline',
      'Threshold background',
      'Threshold background with sparkline',
      'Wide list',
      'List',
    ]);
  });

  it('gives the horizontal presets for two to four series', () => {
    const few = [
      'Horizontal threshold value',
      'Horizontal threshold value with sparkline',
      'Threshold background with sparkline',
    ];
    expect(names(2)).toEqual(few);
    expect(names(4)).toEqual(few);
  });

  it('gives the grid presets for five series or more', () => {
    expect(names(5)).toEqual([
      'Threshold value with sparkline',
      'Threshold background',
      'Threshold value',
      'Threshold background with sparkline',
    ]);
  });

  // `chart-options.json` of the Renderer has the presets of the list only.
  it('gives only presets of STAT_PRESETS', () => {
    expect(STAT_PRESETS).toEqual(expect.arrayContaining([...presets(1), ...presets(2), ...presets(5)]));
  });

  it('gives no preset for no data and for data with no number field', () => {
    expect(statPresetsSupplier({})).toEqual([]);
    expect(statPresetsSupplier({ dataSummary: getPanelDataSummary([]) })).toEqual([]);
    const text = createDataFrame({ fields: [{ name: 'host', type: FieldType.string, values: ['a'] }] });
    expect(statPresetsSupplier({ dataSummary: getPanelDataSummary([text]) })).toEqual([]);
  });

  it.each([
    ['Threshold value', 1, { orientation: 'auto', colorMode: 'value', graphMode: 'none' }, thresholds],
    ['Threshold value with sparkline', 1, { orientation: 'auto', colorMode: 'value', graphMode: 'area' }, thresholds],
    ['Threshold background', 1, { orientation: 'auto', colorMode: 'background', graphMode: 'none' }, thresholds],
    [
      'Threshold background with sparkline',
      1,
      { orientation: 'auto', colorMode: 'background', graphMode: 'area' },
      thresholds,
    ],
    [
      'Wide list',
      1,
      { orientation: 'horizontal', textMode: 'value_and_name', colorMode: 'none', graphMode: 'area' },
      fixedBlue,
    ],
    [
      'List',
      1,
      {
        orientation: 'horizontal',
        textMode: 'value_and_name',
        wideLayout: false,
        colorMode: 'none',
        graphMode: 'area',
        justifyMode: 'center',
      },
      fixedBlue,
    ],
    ['Horizontal threshold value', 2, { orientation: 'horizontal', colorMode: 'value', graphMode: 'none' }, thresholds],
    [
      'Horizontal threshold value with sparkline',
      2,
      { orientation: 'horizontal', colorMode: 'value', graphMode: 'area' },
      thresholds,
    ],
  ])('preset "%s" sets all the stat style options and the color scheme', (name, frames, options, fieldConfig) => {
    const preset = presets(frames).find((candidate) => candidate.name === name);

    expect(preset?.options).toEqual({ ...base, ...options });
    expect(preset?.fieldConfig).toEqual(fieldConfig);
    expect(preset?.description).toBeTruthy();
  });

  it('limits the preview card to the series of the suggestion card, also with all values', () => {
    const [{ cardOptions }] = presets(1);
    expect(cardOptions?.maxSeries).toBe(STAT_PREVIEW_MAX_SERIES);

    const preview = { options: { reduceOptions: { values: true, calcs: [] } } };
    cardOptions?.previewModifier?.(preview);
    expect(preview.options).toMatchObject({
      isPreview: true,
      reduceOptions: { values: true, limit: STAT_PREVIEW_MAX_SERIES },
    });
  });
});
