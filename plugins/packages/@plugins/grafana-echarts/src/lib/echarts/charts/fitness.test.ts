import {
  createDataFrame,
  type DataFrame,
  DataFrameType,
  FieldType,
  getPanelDataSummary,
  VisualizationSuggestionScore,
} from '@grafana/data';
import {
  resolveHeatmapOverlayRefIds,
  resolveMultiValueSuggestion,
  resolvePartToWholeSlices,
  scoreCartesian,
  scoreCategoryCartesian,
  scoreHeatmap,
  scoreHierarchy,
  scoreMatrixHeatmap,
  scoreMultivariate,
  scorePartToWhole,
  scoreScatter,
  scoreStream,
  scoreTimeline,
} from 'lib/echarts/charts/fitness';
import {
  ALL_VALUES_MAX_ROWS,
  CATEGORY_MAX_ROWS,
  MULTIVARIATE_MAX_AXES,
  MULTIVARIATE_MAX_SERIES,
  SLICE_MAX,
  STATUS_HISTORY_MAX_ROWS,
  STREAM_MAX_LAYERS,
  TIMELINE_NUMBER_FIELDS_LIMIT,
} from 'lib/echarts/charts/suggestionLimits';

// These fixtures mirror the per-family suggestions.test.ts cases so the shared
// fitness predicates are verified against the exact PanelDataSummary shapes the
// suppliers rely on. This is the regression net for the size gates — every
// boundary below is asserted on both sides, because an off-by-one here either
// suggests a chart that cannot draw or silently withholds a good one.
const summaryOf = (...frames: DataFrame[]) => getPanelDataSummary(frames);

/** A category table: one string label column plus `numericFields` value columns. */
const categoryFrame = (numericFields: number, rows: number) =>
  createDataFrame({
    fields: [
      { name: 'label', type: FieldType.string, values: Array.from({ length: rows }, (_, row) => `c${row}`) },
      ...Array.from({ length: numericFields }, (_, field) => ({
        name: `value-${field}`,
        type: FieldType.number,
        values: Array.from({ length: rows }, (_, row) => row + field),
      })),
    ],
  });

/** A wide time series: one time column plus `numericFields` value columns. */
const timeFrame = (numericFields: number, rows: number, type?: DataFrameType) =>
  createDataFrame({
    ...(type ? { meta: { type } } : {}),
    fields: [
      { name: 'time', type: FieldType.time, values: Array.from({ length: rows }, (_, row) => row * 1000) },
      ...Array.from({ length: numericFields }, (_, field) => ({
        name: `value-${field}`,
        type: FieldType.number,
        values: Array.from({ length: rows }, (_, row) => row + field),
      })),
    ],
  });

/**
 * An untagged wide histogram: a time column plus one numeric column per bucket,
 * named by its bound. What TestData's exponential bucket scenario returns (`1`, `2`,
 * `4`, …) and what a pivoted SQL histogram returns (`0-10`, `10-20`, …). Provisioned
 * `csv_content` cannot set `meta.type`, so these carry none.
 */
const bucketFrame = (names: string[]) =>
  createDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [0, 100] },
      ...names.map((name) => ({ name, type: FieldType.number, values: [1, 2] })),
    ],
  });

/**
 * A one-frame-per-series time series: what TestData `random_walk` with
 * `seriesCount: N` returns, and the shape `pie-parity.json` reduces into slices.
 */
const multiSeriesTimeFrames = (series: number, rows: number) =>
  Array.from({ length: series }, () => timeFrame(1, rows, DataFrameType.TimeSeriesMulti));

