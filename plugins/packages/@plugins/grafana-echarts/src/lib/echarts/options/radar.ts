import { formattedValueToString, type GrafanaTheme2, type ValueFormatter } from '@grafana/data';
import { type VizLegendOptions } from '@grafana/schema';
import { type RadarComponentOption, type RadarSeriesOption } from 'echarts';
import { format } from 'echarts/core';
import { type ECBasicOption } from 'echarts/types/dist/shared';
import {
  RADAR_ANIMATION_ENABLED_DEFAULT,
  RADAR_FILL_AREA_OPACITY,
  RADAR_LINE_WIDTH_DEFAULT,
  RADAR_SHAPE_DEFAULT,
  RADAR_SPLIT_NUMBER_DEFAULT,
  RADAR_SYMBOL_SIZE_DEFAULT,
  RADAR_TICK_LABELS_DEFAULT,
} from 'editor/radar';
import { type RadarShape } from 'editor/types';
import { type RadarIndicator } from 'lib/echarts/converters/radar';
import { AXIS_FONT_SIZE, createBaseOptions, getThemeTextStyle, getUPlotGridColor } from 'lib/echarts/options/base';
import { applyAdvancedDefaults } from 'lib/echarts/options/editorMode';
import { type PanelOptions } from 'types';

/** Base option for radar charts. Indicator and series data are merged at render time. */
export const radarDefaultOptions: ECBasicOption = {
  ...createBaseOptions({ includeLegend: true }),
};

/* --- Radar option builders (parity uplift) -----------------------------------
 * Each helper omits its ECharts key at the default so an untouched radar renders
 * exactly as before, and only opted-in options add keys. */

/**
 * ECharts radar `series.areaStyle` for the Default-tier "Fill area" toggle: a
 * uniform-opacity fill under each polygon. Off/unset returns `undefined` so the
 * polygons are outlined only (unchanged). The per-polygon color is ECharts'
 * default (the series color), so the fill matches each polygon.
 * https://echarts.apache.org/en/option.html#series-radar.areaStyle
 */
export function getRadarAreaStyle(fillArea: boolean | undefined): RadarSeriesOption['areaStyle'] | undefined {
  return fillArea ? { opacity: RADAR_FILL_AREA_OPACITY } : undefined;
}

/**
 * ECharts radar `series.lineStyle` from the Advanced "Line width". Omitted at
 * unset/≤0 so ECharts' default stroke stands.
 * https://echarts.apache.org/en/option.html#series-radar.lineStyle.width
 */
export function getRadarLineStyle(lineWidth: number | undefined): RadarSeriesOption['lineStyle'] | undefined {
  return lineWidth != null && lineWidth > 0 ? { width: lineWidth } : undefined;
}

/**
 * ECharts radar symbol keys from the Advanced "Symbol size": `0` hides the vertex
 * markers (`symbol: 'none'`), a positive value sets `symbolSize`, and unset
 * returns `{}` (ECharts' default marker).
 * https://echarts.apache.org/en/option.html#series-radar.symbolSize
 */
export function getRadarSymbol(symbolSize: number | undefined): { symbol?: 'none'; symbolSize?: number } {
  if (symbolSize == null) {
    return {};
  }
  return symbolSize <= 0 ? { symbol: 'none' } : { symbolSize };
}

/* --- Web size -----------------------------------------------------------------
 * ECharts sizes a radar as `radius` percent of `min(width, height) / 2` and
 * defaults to 50% — a quarter of the panel's smaller dimension, so a 400x300
 * panel drew a 150px web inside 300px of height.
 *
 * Unlike `parallel`, radar cannot be given a layout box: `RadarModel` sets no
 * `layoutMode = 'box'`, so `left`/`top`/`right`/`bottom` are ignored and the
 * radius always measures against the whole canvas. The indicator names hang
 * outside that radius (`axisNameGap` + the name itself), so a long name on the
 * left or right side of a narrow panel can cross the canvas edge. `getRadarRadius`
 * uses the panel pixel dimensions to shrink the radius when a name would not fit.
 * The multivariate chart module sets `rebuildOnResize` for radar so a resize
 * applies the calculation again.
 */

/**
 * Outer web radius. Matches `PIE_OUTER_RADIUS`, so the two round families fill a
 * panel alike, and leaves room for the indicator names at the panel shapes
 * Grafana actually uses (which are wider than tall, making the cheap vertical
 * name gap the binding constraint rather than the wide side labels).
 */
