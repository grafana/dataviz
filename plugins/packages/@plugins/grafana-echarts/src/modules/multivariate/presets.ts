import { type VisualizationPresetsSupplier, type VisualizationSuggestion } from '@grafana/data';
import { seriesTypePath } from 'editor/constants';
import { PARALLEL_LAYOUT_DEFAULT, PARALLEL_LINE_OPACITY_DEFAULT, PARALLEL_SMOOTH_DEFAULT } from 'editor/parallel';
import { RADAR_FILL_AREA_DEFAULT, RADAR_LINE_WIDTH_DEFAULT, RADAR_SHAPE_DEFAULT } from 'editor/radar';
import { type EChartsFieldConfig } from 'editor/types';
import { previewCardOptions } from 'lib/echarts/charts/suggestionCards';
import {
  MULTIVARIATE_MAX_SERIES,
  MULTIVARIATE_MIN_AXES,
  MULTIVARIATE_PREVIEW_MAX_ROWS,
} from 'lib/echarts/charts/suggestionLimits';
import { seriesToWideFrame } from 'lib/echarts/converters/multivariate';
import { isNumberField } from 'lib/grafana/narrowing';
import { type PanelOptions } from 'types';

// Presets for the multivariate family. Core Grafana has no radar or parallel panel, so the presets are our own.
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/stat/presets.ts

type MultivariatePreset = VisualizationSuggestion<PanelOptions, EChartsFieldConfig>;

/** The largest number of rows for which filled polygons stay readable where they overlap. */
export const MULTIVARIATE_FILL_MAX_ROWS = 5;

/** The line opacity (0–100) of the preset for many rows. */
export const MULTIVARIATE_DENSE_LINE_OPACITY = 40;

const cardOptions = previewCardOptions({ maxRows: MULTIVARIATE_PREVIEW_MAX_ROWS });

/** Each preset sets all the style options, so the result does not change with the options before it. */
const BASE_OPTIONS = {
  radarFillArea: RADAR_FILL_AREA_DEFAULT,
  radarShape: RADAR_SHAPE_DEFAULT,
  radarLineWidth: RADAR_LINE_WIDTH_DEFAULT,
  parallelSmooth: PARALLEL_SMOOTH_DEFAULT,
  parallelLayout: PARALLEL_LAYOUT_DEFAULT,
  parallelLineOpacity: PARALLEL_LINE_OPACITY_DEFAULT,
} satisfies Partial<PanelOptions>;

const preset = (name: string, description: string, options: Partial<PanelOptions>): MultivariatePreset => ({
  name,
  description,
  options: { ...BASE_OPTIONS, ...options },
  cardOptions,
});

const filledRadar = preset('Filled radar', 'Radar with a filled area for each row', {
  [seriesTypePath]: 'radar',
  radarFillArea: true,
});

const lineRadar = preset('Line radar', 'Radar with lines only', { [seriesTypePath]: 'radar' });

// Shape and line opacity are Advanced options: Default editor mode resets them, so these presets set Advanced mode.
const circleRadar = preset('Circle radar', 'Radar with lines only on a circle grid', {
  [seriesTypePath]: 'radar',
  editorMode: 'advanced',
  radarShape: 'circle',
});

const smoothParallel = preset('Smooth parallel', 'Parallel coordinates with smooth lines', {
  [seriesTypePath]: 'parallel',
  parallelSmooth: true,
});

const denseParallel = preset('Dense parallel', 'Parallel coordinates with faint lines, for many rows', {
  [seriesTypePath]: 'parallel',
  editorMode: 'advanced',
  parallelLineOpacity: MULTIVARIATE_DENSE_LINE_OPACITY,
});

export const multivariatePresetsSupplier: VisualizationPresetsSupplier<PanelOptions, EChartsFieldConfig> = ({
  dataSummary,
}) => {
  // The frame that the panel draws: the series shape as one wide frame, else the first frame with a number field.
  const frames = dataSummary?.rawFrames ?? [];
  const wide = seriesToWideFrame(frames);
  const frame = wide === 'too-large' ? undefined : (wide ?? frames.find((f) => f.fields.some(isNumberField)));
  if (!frame) {
    return [];
  }
  const axes = frame.fields.filter(isNumberField).length;
  const rows = frame.length;

  // Past the row limit of the suggestions, polygons cannot be followed: only parallel, with faint lines first.
  if (rows > MULTIVARIATE_MAX_SERIES) {
    return [denseParallel, smoothParallel];
  }
  // Fewer axes than a polygon needs: a radar is a line.
  if (axes < MULTIVARIATE_MIN_AXES) {
    return [smoothParallel];
  }
  return [...(rows <= MULTIVARIATE_FILL_MAX_ROWS ? [filledRadar] : []), lineRadar, circleRadar, smoothParallel];
};