describe('scoreHeatmap', () => {
  it('scores Best for HeatmapRows frames', () => {
    expect(
      scoreHeatmap(
        summaryOf(
          createDataFrame({
            meta: { type: DataFrameType.HeatmapRows },
            fields: [
              { name: 'xMax', type: FieldType.time, values: [0, 100] },
              { name: '1', type: FieldType.number, values: [1, 2] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.Best);
  });

  it('scores Best for HeatmapCells frames', () => {
    expect(
      scoreHeatmap(
        summaryOf(
          createDataFrame({
            meta: { type: DataFrameType.HeatmapCells },
            fields: [
              { name: 'xMin', type: FieldType.number, values: [0, 1] },
              { name: 'yMin', type: FieldType.number, values: [0, 1] },
              { name: 'count', type: FieldType.number, values: [1, 2] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.Best);
  });

  it('scores Best for a wide frame whose numeric columns are named for bucket bounds', () => {
    expect(
      scoreHeatmap(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'time', type: FieldType.time, values: [0, 100] },
              { name: '0.1', type: FieldType.number, values: [1, 2] },
              { name: '0.5', type: FieldType.number, values: [3, 4] },
              { name: '1', type: FieldType.number, values: [5, 6] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.Best);
  });

  it('scores Best for a Prometheus histogram (one le-labelled field per frame)', () => {
    const bucket = (le: string) =>
      createDataFrame({
        meta: { type: DataFrameType.TimeSeriesMulti },
        fields: [
          { name: 'time', type: FieldType.time, values: [0, 100] },
          { name: 'value', type: FieldType.number, values: [1, 2], labels: { le } },
        ],
      });

    expect(scoreHeatmap(summaryOf(bucket('0.1'), bucket('0.5')))).toBe(VisualizationSuggestionScore.Best);
  });

  // `heatmap-overlay.json`'s shape. `Number('0-10')` is NaN, so a numeric-parse-only
  // bucket check rejected this whole dashboard — including its overlay-free panel.
  it('scores Best for range-named bucket columns', () => {
    expect(scoreHeatmap(summaryOf(bucketFrame(['0-10', '10-20', '20-30', '30-40'])))).toBe(
      VisualizationSuggestionScore.Best
    );
  });

  it('scores Best for a +Inf top bucket', () => {
    expect(scoreHeatmap(summaryOf(bucketFrame(['1', '2', '+Inf'])))).toBe(VisualizationSuggestionScore.Best);
  });

  // The family's differentiator over core is cartesian overlays on top of the cells,
  // and an overlay arrives as an extra frame of ordinary named series. Requiring
  // every numeric field to be a bucket let one overlay field veto the whole card.
  it('still fits when an overlay frame accompanies the buckets', () => {
    const overlay = createDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [0, 100] },
        { name: 'Trend', type: FieldType.number, values: [1.5, 2.2] },
        { name: 'Baseline', type: FieldType.number, values: [2.0, 2.1] },
      ],
    });

    expect(scoreHeatmap(summaryOf(bucketFrame(['0-10', '10-20', '20-30', '30-40']), overlay))).toBe(
      VisualizationSuggestionScore.Best
    );
    // TestData's exponential bucket scenario (a single wide frame, no meta) + overlay.
    expect(scoreHeatmap(summaryOf(bucketFrame(['1', '2', '4', '8', '16']), overlay))).toBe(
      VisualizationSuggestionScore.Best
    );
  });

  it('does not fit a plain time series frame', () => {
    expect(scoreHeatmap(summaryOf(timeFrame(1, 2, DataFrameType.TimeSeriesWide)))).toBeUndefined();
  });

  it('does not fit an overlay-only response, with no buckets to draw', () => {
    expect(
      scoreHeatmap(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'time', type: FieldType.time, values: [0, 100] },
              { name: 'Trend', type: FieldType.number, values: [1.5, 2.2] },
              { name: 'Baseline', type: FieldType.number, values: [2.0, 2.1] },
            ],
          })
        )
      )
    ).toBeUndefined();
  });

  it('does not fit a time frame with named (non-bucket) metrics', () => {
    expect(scoreHeatmap(summaryOf(timeFrame(3, 2)))).toBeUndefined();
  });

  it('does not fit a single bucket, which is a plain time series', () => {
    expect(
      scoreHeatmap(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'time', type: FieldType.time, values: [0, 100] },
              { name: '0.1', type: FieldType.number, values: [1, 2] },
            ],
          })
        )
      )
    ).toBeUndefined();
  });
});