const RADAR_OUTER_RADIUS = '75%';

/**
 * Web radius when a *native* ECharts legend shares the canvas. Radar cannot
 * reserve space for one the way a box-laid-out component can, so it gives back
 * roughly what the legend takes by shrinking instead. The Grafana DOM legend —
 * the default — needs none of this: `VizLayout` sizes the canvas before it
 * exists.
 */
const RADAR_OUTER_RADIUS_WITH_LEGEND = '62%';

/**
 * Lowest web radius, as a share of the default radius. Without this limit a
 * single long indicator name shrinks the web to a point. Names are cut to the
 * room left at this radius instead.
 */
const RADAR_MIN_RADIUS_RATIO = 0.5;

/**
 * Gap between the web and its indicator names, tightened from ECharts' 15px.
 *
 * The names are the one thing that has to fit *outside* the radius, and their
 * cost is fixed px while the radius is a proportion — so on a short panel the
 * top name is squeezed against the canvas edge. With the stock gap the top name
 * clips below roughly 250px of panel height, which includes Grafana's default
 * 8-row panel; at 8px it clears down to about 190px. Buying that back through
 * the gap rather than a smaller radius keeps the web the size it should be, and
 * labels sitting closer to their axis reads more like the rest of Grafana
 * anyway. Same lesson as the parallel `LABEL_HALF_LINE`: a centred label reaches
 * further from its anchor than a jsdom measurement suggests.
 */
const RADAR_AXIS_NAME_GAP = 8;

/** The ring count of ECharts when `radar.splitNumber` is not set. */
const RADAR_DEFAULT_SPLIT_NUMBER = 5;

/** Space between an indicator name and the panel edge. */
const RADAR_AXIS_NAME_EDGE_GAP = 4;

const RADIAN_EPSILON = 1e-4;
const TWO_PI = Math.PI * 2;
const RADAR_DEFAULT_START_ANGLE = Math.PI / 2;

const remRadian = (radian: number) => ((radian % TWO_PI) + TWO_PI) % TWO_PI;
const isAroundZero = (value: number) => Math.abs(value) < RADIAN_EPSILON;
const getRadarLabelFont = (theme: GrafanaTheme2) => `${AXIS_FONT_SIZE}px ${theme.typography.fontFamily}`;
const getDefaultRadiusPercent = (hasNativeLegend: boolean) =>
  parseFloat(hasNativeLegend ? RADAR_OUTER_RADIUS_WITH_LEGEND : RADAR_OUTER_RADIUS);
const getDefaultRadiusPixels = (hasNativeLegend: boolean, plotWidth: number, plotHeight: number) =>
  ((Math.min(plotWidth, plotHeight) / 2) * getDefaultRadiusPercent(hasNativeLegend)) / 100;
const getIndicatorAngle = (index: number, count: number) => {
  const rawAngle = RADAR_DEFAULT_START_ANGLE + (index * TWO_PI) / count;
  return Math.atan2(Math.sin(rawAngle), Math.cos(rawAngle));
};

/** Alignment of one indicator name, mirroring ECharts `endTextLayout` for horizontal text. */
function getAxisNameAlignment(angle: number): {
  align: 'center' | 'left' | 'right';
  verticalAlign: 'bottom' | 'middle' | 'top';
} {
  const rotationDiff = remRadian(-angle);
  if (isAroundZero(rotationDiff - Math.PI / 2)) {
    return { align: 'center', verticalAlign: 'top' };
  }
  if (isAroundZero(rotationDiff - Math.PI * 1.5)) {
    return { align: 'center', verticalAlign: 'bottom' };
  }
  if (rotationDiff > Math.PI / 2 && rotationDiff < Math.PI * 1.5) {
    return { align: 'right', verticalAlign: 'middle' };
  }
  return { align: 'left', verticalAlign: 'middle' };
}

/**
 * The radar web radius that keeps every full indicator name inside the canvas,
 * with a lower limit. Returns the default percentage when the panel has no
 * dimensions or the names fit at the default radius. The caller cuts any name
 * that is wider than the room left at the chosen radius.
 */
