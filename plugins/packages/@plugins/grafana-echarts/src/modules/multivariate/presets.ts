import { type VisualizationPresetsSupplier, type VisualizationSuggestion } from '@grafana/data';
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
  RADAR_SYMBOL_SIZE_DEFAULT,
} from 'editor/radar';
import { type EChartsFieldConfig } from 'editor/types';
import { previewCardOptions } from 'lib/echarts/charts/suggestionCards';
import { MULTIVARIATE_MIN_AXES, MULTIVARIATE_PREVIEW_MAX_ROWS } from 'lib/echarts/charts/suggestionLimits';
import { findCategoricalFrame } from 'lib/echarts/converters/frames';
import { seriesToWideFrame } from 'lib/echarts/converters/multivariate';
import { isNumberField } from 'lib/grafana/narrowing';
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

export const multivariatePresetsSupplier: VisualizationPresetsSupplier<PanelOptions, EChartsFieldConfig> = ({
  dataSummary,
}) => {
  // The frame that the panel draws: the series shape as one wide frame, else the first frame with a number field.
  const frames = dataSummary?.rawFrames ?? [];
  const wide = seriesToWideFrame(frames);
  const frame = wide === 'too-large' ? undefined : (wide ?? findCategoricalFrame(frames));
  // No presets for data that the panel does not draw: no number field, no rows, or too many cells.
  if (!frame?.length) {
    return [];
  }
  const axes = frame.fields.filter(isNumberField).length;
  const rows = frame.length;

  // With fewer axes than a polygon needs, a radar is a line: only parallel.
  return [...(axes >= MULTIVARIATE_MIN_AXES ? [radar(rows)] : []), parallel(rows)];
};
