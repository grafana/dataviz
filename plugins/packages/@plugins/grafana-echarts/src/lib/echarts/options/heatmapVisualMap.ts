import { colorManipulator, type DisplayProcessor, formattedValueToString, type GrafanaTheme2 } from '@grafana/data';
import { type GraphicComponentOption } from 'echarts';
import { type VisualMapComponentOption } from 'echarts/types/dist/shared';
import { getThemeTextStyle } from 'lib/echarts/options/base';
import { getCoreHeatmapColors, getHeatmapColors, isCoreHeatmapScheme } from 'lib/echarts/options/constants';
import {
  COLOR_SCALE_THICKNESS,
  getHeatmapColorScaleBarPosition,
  getHeatmapColorScaleLabels,
  getHeatmapColorScaleLayout,
} from 'lib/echarts/options/heatmapColorScale';
import {
  type HeatmapColorScalePlacement,
  type HeatmapColorScaleWidth,
  type HeatmapColorScheme,
} from 'lib/echarts/options/types';
import { type CoreHeatmapOptions } from 'types';

// ECharts positions the bar and its two handles as one box. This is how far a handle goes out of the 9 px bar.
// `handleSize` is 120%, the border is 1 px and `handleIcon` is 29 by 7. A side is 10.8 / 2 + 1 - 9 / 2 = 1.9 px, and an
// end is 10.8 * (7 / 29) / 2 + 1 = 2.3 px.
// https://echarts.apache.org/en/option.html#visualMap-continuous.handleSize
const HANDLE_OVERHANG = { side: 1.9, end: 2.3 };
const NO_OVERHANG = { side: 0, end: 0 };
// The items of a stepped bar have a fractional length. Without 1 px of overlap, the background shows between them as
// thin lines.
const PIECE_OVERLAP = 1;
const NO_LABEL = () => '';

/** Inputs for the shared heatmap color scale, decoupled from the binned/matrix data shapes. */
export interface HeatmapVisualMapParams {
  valueMin: number;
  valueMax: number;
  /** Encoded-tuple dimension holding the cell value (binned and matrix differ). */
  dimension: number;
  theme: GrafanaTheme2;
  seriesIndex: number;
  scheme?: HeatmapColorScheme;
  placement?: HeatmapColorScalePlacement;
  /** Core heatmap color options: opacity mode and a fixed value range. */
  color?: CoreHeatmapOptions['color'];
  formatDisplayValue: DisplayProcessor;
  width?: HeatmapColorScaleWidth;
  plotWidth?: number;
  plotHeight?: number;
}

export interface HeatmapColorScaleLegend {
  visualMap: VisualMapComponentOption;
  labels?: GraphicComponentOption;
  right: number;
  bottom: number;
}

/** Color stops for opacity mode. Enough stops to follow the exponential curve. */
const OPACITY_STOPS = 16;

/**
 * Opacity mode, like core Grafana: `fill` fades from clear to solid. With the
 * exponential scale the alpha is `t ^ exponent`, so low values stay visible.
 * ECharts interpolates linearly between the stops of `inRange.color`.
 * See https://echarts.apache.org/en/option.html#visualMap-continuous.inRange
 */
export function getOpacityColorStops(color: NonNullable<CoreHeatmapOptions['color']>, theme: GrafanaTheme2): string[] {
  const fill = theme.visualization.getColorByName(color.fill ?? 'dark-orange');
  const exponent = color.scale === 'exponential' ? (color.exponent ?? 0.5) : 1;
  return Array.from({ length: OPACITY_STOPS + 1 }, (_, i) =>
    colorManipulator.alpha(fill, (i / OPACITY_STOPS) ** exponent)
  );
}

/**
 * The color of `value` on the color scale `visualMap`, or `undefined` when the scale has no color for it.
 * ECharts gives the tooltip only the color of the hovered item. This gives the color of each other cell:
 * the color of its piece on a piecewise scale, and on a continuous scale the linear interpolation between
 * the stops of `inRange.color` that ECharts does.
 * https://echarts.apache.org/en/option.html#visualMap-piecewise.pieces
 * https://echarts.apache.org/en/option.html#visualMap-continuous.inRange
 */