function getRadarRadius(
  indicatorNames: string[],
  theme: GrafanaTheme2,
  hasNativeLegend: boolean,
  plotWidth: number | undefined,
  plotHeight: number | undefined
): number | string {
  const defaultRadius = hasNativeLegend ? RADAR_OUTER_RADIUS_WITH_LEGEND : RADAR_OUTER_RADIUS;
  if (plotWidth == null || plotHeight == null || !(plotWidth > 0) || !(plotHeight > 0) || indicatorNames.length === 0) {
    return defaultRadius;
  }

  const defaultPixels = getDefaultRadiusPixels(hasNativeLegend, plotWidth, plotHeight);
  // ECharts defaults for the radar center and start angle; the option does not override them.
  const cx = plotWidth / 2;
  const cy = plotHeight / 2;
  const font = getRadarLabelFont(theme);
  let maxDistance = Infinity;

  indicatorNames.forEach((name, index) => {
    const angle = getIndicatorAngle(index, indicatorNames.length);
    const { align, verticalAlign } = getAxisNameAlignment(angle);
    const rect = format.getTextRect(name, font, align, verticalAlign);
    const ux = Math.cos(angle);
    const uy = -Math.sin(angle);

    // The name anchor is at center + u * (radius + gap); the rect is relative to the anchor.
    if (ux > RADIAN_EPSILON) {
      maxDistance = Math.min(maxDistance, (plotWidth - RADAR_AXIS_NAME_EDGE_GAP - cx - rect.x - rect.width) / ux);
    } else if (ux < -RADIAN_EPSILON) {
      maxDistance = Math.min(maxDistance, (cx + rect.x - RADAR_AXIS_NAME_EDGE_GAP) / -ux);
    }
    if (uy > RADIAN_EPSILON) {
      maxDistance = Math.min(maxDistance, (plotHeight - RADAR_AXIS_NAME_EDGE_GAP - cy - rect.y - rect.height) / uy);
    } else if (uy < -RADIAN_EPSILON) {
      maxDistance = Math.min(maxDistance, (cy + rect.y - RADAR_AXIS_NAME_EDGE_GAP) / -uy);
    }
  });

  const maxPixels = maxDistance - RADAR_AXIS_NAME_GAP;
  if (!Number.isFinite(maxPixels) || maxPixels >= defaultPixels) {
    return defaultRadius;
  }
  return Math.max(Math.floor(defaultPixels * RADAR_MIN_RADIUS_RATIO), Math.floor(maxPixels));
}

/**
 * The room each indicator name has at the chosen radius. A name that appears
 * on more than one axis gets the narrowest room.
 */
function getIndicatorNameWidthLimits(indicatorNames: string[], radius: number, plotWidth: number): Map<string, number> {
  const cx = plotWidth / 2;
  const limits = new Map<string, number>();

  indicatorNames.forEach((name, index) => {
    const angle = getIndicatorAngle(index, indicatorNames.length);
    const { align } = getAxisNameAlignment(angle);
    const anchorX = cx + Math.cos(angle) * (radius + RADAR_AXIS_NAME_GAP);
    const rightEdge = plotWidth - RADAR_AXIS_NAME_EDGE_GAP;
    const leftEdge = RADAR_AXIS_NAME_EDGE_GAP;
    const width =
      align === 'left'
        ? rightEdge - anchorX
        : align === 'right'
          ? anchorX - leftEdge
          : 2 * Math.min(anchorX - leftEdge, rightEdge - anchorX);
    // `truncateText` subtracts 1px from the limit, and the anchor can be fractional.
    const limit = Math.max(0, Math.ceil(width) + 1);
    const previous = limits.get(name);
    limits.set(name, previous == null ? limit : Math.min(previous, limit));
  });

  return limits;
}

/**
 * The ECharts `radar` coordinate component: the data-derived `indicator` axes,
 * the web radius, the themed web and indicator names, plus the Advanced "Shape"
 * (`polygon` default / `circle`) and "Rings" (`splitNumber`). The two Advanced
 * keys are still omitted at their defaults; radius, web colors and name styling
 * are always written, because ECharts' defaults for those are what left the web
 * small, its labels a muted grey, and the web in its light-theme colors on every
 * panel.
 * https://echarts.apache.org/en/option.html#radar
 */
