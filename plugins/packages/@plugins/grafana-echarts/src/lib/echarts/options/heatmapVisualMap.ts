import { colorManipulator, type DisplayProcessor, formattedValueToString, type GrafanaTheme2 } from '@grafana/data';
import { type ContinuousVisualMapOption, type VisualMapComponentOption } from 'echarts/types/dist/shared';
import { getThemeTextStyle } from 'lib/echarts/options/base';
import { getCoreHeatmapColors, getHeatmapColors, isCoreHeatmapScheme } from 'lib/echarts/options/constants';
import { type HeatmapColorScalePlacement, type HeatmapColorScheme } from 'lib/echarts/options/types';
import { type CoreHeatmapOptions } from 'types';

/** Bar thickness (px), shared by both orientations (ECharts `itemWidth`). */
const VISUALMAP_ITEM_THICKNESS = 12;
/** Bar length (px) along the gradient; ECharts uses `itemHeight` in both orientations. */
const VISUALMAP_ITEM_LENGTH = 120;
const VISUALMAP_RIGHT_INSET = 0;
const VISUALMAP_BOTTOM_INSET = 0;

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
 * Continuous visualMap (the heatmap color scale) shared by the binned and matrix
 * layouts. Placed on the right (vertical) or bottom (horizontal) per `placement`,
 * inset from the panel edge and kept thin so it sits within the grid margin the
 * heatmap reserves (see `getHeatmapGrid`) instead of overlapping the cells, axis,
 * or legend. `hoverLink` highlights the cells in a hovered value range.
 *
 * ECharts' `itemHeight` is the bar length and `itemWidth` its thickness in BOTH
 * orientations, so the same sizes apply to horizontal and vertical.
 * See https://echarts.apache.org/en/option.html#visualMap-continuous
 */
export function getHeatmapVisualMap({
  valueMin,
  valueMax,
  dimension,
  theme,
  seriesIndex,
  scheme,
  placement = 'right',
  color,
  formatDisplayValue,
}: HeatmapVisualMapParams): VisualMapComponentOption {
  // A fixed color range (core's "Start/End color from value") overrides the data range.
  const min = color?.min ?? valueMin;
  const max = color?.max ?? valueMax;
  // Position/size the bar per placement. ECharts positions accept a number (px)
  // or a percent/keyword string, so plain px numbers are used here.
  const orientation: Pick<
    ContinuousVisualMapOption,
    'orient' | 'left' | 'right' | 'top' | 'bottom' | 'itemWidth' | 'itemHeight'
  > =
    placement === 'bottom'
      ? {
          orient: 'horizontal',
          bottom: VISUALMAP_BOTTOM_INSET,
          left: 'center',
          itemWidth: VISUALMAP_ITEM_THICKNESS,
          itemHeight: VISUALMAP_ITEM_LENGTH,
        }
      : {
          orient: 'vertical',
          right: VISUALMAP_RIGHT_INSET,
          top: 'middle',
          itemWidth: VISUALMAP_ITEM_THICKNESS,
          itemHeight: VISUALMAP_ITEM_LENGTH,
        };

  // Widen a degenerate single-value range so the scale still renders.
  const top = max === min ? min + 1 : max;
  // `none` hides the color scale legend but still maps cell values to colors,
  // so the heatmap stays colored without the scale taking up panel space.
  // https://echarts.apache.org/en/option.html#visualMap-continuous.show
  const shared = {
    show: placement !== 'none',
    dimension,
    seriesIndex,
    hoverLink: true,
    textStyle: getThemeTextStyle(theme),
  };
  const format = (value: number) => formattedValueToString(formatDisplayValue(value));

  if (color?.mode !== 'opacity' && isCoreHeatmapScheme(scheme)) {
    // A core scheme has `steps` colors, and each color is for a value range of the same width. The first and
    // the last range have no outer limit, because core gives the end colors to the values out of the range.
    // The legend is a bar of one item for each color, highest value first, with a label at each end only.
    // https://echarts.apache.org/en/option.html#visualMap-piecewise.pieces
    const colors = getCoreHeatmapColors(scheme, theme.isDark, color?.steps, color?.reverse);
    const width = (top - min) / colors.length;
    const pieces = colors.map((pieceColor, i) => ({
      ...(i > 0 && { gte: min + i * width }),
      ...(i < colors.length - 1 && { lt: min + (i + 1) * width }),
      color: pieceColor,
    }));
    const horizontal = placement === 'bottom';
    const itemLength = VISUALMAP_ITEM_LENGTH / colors.length;
    return {
      type: 'piecewise',
      ...shared,
      ...orientation,
      pieces: horizontal ? pieces : pieces.reverse(),
      // ECharts puts the first text after the last item of a horizontal bar, and before the first item of a
      // vertical bar. https://echarts.apache.org/en/option.html#visualMap-piecewise.text
      text: [format(top), format(min)],
      itemSymbol: 'rect',
      itemGap: 0,
      // A click on an item must not hide its cells: the color scale of core has no click.
      // https://echarts.apache.org/en/option.html#visualMap-piecewise.selectedMode
      selectedMode: false,
      itemWidth: horizontal ? itemLength : VISUALMAP_ITEM_THICKNESS,
      itemHeight: horizontal ? VISUALMAP_ITEM_THICKNESS : itemLength,
    };
  }

  const gradient = color?.mode === 'opacity' ? getOpacityColorStops(color, theme) : getHeatmapColors(scheme);
  return {
    type: 'continuous',
    ...shared,
    min,
    max: top,
    calculable: true,
    ...orientation,
    formatter: (value) => format(Number(value)),
    inRange: { color: color?.mode !== 'opacity' && color?.reverse ? [...gradient].reverse() : gradient },
  };
}