export function getHeatmapColorAt(visualMap: VisualMapComponentOption, value: number): string | undefined {
  if (!Number.isFinite(value)) {
    return undefined;
  }
  if ('pieces' in visualMap) {
    const piece = visualMap.pieces?.find(({ gte, lt }) => (gte == null || value >= gte) && (lt == null || value < lt));
    return typeof piece?.color === 'string' ? piece.color : undefined;
  }
  const stops: unknown = visualMap.inRange?.color;
  const { min, max } = visualMap;
  if (!Array.isArray(stops) || stops.length < 2 || min == null || max == null) {
    return undefined;
  }
  // shortcut: a value outside the range gets the first or the last color, not the out-of-range color of
  // ECharts. Upgrade if a fixed color range must show that color in the tooltip.
  const position = Math.min(1, Math.max(0, (value - min) / (max - min))) * (stops.length - 1);
  const index = Math.min(Math.floor(position), stops.length - 2);
  // `decomposeColor` types its values as `any`.
  const channels = (stop: unknown): number[] => {
    const values: unknown = colorManipulator.decomposeColor(String(stop)).values;
    return Array.isArray(values) ? values.map(Number) : [0, 0, 0];
  };
  const [from, to] = [channels(stops[index]), channels(stops[index + 1])];
  const mix = (channel: number) => {
    const [a, b] = [from[channel] ?? 1, to[channel] ?? 1];
    return a + (b - a) * (position - index);
  };
  return `rgba(${Math.round(mix(0))}, ${Math.round(mix(1))}, ${Math.round(mix(2))}, ${mix(3)})`;
}

/** Count of the color groups of a continuous scale. A smaller color step is not visible. */
const CONTINUOUS_COLOR_GROUPS = 256;

/**
 * The color group of `value` on the color scale `visualMap`. The values of one group have one color on a
 * piecewise scale, and almost one color on a continuous scale. The large mode of the binned heatmap draws
 * the cells of one group as one path, with the color of the first cell.
 */
export function getHeatmapColorGroup(visualMap: VisualMapComponentOption, value: number | null): number {
  if (value == null || !Number.isFinite(value)) {
    return -1;
  }
  if ('pieces' in visualMap) {
    return (visualMap.pieces ?? []).findIndex(
      ({ gte, lt }) => (gte == null || value >= gte) && (lt == null || value < lt)
    );
  }
  const { min, max } = visualMap;
  if (min == null || max == null || max <= min) {
    return 0;
  }
  // A value out of the range has its own group, because ECharts gives it the out-of-range color.
  const position = (value - min) / (max - min);
  if (position < 0 || position > 1) {
    return position < 0 ? -2 : CONTINUOUS_COLOR_GROUPS;
  }
  return Math.min(Math.floor(position * CONTINUOUS_COLOR_GROUPS), CONTINUOUS_COLOR_GROUPS - 1);
}

export interface HeatmapColorScale {
  gradient: string;
  min: number;
  max: number;
}

