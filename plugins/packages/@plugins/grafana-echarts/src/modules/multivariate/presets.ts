import { createTheme, type VisualizationPresetsSupplier, type VisualizationSuggestion } from '@grafana/data';
import { seriesTypePath } from 'editor/constants';
import {
  PARALLEL_LAYOUT_DEFAULT,
  PARALLEL_LINE_OPACITY_DEFAULT,
  PARALLEL_LINE_WIDTH_DEFAULT,
  PARALLEL_SMOOTH_DEFAULT,
} from 'editor/parallel';
import {
  RADAR_FILL_AREA_DEFAULT,
  RADAR_LINE_WIDTH_DEFAULT,
  RADAR_SHAPE_DEFAULT,
  RADAR_SPLIT_NUMBER_DEFAULT,
  RADAR_TICK_LABELS_DEFAULT,
  RADAR_SYMBOL_SIZE_DEFAULT,
} from 'editor/radar';
import { type EChartsFieldConfig } from 'editor/types';
import { previewCardOptions } from 'lib/echarts/charts/suggestionCards';
import { getMultivariateIssue } from 'lib/echarts/charts/multivariateIssue';
import { MULTIVARIATE_PREVIEW_MAX_ROWS } from 'lib/echarts/charts/suggestionLimits';
import { findCategoricalFrame } from 'lib/echarts/converters/frames';
import { seriesToWideFrame } from 'lib/echarts/converters/multivariate';
import { type PanelOptions } from 'types';

// Presets for the multivariate family. Core Grafana has no radar or parallel panel, so the presets are our own.
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/stat/presets.ts

type MultivariatePreset = VisualizationSuggestion<PanelOptions, EChartsFieldConfig>;

/** The largest number of rows for which filled polygons stay readable where they overlap. */
export const MULTIVARIATE_FILL_MAX_ROWS = 5;

/**
 * The largest number of rows for which the Parallel preset keeps opaque lines. In a browser, faint lines were
 * hard to see at 14 and 25 rows, and opaque lines hid each other at 40 rows.
 */
export const MULTIVARIATE_OPAQUE_MAX_ROWS = 30;

/** The line opacity (0–100) of the preset for many rows. */
export const MULTIVARIATE_DENSE_LINE_OPACITY = 40;

// `getMultivariateIssue` uses the theme only for row colors, and the issue does not depend on them.
const ISSUE_THEME = createTheme();

const cardOptions = previewCardOptions({ maxRows: MULTIVARIATE_PREVIEW_MAX_ROWS });

/**
 * Each preset sets all the style options, so the result does not change with the options before it.
 * This includes the Advanced options that Default editor mode hides: a preset can set Advanced mode.
 */
const BASE_OPTIONS = {
  radarFillArea: RADAR_FILL_AREA_DEFAULT,
  radarShape: RADAR_SHAPE_DEFAULT,
  radarLineWidth: RADAR_LINE_WIDTH_DEFAULT,
  radarSymbolSize: RADAR_SYMBOL_SIZE_DEFAULT,
  radarSplitNumber: RADAR_SPLIT_NUMBER_DEFAULT,
  radarTickLabels: RADAR_TICK_LABELS_DEFAULT,
  parallelSmooth: PARALLEL_SMOOTH_DEFAULT,
  parallelLayout: PARALLEL_LAYOUT_DEFAULT,
  parallelLineWidth: PARALLEL_LINE_WIDTH_DEFAULT,
  parallelLineOpacity: PARALLEL_LINE_OPACITY_DEFAULT,
} satisfies Partial<PanelOptions>;

const preset = (name: string, description: string, options: Partial<PanelOptions>): MultivariatePreset => ({
  name,
  description,
  options: { ...BASE_OPTIONS, ...options },
  cardOptions,
});

/** Radar: the area of each row is filled while the rows are few enough to stay readable where they overlap. */
const radar = (rows: number) =>
  preset('Radar', 'One polygon for each row', {
    [seriesTypePath]: 'radar',
    radarFillArea: rows <= MULTIVARIATE_FILL_MAX_ROWS,
  });

/** Parallel: smooth lines, which are faint when the rows are too many for opaque lines. */
const parallel = (rows: number) =>
  preset('Parallel', 'One smooth line for each row', {
    [seriesTypePath]: 'parallel',
    parallelSmooth: true,
    // Line opacity is an Advanced option: Default editor mode resets it, so the preset sets Advanced mode with it.
    ...(rows > MULTIVARIATE_OPAQUE_MAX_ROWS
      ? { editorMode: 'advanced', parallelLineOpacity: MULTIVARIATE_DENSE_LINE_OPACITY }
      : {}),
  });

/**
 * Each preset, with the values for few rows. `chart-options.json` of the Renderer lists them, because its build
 * has no data (`delivery.39`).
 */
export const MULTIVARIATE_PRESETS = [radar(0), parallel(0)];

export const multivariatePresetsSupplier: VisualizationPresetsSupplier<PanelOptions, EChartsFieldConfig> = ({
  dataSummary,
}) => {
  const frames = dataSummary?.rawFrames ?? [];
  // A card shows only when the panel draws its chart: the data issue of the renderer decides. The issues are
  // no number field, too many cells, all values empty, and fewer than 3 axes (radar) or 2 axes (parallel).
  const draws = (chart: 'radar' | 'parallel') => !getMultivariateIssue(frames, ISSUE_THEME, chart);

  // The rows of the frame that the panel draws: the series shape as one wide frame, else the first frame with
  // a number field.
  const wide = seriesToWideFrame(frames);
  const rows = (wide === 'too-large' ? undefined : (wide ?? findCategoricalFrame(frames)))?.length ?? 0;

  return [...(draws('radar') ? [radar(rows)] : []), ...(draws('parallel') ? [parallel(rows)] : [])];
};