export function getRadarComponent(
  indicator: RadarIndicator[],
  shape: RadarShape | undefined,
  splitNumber: number | undefined,
  theme: GrafanaTheme2,
  legend?: VizLegendOptions,
  plotWidth?: number,
  plotHeight?: number,
  tickFormatters?: ValueFormatter[]
): RadarComponentOption {
  const hasNativeLegend = legend?.placement === 'bottom' || legend?.placement === 'right';
  const indicatorNames = indicator.map((axis) => axis.name);
  const radius = getRadarRadius(indicatorNames, theme, hasNativeLegend, plotWidth, plotHeight);
  const widthLimits =
    plotWidth != null && plotHeight != null && plotWidth > 0 && plotHeight > 0
      ? getIndicatorNameWidthLimits(
          indicatorNames,
          typeof radius === 'number' ? radius : getDefaultRadiusPixels(hasNativeLegend, plotWidth, plotHeight),
          plotWidth
        )
      : undefined;
  const font = getRadarLabelFont(theme);
  const outerTick = splitNumber != null && splitNumber > 0 ? splitNumber : RADAR_DEFAULT_SPLIT_NUMBER;

  return {
    // Each axis has its own scale, so each indicator has its own label formatter. ECharts keeps an
    // `axisLabel` key of an indicator: `RadarModel.optionUpdated` merges the shared `axisLabel` into
    // it without overwrite. The option docs do not list this key.
    // https://github.com/apache/echarts/blob/6.1.0/src/coord/radar/RadarModel.ts
    // Only the outer tick of each axis has a label. The labels of all ticks overlap near the center,
    // where the axes meet. ECharts gives the formatter the tick index, and the outer tick is the ring count.
    indicator: tickFormatters
      ? indicator.map((axis, index) => ({
          ...axis,
          axisLabel: {
            formatter: (value: number, tick: number) =>
              tick === outerTick ? formattedValueToString(tickFormatters[index](value)) : '',
          },
        }))
      : indicator,
    // https://echarts.apache.org/en/option.html#radar.axisLabel
    ...(tickFormatters ? { axisLabel: { show: true, ...getThemeTextStyle(theme), fontSize: AXIS_FONT_SIZE } } : {}),
    radius,
    axisNameGap: RADAR_AXIS_NAME_GAP,
    axisName: {
      ...getThemeTextStyle(theme),
      fontSize: AXIS_FONT_SIZE,
      ...(widthLimits
        ? {
            formatter: (name?: string) => {
              if (name == null) {
                return '';
              }
              const width = widthLimits.get(name);
              return width == null ? name : format.truncateText(name, width, font);
            },
          }
        : {}),
    },
    // Match the parallel axes: rings use the uPlot grid color and spokes the theme
    // border. ECharts uses the same light-theme greys in both themes.
    splitLine: { show: true, lineStyle: { color: getUPlotGridColor(theme) } },
    axisLine: { show: true, lineStyle: { color: theme.colors.border.medium } },
    // ECharts alternates filled bands between the rings. No core Grafana panel has
    // them, and they add no reading aid, so they are off. There is no editor option.
    splitArea: { show: false },
    ...(shape === 'circle' ? { shape: 'circle' } : {}),
    ...(splitNumber != null && splitNumber > 0 ? { splitNumber } : {}),
  };
}

/**
 * Default values for every Advanced-gated radar option, keyed by its
 * `PanelOptions` path. Spread over the stored options in Default editor mode (see
 * `applyRadarEditorModeDefaults`) so a panel with Advanced values configured and
 * then hidden renders exactly like an untouched radar. The Default-tier
 * `radarFillArea` is intentionally absent (it is never hidden). `animation` is
 * included so Default mode restores animation too. Mirrors `ADVANCED_PIE_DEFAULTS`.
 */
export const ADVANCED_RADAR_DEFAULTS: Partial<PanelOptions> = {
  radarShape: RADAR_SHAPE_DEFAULT,
  radarLineWidth: RADAR_LINE_WIDTH_DEFAULT,
  radarSymbolSize: RADAR_SYMBOL_SIZE_DEFAULT,
  radarSplitNumber: RADAR_SPLIT_NUMBER_DEFAULT,
  radarTickLabels: RADAR_TICK_LABELS_DEFAULT,
  animation: { enabled: RADAR_ANIMATION_ENABLED_DEFAULT },
};

/**
 * Normalize a radar panel's options for rendering by editor mode: Default mode
 * spreads `ADVANCED_RADAR_DEFAULTS` over them so hidden Advanced values don't
 * affect the render; Advanced / API mode passes them through. Registered in the
 * `editorMode.ts` dispatch for the multivariate family.
 */
export function applyRadarEditorModeDefaults(options: PanelOptions): PanelOptions {
  return applyAdvancedDefaults(options, ADVANCED_RADAR_DEFAULTS);
}