describe('resolveHeatmapOverlayRefIds', () => {
  const withRefId = <T extends DataFrame>(frame: T, refId: string): DataFrame => ({ ...frame, refId });
  const overlayFrame = (refId: string, ...names: string[]) =>
    withRefId(
      createDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: [0, 100] },
          ...names.map((name) => ({ name, type: FieldType.number, values: [1, 2] })),
        ],
      }),
      refId
    );

  it('marks a plain series frame alongside bucketed frames as an overlay', () => {
    const buckets = withRefId(bucketFrame(['0-10', '10-20', '20-30']), 'A');

    expect(resolveHeatmapOverlayRefIds(summaryOf(buckets, overlayFrame('B', 'Trend', 'Baseline')))).toEqual(['B']);
  });

  it('marks a plain series frame alongside a dataplane-tagged heatmap as an overlay', () => {
    const tagged = withRefId(
      createDataFrame({
        meta: { type: DataFrameType.HeatmapRows },
        fields: [
          { name: 'xMax', type: FieldType.time, values: [0, 100] },
          { name: '1', type: FieldType.number, values: [1, 2] },
        ],
      }),
      'A'
    );

    expect(resolveHeatmapOverlayRefIds(summaryOf(tagged, overlayFrame('B', 'Trend')))).toEqual(['B']);
  });

  it('returns nothing for a heatmap response with no companion frame', () => {
    expect(resolveHeatmapOverlayRefIds(summaryOf(withRefId(bucketFrame(['1', '2']), 'A')))).toEqual([]);
  });

  // A Prometheus histogram is one `le`-labelled field per frame, all under one refId.
  // Every frame is a cell source; none of them is an overlay.
  it('never treats a bucketed frame as an overlay', () => {
    const bucket = (le: string) =>
      withRefId(
        createDataFrame({
          fields: [
            { name: 'time', type: FieldType.time, values: [0, 100] },
            { name: 'value', type: FieldType.number, values: [1, 2], labels: { le } },
          ],
        }),
        'A'
      );

    expect(resolveHeatmapOverlayRefIds(summaryOf(bucket('0.1'), bucket('0.5')))).toEqual([]);
  });

  // A `byFrameRefID` override hits every frame under that refId, so overlaying a
  // shared one would pull the cells out of the heatmap as well.
  it('withholds a refId shared with a heatmap source frame', () => {
    const buckets = withRefId(bucketFrame(['1', '2']), 'A');

    expect(resolveHeatmapOverlayRefIds(summaryOf(buckets, overlayFrame('A', 'Trend')))).toEqual([]);
  });

  it('withholds a frame with no refId to match on', () => {
    const buckets = withRefId(bucketFrame(['1', '2']), 'A');

    expect(resolveHeatmapOverlayRefIds(summaryOf(buckets, overlayFrame('', 'Trend')))).toEqual([]);
  });

  it('withholds a companion frame with no time field to plot against', () => {
    const buckets = withRefId(bucketFrame(['1', '2']), 'A');
    const table = withRefId(categoryFrame(1, 3), 'B');

    expect(resolveHeatmapOverlayRefIds(summaryOf(buckets, table))).toEqual([]);
  });

  it('deduplicates refIds across a multi-frame overlay query', () => {
    const buckets = withRefId(bucketFrame(['1', '2']), 'A');

    expect(
      resolveHeatmapOverlayRefIds(summaryOf(buckets, overlayFrame('B', 'Trend'), overlayFrame('B', 'Baseline')))
    ).toEqual(['B']);
  });
});

describe('scoreMatrixHeatmap', () => {
  it('scores Good for a categorical numeric grid', () => {
    expect(scoreMatrixHeatmap(summaryOf(categoryFrame(3, 4)))).toBe(VisualizationSuggestionScore.Good);
  });

  it('does not fit when a time field is present (that is the binned layout)', () => {
    expect(scoreMatrixHeatmap(summaryOf(timeFrame(3, 4)))).toBeUndefined();
  });

  it('does not fit without a string field to label the rows', () => {
    expect(
      scoreMatrixHeatmap(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'a', type: FieldType.number, values: [1, 2] },
              { name: 'b', type: FieldType.number, values: [3, 4] },
            ],
          })
        )
      )
    ).toBeUndefined();
  });

  it('does not fit a single numeric column, which is a bar chart', () => {
    expect(scoreMatrixHeatmap(summaryOf(categoryFrame(1, 4)))).toBeUndefined();
  });

  it('does not fit a single row', () => {
    expect(scoreMatrixHeatmap(summaryOf(categoryFrame(3, 1)))).toBeUndefined();
  });
});

