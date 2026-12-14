/**
 * Numeric bounds for Visualization Suggestions: the data-shape gates each family
 * scores against, and the preview caps that keep a suggestion card cheap.
 *
 * Constants only — no imports from the resolvers or from `./fitness.ts`, for the
 * same reason `performance/constants.ts` is split from its resolvers: a test can
 * mock this module to cross a limit with a handful of rows instead of committing a
 * 500-row fixture.
 *
 * Two kinds of number live here, and they are not interchangeable:
 *
 * - **Gates** (`*_MIN`/`*_MAX`) decide whether a family is suggested at all. Above
 *   the ceiling the chart is unreadable or unbuildable, so the card is withheld
 *   rather than shown and left to fail — a 500-series Prometheus instant response
 *   as one wide frame would give `radarToEChartsOption` 500 axes.
 * - **Preview caps** (`PREVIEW_*`) never change what the suggestion *builds*.
 *   Grafana applies them only to the data behind the card (`maxSeries` slices
 *   `data.series`, `maxRows` truncates each field's `values`), so the panel the
 *   user creates from the card still sees the full response.
 *
 * See `docs/performance.md` for why previews degrade differently from panels.
 */

/**
 * Frames per preview card. Grafana renders each card as a real panel at 350x219
 * (`VisualizationSuggestionCard`), so without this every card runs the full
 * converter plus a canvas paint over the *entire* frame set — ten cards over a
 * 500-series response is ten full panel renders. Twenty series is already more
 * than reads at that size; it is a cost ceiling, not a design choice.
 */
export const PREVIEW_MAX_SERIES = 20;

/**
 * Rows per frame for the time-based previews (cartesian, stream). Above this the
 * extra points land inside a single card pixel, so they cost render time and add
 * no information.
 */
export const PREVIEW_MAX_ROWS = 500;

/**
 * Fewest axes worth drawing as a polygon. Radar with two indicators degenerates to
 * a line and parallel coordinates to a single segment, both of which the cartesian
 * family draws better.
 */
export const MULTIVARIATE_MIN_AXES = 3;

/**
 * Most axes radar/parallel can place before the indicator ring is illegible.
 * `frameToMultivariate` turns one *number field* into one axis, so this bounds
 * number fields — and it is the gate that stops a wide Prometheus response of
 * hundreds of series from reaching radar at all.
 */
export const MULTIVARIATE_MAX_AXES = 50;

/**
 * Most rows (polygons/polylines) a multivariate chart can overlay before the fills
 * stop being separable.
 */
export const MULTIVARIATE_MAX_SERIES = 12;

/**
 * Rows kept in a multivariate *preview*, i.e. polygons drawn on the card. The gate
 * already bounds rows at `MULTIVARIATE_MAX_SERIES`, so the cap is the same.
 */
export const MULTIVARIATE_PREVIEW_MAX_ROWS = MULTIVARIATE_MAX_SERIES;

/** Fewest slices that show a part-to-whole relationship. One slice is always 100%. */
export const SLICE_MIN = 2;

/**
 * Most slices a pie/funnel can carry. Matches core piechart's own `SLICE_MAX`, so
 * this plugin withholds where core withholds.
 */
export const SLICE_MAX = 30;

/**
 * Most rows the all-values slice mode accepts. Reducing a single numeric column
 * yields exactly one slice (a 100% pie), so a single-column frame has to be read
 * row-per-slice instead — but only while the row count is small enough to be a
 * category list rather than a series.
 */
export const ALL_VALUES_MAX_ROWS = 20;

/**
 * Most rows a categorical (no time field) cartesian chart accepts, matching core
 * barchart's own row gate: past this the category axis labels overlap illegibly.
 */
export const CATEGORY_MAX_ROWS = 50;

/** Fewest layers that make a stream graph rather than one filled area chart. */
export const STREAM_MIN_LAYERS = 2;

/**
 * Most layers a stream graph can stack while individual ribbons stay traceable.
 * `modules/stream/parity.md` already described this ceiling before it existed.
 */
export const STREAM_MAX_LAYERS = 20;

/**
 * Most edges a relations chart accepts. Force-directed layout is iterative and its
 * cost grows with edge count, so this is a render-time ceiling as much as a
 * legibility one.
 */
export const RELATIONS_MAX_EDGES = 500;

/**
 * Most nodes worth laying out as a chord ring. A chord gives every node an arc on
 * one circle, so it runs out of circumference far sooner than a force graph runs
 * out of canvas — past this the Chord card is dropped while Graph and Sankey stay.
 */
export const RELATIONS_CHORD_MAX_NODES = 40;

/** Most nodes a circular graph can place around one readable ring. */
export const RELATIONS_CIRCULAR_MAX_NODES = RELATIONS_CHORD_MAX_NODES;

/** Most nodes a Sankey can place in readable columns. */
export const RELATIONS_SANKEY_MAX_NODES = 100;

/** Most node columns a Sankey can show before the flow becomes hard to follow. */
export const RELATIONS_SANKEY_MAX_LEVELS = 12;

/**
 * Most numeric fields (X columns) a matrix heatmap accepts. Each becomes one tile
 * column with its field name as the axis label.
 */
export const HEATMAP_MATRIX_MAX_COLUMNS = 50;

/**
 * Most rows (Y categories) a matrix heatmap accepts. Higher than the column
 * ceiling because row labels stack vertically, where there is more room.
 */
export const HEATMAP_MATRIX_MAX_ROWS = 100;

/**
 * Number fields at which a timeline (state timeline, status history) is withheld:
 * each field is one lane, and past this the lanes do not fit on the Y axis.
 * Core's value (`fieldCountByType(FieldType.number) >= 30`, `state-timeline/module.tsx`).
 */
export const TIMELINE_NUMBER_FIELDS_LIMIT = 30;

/**
 * Most rows per frame a status history accepts. It draws one cell per row, so
 * past this the cells are too narrow to read. Core's value (`status-history/module.tsx`).
 */
export const STATUS_HISTORY_MAX_ROWS = 100;

/**
 * Most frames or number fields of a time series, and most rows of a table, that a stat panel is suggested for:
 * each one is a cell, and past this the cells are too small to read. Core's value (`MAX_STATS` in
 * `stat/suggestions.ts`). Core does not apply it to the number fields.
 */
export const STAT_MAX_VALUES = 50;

/** Most frames the stat preview card can see. Core's value (`MAX_STAT_PREVIEW_SERIES` in `stat/suggestions.ts`). */
export const STAT_PREVIEW_MAX_SERIES = 6;

/**
 * Most number fields for which a gauge is suggested: each field is one gauge, and past this the gauges are too
 * small to read. Core's value (`MAX_GAUGES`, `gauge/suggestions.ts`).
 */
export const GAUGE_MAX_VALUES = 10;
