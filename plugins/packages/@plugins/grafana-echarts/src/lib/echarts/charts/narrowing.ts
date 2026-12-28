import { cartesianTimeSeriesTypes, multiValueSeriesTypes } from 'editor/cartesian';
import {
  categoricalAxisSeriesTypes,
  categoricalOnlySeriesType,
  heatmapSeriesTypes,
  hierarchySeriesTypes,
  supportsTimeAxisSeriesTypes,
} from 'editor/constants';
import { gaugeSeriesTypes } from 'editor/gauge';
import { geoSeriesTypes } from 'editor/geo';
import { multivariateSeriesTypes } from 'editor/radar';
import { statSeriesTypes } from 'editor/stat';
import { streamSeriesTypes } from 'editor/stream';
import { timelineSeriesTypes } from 'editor/timeline';
import {
  type CartesianSingleValueSeriesType,
  type CategoricalAxisSeriesType,
  type CategoricalOnlySeriesType,
  type GaugeSeriesType,
  type GeoSeriesType,
  type HeatmapSeriesType,
  type HierarchySeriesType,
  type MultiValueSeriesType,
  type MultivariateSeriesType,
  type SeriesType,
  type SeriesTypeOption,
  type StatSeriesType,
  type StreamSeriesType,
  type TimelineSeriesType,
  type TimeAxisSupportsSeriesType,
} from 'editor/types';
import { relationsSeriesTypes } from 'editor/relations/constants';
import { type RelationsSeriesType } from 'editor/relations/types';
// Categorical charts like pie and radar cannot render a cartesian axis
export function isCategoricalOnlySeriesType(type: SeriesType): type is CategoricalOnlySeriesType {
  return categoricalOnlySeriesType.some((t) => t === type);
}

// Cartesian charts can still render categorical data
export function isCategoricalAxisSeriesType(type: SeriesType): type is CategoricalAxisSeriesType {
  return categoricalAxisSeriesTypes.some((t) => t === type);
}

export function isTimeAxisSupportedForSeriesType(type: SeriesType): type is TimeAxisSupportsSeriesType {
  return supportsTimeAxisSeriesTypes.some((t) => t === type);
}

/**
 * A scatter panel with no time field draws on a number x axis, as the Auto series mapping of core XY chart:
 * the first number field of each frame is X, and each other number field is one series.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/xychart/utils.ts
 */
export function isNumberXScatter(type: SeriesType, hasTimeField: boolean): boolean {
  return !hasTimeField && (type === 'scatter' || type === 'effectScatter');
}

// Single value cartesian like line, bar, scatter. Accepts the wider
// `SeriesTypeOption` so callers holding a per-field override (which may be the
// `'Auto'` sentinel) can narrow directly; `'Auto'` simply never matches.
export function isCartesianSingleValueSeriesType(type: SeriesTypeOption): type is CartesianSingleValueSeriesType {
  return cartesianTimeSeriesTypes.some((t) => t === type);
}

// Multi-value cartesian like box-plot, candlestick
export function isMultiValueSeriesType(type: SeriesType): type is MultiValueSeriesType {
  return multiValueSeriesTypes.some((t) => t === type);
}

// Heatmap is its own beast
export function isHeatmapSeriesType(type: SeriesType): type is HeatmapSeriesType {
  return heatmapSeriesTypes.some((t) => t === type);
}

// Hierarchy charts like treemap and sunburst render a value-weighted tree
export function isHierarchySeriesType(type: SeriesType): type is HierarchySeriesType {
  return hierarchySeriesTypes.some((t) => t === type);
}

// Multivariate charts (radar, parallel coordinates) share
// the multivariate family panel and chart module.
export function isMultivariateSeriesType(type: SeriesType): type is MultivariateSeriesType {
  return multivariateSeriesTypes.some((t) => t === type);
}

// Relations charts (graph today; sankey and chord planned) render nodes plus the
// links between them, from Grafana's node-graph frame pair.
export function isRelationsSeriesType(type: SeriesType): type is RelationsSeriesType {
  return relationsSeriesTypes.some((t) => t === type);
}

// Geo charts draw markers on the `geo` coordinate system, not on a cartesian grid.
export function isGeoSeriesType(type: SeriesType): type is GeoSeriesType {
  return geoSeriesTypes.some((t) => t === type);
}

// Single-axis stream charts (themeRiver) render on the `singleAxis` coordinate
// system rather than a cartesian grid.
export function isStreamSeriesType(type: SeriesType): type is StreamSeriesType {
  return streamSeriesTypes.some((t) => t === type);
}

// Timeline charts (state timeline) draw bars of states over time with a `custom`
// series on a time x axis.
export function isTimelineSeriesType(type: SeriesType): type is TimelineSeriesType {
  return timelineSeriesTypes.some((t) => t === type);
}

// The stat family draws one cell for each value: text, and a sparkline.
export function isStatSeriesType(type: SeriesType): type is StatSeriesType {
  return statSeriesTypes.some((t) => t === type);
}

// Gauge charts draw one arc for each value. They have no axis.
export function isGaugeSeriesType(type: SeriesType): type is GaugeSeriesType {
  return gaugeSeriesTypes.some((t) => t === type);
}