function getColorGradient(visualMap: VisualMapComponentOption): string {
  if (!('pieces' in visualMap)) {
    const stops: unknown = visualMap.inRange?.color;
    return `linear-gradient(90deg, ${Array.isArray(stops) ? stops.join(', ') : ''})`;
  }
  const pieces = [...(visualMap.pieces ?? [])].sort((a, b) => (a.gte ?? -Infinity) - (b.gte ?? -Infinity));
  const width = 100 / pieces.length;
  const stops = pieces.map(({ color }, i) => `${String(color)} ${i * width}% ${(i + 1) * width}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function getHeatmapColorScale(
  visualMap: VisualMapComponentOption,
  range: Pick<HeatmapVisualMapParams, 'valueMin' | 'valueMax' | 'color'>
): HeatmapColorScale {
  return { gradient: getColorGradient(visualMap), ...getColorRange(range) };
}

function getColorRange({ valueMin, valueMax, color }: Pick<HeatmapVisualMapParams, 'valueMin' | 'valueMax' | 'color'>) {
  // A fixed color range (core's "Start/End color from value") overrides the data range.
  const min = color?.min ?? valueMin;
  const max = color?.max ?? valueMax;
  // Widen a degenerate single-value range so the scale still renders.
  return { min, max: max === min ? min + 1 : max };
}

/**
 * Continuous visualMap (the heatmap color scale) shared by the binned and matrix
 * layouts. Placed on the right (vertical) or bottom (horizontal) per `placement`,
 * so it sits within the grid margin the
 * heatmap reserves (see `getHeatmapGrid`) instead of overlapping the cells, axis,
 * or legend. `hoverLink` highlights the cells in a hovered value range.
 *
 * ECharts' `itemHeight` is the bar length and `itemWidth` its thickness in BOTH
 * orientations, so the same sizes apply to horizontal and vertical.
 * See https://echarts.apache.org/en/option.html#visualMap-continuous
 */
export function getHeatmapColorScaleLegend({
  valueMin,
  valueMax,
  dimension,
  theme,
  seriesIndex,
  scheme,
  placement = 'right',
  color,
  formatDisplayValue,
  width,
  plotWidth,
  plotHeight,
}: HeatmapVisualMapParams): HeatmapColorScaleLegend {
  const { min, max: top } = getColorRange({ valueMin, valueMax, color });
  const max = color?.max ?? valueMax;
  const format = (value: number) => formattedValueToString(formatDisplayValue(value));
  const layout = getHeatmapColorScaleLayout({ placement, width, min, max, format, plotWidth, plotHeight });
  const horizontal = layout?.orient === 'horizontal';

  // `none` hides the color scale legend but still maps cell values to colors,
  // so the heatmap stays colored without the scale taking up panel space.
  // https://echarts.apache.org/en/option.html#visualMap-continuous.show
  const shared = {
    show: layout != null,
    orient: horizontal ? 'horizontal' : 'vertical',
    dimension,
    seriesIndex,
    hoverLink: true,
    padding: 0,
    textStyle: getThemeTextStyle(theme),
  } as const;
  const scale = {
    labels: layout && getHeatmapColorScaleLabels(layout, theme),
    right: layout?.right ?? 0,
    bottom: layout?.bottom ?? 0,
  };

  if (color?.mode !== 'opacity' && isCoreHeatmapScheme(scheme)) {
    // A core scheme has `steps` colors, and each color is for a value range of the same width. The first and
    // the last range have no outer limit, because core gives the end colors to the values out of the range.
    // The legend is a bar of one item for each color, highest value first.
    // https://echarts.apache.org/en/option.html#visualMap-piecewise.pieces
    const colors = getCoreHeatmapColors(scheme, theme.isDark, color?.steps, color?.reverse);
    const pieceWidth = (top - min) / colors.length;
    const pieces = colors.map((pieceColor, i) => ({
      ...(i > 0 && { gte: min + i * pieceWidth }),
      ...(i < colors.length - 1 && { lt: min + (i + 1) * pieceWidth }),
      color: pieceColor,
    }));
    const overlap = layout ? Math.min(PIECE_OVERLAP, layout.length) : 0;
    const itemLength = layout ? (layout.length + (colors.length - 1) * overlap) / colors.length : undefined;
    return {
      ...scale,
      visualMap: {
        type: 'piecewise',
        ...shared,
        ...(layout && getHeatmapColorScaleBarPosition(layout, NO_OVERHANG)),
        pieces: horizontal ? pieces : pieces.reverse(),
        itemSymbol: 'rect',
        itemGap: 0,
        showLabel: false,
        // A click on an item must not hide its cells: the color scale of core has no click.
        // https://echarts.apache.org/en/option.html#visualMap-piecewise.selectedMode
        selectedMode: false,
        ...(layout && {
          itemWidth: horizontal ? itemLength : COLOR_SCALE_THICKNESS,
          itemHeight: horizontal ? COLOR_SCALE_THICKNESS : itemLength,
          itemGap: -overlap,
        }),
      },
    };
  }

  const gradient = color?.mode === 'opacity' ? getOpacityColorStops(color, theme) : getHeatmapColors(scheme);
  return {
    ...scale,
    visualMap: {
      type: 'continuous',
      ...shared,
      ...(layout && getHeatmapColorScaleBarPosition(layout, HANDLE_OVERHANG)),
      ...(layout && { itemWidth: COLOR_SCALE_THICKNESS, itemHeight: layout.length }),
      min,
      max: top,
      calculable: true,
      formatter: NO_LABEL,
      inRange: { color: color?.mode !== 'opacity' && color?.reverse ? [...gradient].reverse() : gradient },
    },
  };
}

export function getHeatmapVisualMap(params: HeatmapVisualMapParams): VisualMapComponentOption {
  return getHeatmapColorScaleLegend(params).visualMap;
}

export function getHeatmapColorScaleOption({ visualMap, labels }: HeatmapColorScaleLegend): {
  visualMap: VisualMapComponentOption;
  graphic?: GraphicComponentOption;
} {
  return { visualMap, ...(labels && { graphic: labels }) };
}
