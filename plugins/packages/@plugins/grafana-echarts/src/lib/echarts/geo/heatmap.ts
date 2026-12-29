import { type HeatmapSeriesOption, type ScatterSeriesOption, type VisualMapComponentOption } from 'echarts';
import { type GeoHeatmap } from 'lib/grafana/geo/heatmap';
import { geoMarkerTooltip, type GeoTooltipContext } from './tooltip';

/** OpenLayers hit detection ignores a pixel with an alpha below this value (`ShaderBuilder.js`). */
const HIT_ALPHA = 0.05;

/**
 * The radius in px of the area where OpenLayers finds a heatmap point below the pointer: the alpha of the point is
 * `HIT_ALPHA` or more. At the distance `d` from the point, the alpha is
 * `smoothstep(0, 1, (1 - d / (radius + blur)) * radius / max(1, blur)) * weight`. A point with a low weight has no
 * such area, and the result is 0.
 * https://github.com/openlayers/openlayers/blob/main/src/ol/layer/Heatmap.js (`createRenderer`)
 * https://github.com/openlayers/openlayers/blob/main/src/ol/render/webgl/ShaderBuilder.js (`u_hitDetection`)
 */
export function getHeatmapHitRadius(layer: Pick<GeoHeatmap, 'radius' | 'blur'>, weight: number): number {
  if (weight < HIT_ALPHA) {
    return 0;
  }
  // The inverse of smoothstep, `3x² - 2x³`, for a value from 0 to 1.
  const edge = 0.5 - Math.sin(Math.asin(1 - (2 * HIT_ALPHA) / weight) / 3);
  const slope = layer.radius / Math.max(1, layer.blur);
  return Math.max(0, (layer.radius + layer.blur) * (1 - edge / slope));
}

// Below the marker series of every layer (`TEXT_Z` in `markers.ts`), so a marker below a heatmap keeps its tooltip.
const HOVER_Z = 1;

/**
 * The hover targets of a heatmap layer with a tooltip. An ECharts heatmap on `geo` does not react to the mouse, so
 * a scatter series gives one circle for each point that core finds below the pointer (`getHeatmapHitRadius`). The
 * opacity 0 keeps the circles out of the canvas; zrender still finds them below the pointer.
 * https://echarts.apache.org/en/option.html#series-scatter.itemStyle.opacity
 */
export function buildHeatmapHoverSeries(layer: GeoHeatmap, ctx: GeoTooltipContext): ScatterSeriesOption {
  const targets = layer.points
    .map((point) => ({ point, radius: getHeatmapHitRadius(layer, point.weight) }))
    .filter((target) => target.radius > 0);
  return {
    type: 'scatter',
    coordinateSystem: 'geo',
    z: HOVER_Z,
    emphasis: { disabled: true },
    itemStyle: { opacity: 0 },
    tooltip: geoMarkerTooltip(
      layer,
      targets.map((target) => target.point),
      ctx
    ),
    data: targets.map(({ point, radius }) => ({ value: point.lonLat, symbolSize: radius * 2 })),
  };
}

/** The series and the visual map of one heatmap layer. */
export interface HeatmapLayerOption {
  series: HeatmapSeriesOption;
  visualMap: VisualMapComponentOption;
}

/**
 * One core heatmap layer as an ECharts heatmap series on the `geo` coordinate system. As OpenLayers `Heatmap`,
 * each point is a circle of `radius` px with a blur of `blur` px, and its alpha is the weight. The sum of the
 * alphas picks the gradient color. The heatmap has no hover state: see `buildHeatmapHoverSeries` for the tooltip.
 * https://echarts.apache.org/en/option.html#series-heatmap.pointSize
 * https://echarts.apache.org/en/option.html#series-heatmap.blurSize
 * https://openlayers.org/en/latest/apidoc/module-ol_layer_Heatmap-Heatmap.html
 */
export function buildHeatmapLayer(layer: GeoHeatmap, seriesIndex: number, z: number): HeatmapLayerOption {
  return {
    series: {
      type: 'heatmap',
      coordinateSystem: 'geo',
      silent: true,
      z,
      pointSize: layer.radius,
      blurSize: layer.blur,
      data: layer.points.map((p) => [p.lonLat[0], p.lonLat[1], p.weight]),
    },
    // An ECharts heatmap needs a visual map for its gradient. The weight is from 0 to 1. It is not shown.
    // https://echarts.apache.org/en/option.html#visualMap-continuous
    visualMap: {
      type: 'continuous',
      show: false,
      seriesIndex,
      dimension: 2,
      min: 0,
      max: 1,
      inRange: { color: layer.colors },
    },
  };
}