describe('scoreCartesian', () => {
  it('does not fit without a time field', () => {
    expect(
      scoreCartesian(
        summaryOf(createDataFrame({ fields: [{ name: 'value', type: FieldType.number, values: [1, 2, 3] }] }))
      )
    ).toBeUndefined();
  });

  it('does not fit without a numeric field', () => {
    expect(
      scoreCartesian(
        summaryOf(createDataFrame({ fields: [{ name: 'time', type: FieldType.time, values: [0, 100, 200] }] }))
      )
    ).toBeUndefined();
  });

  it('does not fit a single row', () => {
    expect(scoreCartesian(summaryOf(timeFrame(1, 1)))).toBeUndefined();
  });

  it('does not fit instant (snapshot) data', () => {
    expect(
      scoreCartesian(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'time', type: FieldType.time, values: [100, 100, 100] },
              { name: 'value', type: FieldType.number, values: [1, 2, 3] },
            ],
          })
        )
      )
    ).toBeUndefined();
  });

  it('scores OK for untyped time + number data', () => {
    expect(scoreCartesian(summaryOf(timeFrame(1, 3)))).toBe(VisualizationSuggestionScore.OK);
  });

  it('scores Good for explicit time series frame types', () => {
    expect(scoreCartesian(summaryOf(timeFrame(1, 3, DataFrameType.TimeSeriesWide)))).toBe(
      VisualizationSuggestionScore.Good
    );
  });
});

describe('scoreCategoryCartesian', () => {
  it('scores Good for a string + numeric table with no time field', () => {
    expect(scoreCategoryCartesian(summaryOf(categoryFrame(1, 5)))).toBe(VisualizationSuggestionScore.Good);
  });

  it('does not fit when a time field is present', () => {
    expect(scoreCategoryCartesian(summaryOf(timeFrame(1, 5)))).toBeUndefined();
  });

  it('does not fit without a string field to label the categories', () => {
    expect(
      scoreCategoryCartesian(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'a', type: FieldType.number, values: [1, 2] },
              { name: 'b', type: FieldType.number, values: [3, 4] },
            ],
          })
        )
      )
    ).toBeUndefined();
  });

  it('does not fit a single row', () => {
    expect(scoreCategoryCartesian(summaryOf(categoryFrame(1, 1)))).toBeUndefined();
  });

  it(`fits at ${CATEGORY_MAX_ROWS} rows and withholds at ${CATEGORY_MAX_ROWS + 1}`, () => {
    expect(scoreCategoryCartesian(summaryOf(categoryFrame(1, CATEGORY_MAX_ROWS)))).toBe(
      VisualizationSuggestionScore.Good
    );
    expect(scoreCategoryCartesian(summaryOf(categoryFrame(1, CATEGORY_MAX_ROWS + 1)))).toBeUndefined();
  });
});

