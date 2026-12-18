import {
  createDataFrame,
  DataFrameType,
  FieldType,
  getPanelDataSummary,
  VisualizationSuggestionScore,
} from '@grafana/data';
import { STAT_MAX_VALUES, STAT_PREVIEW_MAX_SERIES } from 'lib/echarts/charts/suggestionLimits';
import { statSuggestionsSupplier } from './suggestions';

const timeFrame = (numericFields: number) =>
  createDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [1000, 2000, 3000] },
      ...Array.from({ length: numericFields }, (_, index) => ({
        name: `value-${index}`,
        type: FieldType.number,
        values: [1, 2, 3],
      })),
    ],
  });

const rows = (count: number) => Array.from({ length: count }, (_, row) => row);

const textFrame = (rowCount: number) =>
  createDataFrame({ fields: [{ name: 'host', type: FieldType.string, values: rows(rowCount).map(String) }] });

const tableFrame = (rowCount: number) =>
  createDataFrame({
    fields: [
      { name: 'host', type: FieldType.string, values: rows(rowCount).map(String) },
      { name: 'total', type: FieldType.number, values: rows(rowCount) },
    ],
  });

const suggest = (...frames: Array<ReturnType<typeof createDataFrame>>) =>
  statSuggestionsSupplier(getPanelDataSummary(frames));
const names = (...frames: Array<ReturnType<typeof createDataFrame>>) => suggest(...frames)?.map((card) => card.name);

const LAST_VALUE_NAMES = ['Stat', 'Stat - color background'];

describe('statSuggestionsSupplier', () => {
  it('suggests the last value of each field for a time series, plain and with a color background', () => {
    const result = suggest(timeFrame(2));

    expect(result).toHaveLength(2);
    expect(result![0]).toMatchObject({
      name: 'Stat',
      score: VisualizationSuggestionScore.OK,
      fieldConfig: { defaults: { unit: 'short' } },
      options: { seriesType: 'stat', reduceOptions: { values: false, calcs: ['lastNotNull'] } },
    });
    expect(result![1]).toMatchObject({
      name: 'Stat - color background',
      options: { seriesType: 'stat', graphMode: 'none', colorMode: 'background' },
    });
  });

  it('suggests one card with one cell for each row for a single text field', () => {
    const result = suggest(textFrame(2));

    expect(result).toHaveLength(1);
    expect(result![0]).toMatchObject({
      name: 'Stat - single string',
      options: { seriesType: 'stat', colorMode: 'none', reduceOptions: { values: true, calcs: [], fields: '/.*/' } },
    });
    expect(suggest(textFrame(STAT_MAX_VALUES + 1))).toBeUndefined();
  });

  it('suggests one cell for each row for a small table of text and numbers', () => {
    const result = suggest(tableFrame(STAT_MAX_VALUES));

    expect(result?.map((card) => card.name)).toEqual([
      'Stat - discrete values',
      'Stat - discrete values - color background',
    ]);
    expect(result![0].options).toMatchObject({ reduceOptions: { values: true, calcs: [], fields: '/.*/' } });
    expect(result![1].options).toMatchObject({ colorMode: 'background' });
  });

  it('suggests the last value for a table with too many rows, and nothing for two tables', () => {
    expect(names(tableFrame(STAT_MAX_VALUES + 1))).toEqual(LAST_VALUE_NAMES);
    expect(names(tableFrame(2), tableFrame(2))).toBeUndefined();
  });

  it('suggests nothing for number fields with no time field and no text field, as core', () => {
    const frame = createDataFrame({ fields: [{ name: 'total', type: FieldType.number, values: [42] }] });
    expect(suggest(frame)).toBeUndefined();
  });

  it('suggests nothing for no data', () => {
    expect(suggest()).toBeUndefined();
  });

  it('suggests nothing for a time series above the limit of frames', () => {
    expect(names(...rows(STAT_MAX_VALUES).map(() => timeFrame(1)))).toEqual(LAST_VALUE_NAMES);
    expect(suggest(...rows(STAT_MAX_VALUES + 1).map(() => timeFrame(1)))).toBeUndefined();
  });

  it('suggests nothing for a time series above the limit of number fields', () => {
    expect(names(timeFrame(STAT_MAX_VALUES))).toEqual(LAST_VALUE_NAMES);
    expect(suggest(timeFrame(STAT_MAX_VALUES + 1))).toBeUndefined();
  });

  it('suggests the last value for a frame with a time field, a text field and a number field', () => {
    const frame = createDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1000, 2000] },
        { name: 'host', type: FieldType.string, values: ['a', 'b'] },
        { name: 'total', type: FieldType.number, values: [1, 2] },
      ],
    });
    expect(names(frame)).toEqual(LAST_VALUE_NAMES);
  });

  it('gives the score Good to a numeric data plane frame', () => {
    const frame = tableFrame(2);
    frame.meta = { type: DataFrameType.NumericLong };
    expect(suggest(frame)![0].score).toBe(VisualizationSuggestionScore.Good);
  });

  it('limits the series of the preview card and marks it as a preview', () => {
    const [card] = suggest(timeFrame(2))!;
    expect(card.cardOptions?.maxSeries).toBe(STAT_PREVIEW_MAX_SERIES);

    const preview = { options: { ...card.options } };
    card.cardOptions?.previewModifier?.(preview);
    expect(preview.options).toMatchObject({
      isPreview: true,
      legend: { showLegend: false },
      reduceOptions: { values: false },
    });
  });

  it('shows only the first row in the preview of a card with one cell for each row', () => {
    const [card] = suggest(tableFrame(3))!;
    const preview = { options: { ...card.options } };
    card.cardOptions?.previewModifier?.(preview);

    expect(preview.options.reduceOptions).toMatchObject({ values: true, fields: '/.*/', limit: 1 });
    expect(card.options?.reduceOptions).not.toHaveProperty('limit');
  });
});