describe('scoreScatter', () => {
  it('scores Good for two numeric fields with no time field', () => {
    expect(
      scoreScatter(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'x', type: FieldType.number, values: [1, 2, 3] },
              { name: 'y', type: FieldType.number, values: [4, 5, 6] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.Good);
  });

  it('does not fit when a time field is present', () => {
    expect(scoreScatter(summaryOf(timeFrame(2, 3)))).toBeUndefined();
  });

  it('does not fit a single numeric field', () => {
    expect(scoreScatter(summaryOf(categoryFrame(1, 3)))).toBeUndefined();
  });

  it('does not fit a single row', () => {
    expect(scoreScatter(summaryOf(categoryFrame(2, 1)))).toBeUndefined();
  });

  // Unlike the category branch, a value axis is not row-bounded — more points is
  // what a scatter is for. Preview cost is capped by PREVIEW_MAX_ROWS instead.
  it('still fits well past the category row ceiling', () => {
    expect(scoreScatter(summaryOf(categoryFrame(2, CATEGORY_MAX_ROWS * 10)))).toBe(VisualizationSuggestionScore.Good);
  });
});

describe('resolveMultiValueSuggestion', () => {
  const namedFrame = (names: string[]) =>
    createDataFrame({
      fields: names.map((name) => ({ name, type: FieldType.number, values: [1, 2] })),
    });

  it('resolves candlestick at Best from OHLC field names', () => {
    expect(resolveMultiValueSuggestion(summaryOf(namedFrame(['open', 'high', 'low', 'close'])))).toEqual({
      seriesType: 'candlestick',
      score: VisualizationSuggestionScore.Best,
    });
  });

  it('resolves boxplot at Best from five-number-summary field names', () => {
    expect(resolveMultiValueSuggestion(summaryOf(namedFrame(['min', 'q1', 'median', 'q3', 'max'])))).toEqual({
      seriesType: 'boxplot',
      score: VisualizationSuggestionScore.Best,
    });
  });

  // The guarantee that keeps four arbitrary metric columns out of a candlestick.
  it('does not resolve for arbitrary numeric columns', () => {
    expect(resolveMultiValueSuggestion(summaryOf(namedFrame(['a', 'b', 'c', 'd'])))).toBeUndefined();
  });

  it('does not resolve for a partial OHLC set', () => {
    expect(resolveMultiValueSuggestion(summaryOf(namedFrame(['open', 'high', 'low'])))).toBeUndefined();
  });

  it('does not throw when the summary carries no frames', () => {
    expect(resolveMultiValueSuggestion(getPanelDataSummary())).toBeUndefined();
  });
});

describe('resolvePartToWholeSlices', () => {
  it('reads one slice per row when there is a single numeric field', () => {
    expect(resolvePartToWholeSlices(summaryOf(categoryFrame(1, 10)))).toEqual({ mode: 'allValues', count: 10 });
  });

  it('reduces per field when there are several numeric fields', () => {
    expect(resolvePartToWholeSlices(summaryOf(categoryFrame(4, 10)))).toEqual({ mode: 'calculate', count: 4 });
  });

  // Calculate mode reduces each numeric field across every frame, so the row count
  // never reaches the chart and a time dimension is not disqualifying.
  it('reduces one slice per series for a multi-frame time series', () => {
    expect(resolvePartToWholeSlices(summaryOf(...multiSeriesTimeFrames(5, 200)))).toEqual({
      mode: 'calculate',
      count: 5,
    });
  });

  // A row per slice only makes sense when rows are categories, not timestamps.
  it('never reads rows as slices when the data carries a time dimension', () => {
    expect(resolvePartToWholeSlices(summaryOf(timeFrame(1, 10)))).toEqual({ mode: 'calculate', count: 1 });
  });

  it(`reads rows up to ${ALL_VALUES_MAX_ROWS} and reduces above it`, () => {
    expect(resolvePartToWholeSlices(summaryOf(categoryFrame(1, ALL_VALUES_MAX_ROWS)))).toEqual({
      mode: 'allValues',
      count: ALL_VALUES_MAX_ROWS,
    });
    // Past the ceiling a lone numeric field falls back to reducing, which yields a
    // single slice — so `scorePartToWhole` withholds it (asserted below).
    expect(resolvePartToWholeSlices(summaryOf(categoryFrame(1, ALL_VALUES_MAX_ROWS + 1)))).toEqual({
      mode: 'calculate',
      count: 1,
    });
  });
});

describe('scorePartToWhole', () => {
  it('does not fit without a numeric field', () => {
    expect(
      scorePartToWhole(
        summaryOf(createDataFrame({ fields: [{ name: 'label', type: FieldType.string, values: ['a', 'b'] }] }))
      )
    ).toBeUndefined();
  });

  // Withheld because reducing one numeric field is one 100% slice — not because the
  // data has a time dimension. See the multi-series case below.
  it('does not fit a single-series time series', () => {
    expect(scorePartToWhole(summaryOf(timeFrame(1, 3)))).toBeUndefined();
  });

  // The regression the `pie-parity.json` dashboard caught: reduced multi-series time
  // series is the commonest pie in Grafana (core suggests Pie chart / Donut chart for
  // exactly this), and a blanket snapshot-shape gate withheld the whole family.
  it('fits a multi-frame time series, which Calculate mode reduces to one slice per series', () => {
    expect(scorePartToWhole(summaryOf(...multiSeriesTimeFrames(5, 200)))).toBe(VisualizationSuggestionScore.Good);
  });

  it('fits a wide time frame with several value columns', () => {
    expect(scorePartToWhole(summaryOf(timeFrame(4, 200, DataFrameType.TimeSeriesWide)))).toBe(
      VisualizationSuggestionScore.Good
    );
  });

  // Core is observably silent here too, so the slice ceiling is the parity boundary.
  it(`does not fit a ${SLICE_MAX * 10}-series response`, () => {
    expect(scorePartToWhole(summaryOf(...multiSeriesTimeFrames(SLICE_MAX * 10, 20)))).toBeUndefined();
  });

  // Defect 3: `isInstant` is only ever assigned while walking a time field, so a
  // frame with no time column left it `undefined` and the old
  // `isNumericFrame || isInstant` gate dropped the canonical pie source outright.
  it('fits a string + number table with no time field and no dataplane type', () => {
    expect(scorePartToWhole(summaryOf(categoryFrame(1, 4)))).toBe(VisualizationSuggestionScore.Best);
  });

  it('scores Good for numeric frame types', () => {
    expect(
      scorePartToWhole(
        summaryOf(
          createDataFrame({
            meta: { type: DataFrameType.NumericWide },
            fields: [
              { name: 'a', type: FieldType.number, values: [1] },
              { name: 'b', type: FieldType.number, values: [2] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.Good);
  });

  it('scores Good for a label column with several value columns', () => {
    expect(scorePartToWhole(summaryOf(categoryFrame(4, 4)))).toBe(VisualizationSuggestionScore.Good);
  });

  it('does not fit a single slice, which is always 100%', () => {
    expect(
      scorePartToWhole(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'time', type: FieldType.time, values: [100] },
              { name: 'value', type: FieldType.number, values: [42] },
            ],
          })
        )
      )
    ).toBeUndefined();
  });

  it(`fits at ${SLICE_MAX} slices and withholds at ${SLICE_MAX + 1}`, () => {
    expect(scorePartToWhole(summaryOf(categoryFrame(SLICE_MAX, 2)))).toBe(VisualizationSuggestionScore.Good);
    expect(scorePartToWhole(summaryOf(categoryFrame(SLICE_MAX + 1, 2)))).toBeUndefined();
  });

  it('does not fit a lone numeric field past the all-values row ceiling', () => {
    expect(scorePartToWhole(summaryOf(categoryFrame(1, ALL_VALUES_MAX_ROWS + 1)))).toBeUndefined();
  });

  it('does not fit an empty response', () => {
    expect(scorePartToWhole(summaryOf())).toBeUndefined();
  });
});

describe('scoreHierarchy', () => {
  it('scores Best for a flame-graph nested-set frame', () => {
    expect(
      scoreHierarchy(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'level', type: FieldType.number, values: [0, 1] },
              { name: 'value', type: FieldType.number, values: [100, 40] },
              { name: 'self', type: FieldType.number, values: [60, 40] },
              { name: 'label', type: FieldType.string, values: ['root', 'child'] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.Best);
  });

  it('scores Best for the flamegraph preferred visualisation hint', () => {
    expect(
      scoreHierarchy(
        summaryOf(
          createDataFrame({
            meta: { preferredVisualisationType: 'flamegraph' },
            fields: [
              { name: 'time', type: FieldType.time, values: [0, 100, 200] },
              { name: 'depth', type: FieldType.number, values: [1, 2, 3] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.Best);
  });

  it('falls back to the flat categorical gate', () => {
    expect(scoreHierarchy(summaryOf(categoryFrame(1, 4)))).toBe(VisualizationSuggestionScore.Best);
    expect(scoreHierarchy(summaryOf(categoryFrame(4, 4)))).toBe(VisualizationSuggestionScore.Good);
  });

  it('does not fit a multi-point time series', () => {
    expect(scoreHierarchy(summaryOf(timeFrame(1, 3)))).toBeUndefined();
  });

  // The asymmetry with part-to-whole, which *does* fit this shape: hierarchy has no
  // `reduceOptions`, so `frameToHierarchy` would emit one node per timestamp
  // instead of one node per series.
  it('does not fit a multi-frame time series, unlike part-to-whole', () => {
    const summary = summaryOf(...multiSeriesTimeFrames(5, 200));

    expect(scorePartToWhole(summary)).toBe(VisualizationSuggestionScore.Good);
    expect(scoreHierarchy(summary)).toBeUndefined();
  });
});

describe('scoreMultivariate', () => {
  // Each number field is one axis, each row one polygon.
  it('scores Good for several metrics over a bounded set of rows', () => {
    expect(scoreMultivariate(summaryOf(categoryFrame(5, 3)))).toBe(VisualizationSuggestionScore.Good);
  });

  it('does not fit fewer than three number fields, which is a line and not a polygon', () => {
    expect(scoreMultivariate(summaryOf(categoryFrame(2, 5)))).toBeUndefined();
  });

  it('does not fit one row, which has nothing to be compared against', () => {
    expect(scoreMultivariate(summaryOf(categoryFrame(5, 1)))).toBeUndefined();
  });

  it(`fits at ${MULTIVARIATE_MAX_AXES} axes and withholds at ${MULTIVARIATE_MAX_AXES + 1}`, () => {
    expect(scoreMultivariate(summaryOf(categoryFrame(MULTIVARIATE_MAX_AXES, 2)))).toBe(
      VisualizationSuggestionScore.Good
    );
    expect(scoreMultivariate(summaryOf(categoryFrame(MULTIVARIATE_MAX_AXES + 1, 2)))).toBeUndefined();
  });

  it(`fits at ${MULTIVARIATE_MAX_SERIES} rows and withholds at ${MULTIVARIATE_MAX_SERIES + 1}`, () => {
    expect(scoreMultivariate(summaryOf(categoryFrame(3, MULTIVARIATE_MAX_SERIES)))).toBe(
      VisualizationSuggestionScore.Good
    );
    expect(scoreMultivariate(summaryOf(categoryFrame(3, MULTIVARIATE_MAX_SERIES + 1)))).toBeUndefined();
  });

  // Defect 2: the old gate was `fieldCountByType(number) >= 2` and nothing else,
  // so this scored OK and handed `radarToEChartsOption` 500 axes.
  it('does not fit a dense time series', () => {
    expect(scoreMultivariate(summaryOf(timeFrame(3, 500, DataFrameType.TimeSeriesWide)))).toBeUndefined();
  });

  // A Prometheus instant response of 500 series as one wide frame: 500 number fields.
  it('does not fit a wide frame of hundreds of series', () => {
    expect(scoreMultivariate(summaryOf(categoryFrame(500, 1)))).toBeUndefined();
  });

  it('does not fit several frames with number fields, because the chart reads one frame', () => {
    expect(scoreMultivariate(summaryOf(categoryFrame(3, 3), categoryFrame(3, 3)))).toBeUndefined();
  });
});

describe('scoreStream', () => {
  it('scores OK for a multi-layer time series', () => {
    expect(scoreStream(summaryOf(timeFrame(3, 3, DataFrameType.TimeSeriesWide)))).toBe(VisualizationSuggestionScore.OK);
  });

  it('scores OK for a one-frame-per-series response', () => {
    expect(scoreStream(summaryOf(timeFrame(1, 3), timeFrame(1, 3)))).toBe(VisualizationSuggestionScore.OK);
  });

  it('scores OK for a long frame, whose label column pivots into layers', () => {
    expect(
      scoreStream(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'time', type: FieldType.time, values: [1000, 1000, 2000, 2000] },
              { name: 'level', type: FieldType.string, values: ['error', 'warn', 'error', 'warn'] },
              { name: 'count', type: FieldType.number, values: [1, 2, 3, 4] },
            ],
          })
        )
      )
    ).toBe(VisualizationSuggestionScore.OK);
  });

  it('withholds for a single-layer time series (a filled area chart, not a river)', () => {
    expect(scoreStream(summaryOf(timeFrame(1, 3)))).toBeUndefined();
  });

  it('withholds for instant (single-timestamp) data', () => {
    expect(
      scoreStream(
        summaryOf(
          createDataFrame({
            fields: [
              { name: 'time', type: FieldType.time, values: [1000, 1000] },
              { name: 'a', type: FieldType.number, values: [1, 2] },
              { name: 'b', type: FieldType.number, values: [3, 4] },
            ],
          })
        )
      )
    ).toBeUndefined();
  });

  it('withholds without a time field', () => {
    expect(scoreStream(summaryOf(categoryFrame(2, 3)))).toBeUndefined();
  });

  it(`fits at ${STREAM_MAX_LAYERS} layers and withholds at ${STREAM_MAX_LAYERS + 1}`, () => {
    expect(scoreStream(summaryOf(timeFrame(STREAM_MAX_LAYERS, 3)))).toBe(VisualizationSuggestionScore.OK);
    expect(scoreStream(summaryOf(timeFrame(STREAM_MAX_LAYERS + 1, 3)))).toBeUndefined();
  });

  it('applies the layer ceiling to a one-frame-per-series response too', () => {
    const frames = Array.from({ length: STREAM_MAX_LAYERS + 1 }, () => timeFrame(1, 3));
    expect(scoreStream(summaryOf(...frames))).toBeUndefined();
  });

  it('withholds for an empty response', () => {
    expect(scoreStream(summaryOf())).toBeUndefined();
  });
});

describe('scoreTimeline', () => {
  const stateFrame = (rows: number) =>
    createDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: Array.from({ length: rows }, (_, row) => row * 1000) },
        { name: 'state', type: FieldType.string, values: Array.from({ length: rows }, (_, row) => `s${row % 3}`) },
      ],
    });

  it('scores OK for a time field with string states', () => {
    expect(scoreTimeline(summaryOf(stateFrame(3)))).toBe(VisualizationSuggestionScore.OK);
  });

  it('scores OK for a time field with number values', () => {
    expect(scoreTimeline(summaryOf(timeFrame(2, 3)))).toBe(VisualizationSuggestionScore.OK);
  });

  it('withholds without a time field', () => {
    expect(scoreTimeline(summaryOf(categoryFrame(1, 3)))).toBeUndefined();
  });

  it('withholds for an empty response', () => {
    expect(scoreTimeline(summaryOf())).toBeUndefined();
  });

  it('withholds at the number field limit, one lane per field', () => {
    expect(scoreTimeline(summaryOf(timeFrame(TIMELINE_NUMBER_FIELDS_LIMIT - 1, 3)))).toBe(
      VisualizationSuggestionScore.OK
    );
    expect(scoreTimeline(summaryOf(timeFrame(TIMELINE_NUMBER_FIELDS_LIMIT, 3)))).toBeUndefined();
  });

  it('withholds for logs', () => {
    const logs = stateFrame(3);
    logs.meta = { preferredVisualisationType: 'logs' };
    expect(scoreTimeline(summaryOf(logs))).toBeUndefined();
  });

  it('applies the status history row ceiling only when given', () => {
    const tooLong = summaryOf(stateFrame(STATUS_HISTORY_MAX_ROWS + 1));
    expect(scoreTimeline(summaryOf(stateFrame(STATUS_HISTORY_MAX_ROWS)), STATUS_HISTORY_MAX_ROWS)).toBe(
      VisualizationSuggestionScore.OK
    );
    expect(scoreTimeline(tooLong, STATUS_HISTORY_MAX_ROWS)).toBeUndefined();
    expect(scoreTimeline(tooLong)).toBe(VisualizationSuggestionScore.OK);
  });
});
