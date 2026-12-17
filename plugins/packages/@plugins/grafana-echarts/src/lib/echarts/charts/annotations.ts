import { ANNOTATION_LANE_SIZE, buildAnnotationMarkerSeries } from 'lib/echarts/options/annotationMarkers';
import { type AnnotationStyle, buildAnnotationSeries, clusterAnnotationMarks } from 'lib/echarts/options/annotations';
import { getTimeAxisBounds } from 'lib/echarts/options/cartesian';
import { buildAnnotationTooltipModel } from 'lib/echarts/tooltip/annotation';
import {
  countAnnotationLanes,
  readAnnotationDisplay,
  readAnnotations,
  type ResolvedAnnotation,
} from 'lib/grafana/annotations';
import { type ChartContext } from './types';

// The dashboard annotations of a chart with a time x axis (cartesian and binned heatmap).
// https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/annotate-visualizations/

type AnnotationContext = Pick<
  ChartContext,
  'annotations' | 'options' | 'theme' | 'timeRange' | 'timeZone' | 'tooltipSink'
>;

/**
 * The annotation series of a time x axis: the lines and bands, then the markers under the plot.
 * `style` replaces a part of the panel options, for a chart that does not draw that part.
 * With `plotWidth`, "Enable annotation clustering" joins the markers that are near each other.
 */
export function buildTimeAnnotationSeries(ctx: AnnotationContext, style?: AnnotationStyle, plotWidth?: number) {
  const events = readAnnotations(ctx.annotations, ctx.theme);
  const display = { ...readAnnotationDisplay(ctx.options.annotations), ...style };
  const range = getTimeAxisBounds(ctx.timeRange);
  // shortcut: the width is the chart with its value axes, not the grid, so marks join a little under 24 px;
  // read the grid rect after the layout if a user sees a difference from core.
  const annotations: ResolvedAnnotation[] = display.clustering
    ? clusterAnnotationMarks(events, range, plotWidth)
    : events;
  const zlevel = ctx.options.zLevel?.series;
  return [
    buildAnnotationSeries(annotations, range, zlevel, display),
    buildAnnotationMarkerSeries(annotations, range, {
      tooltip: (index) => buildAnnotationTooltipModel(annotations[index], ctx.timeZone),
      sink: ctx.tooltipSink,
      zlevel,
      multiLane: display.multiLane,
    }),
  ].filter((entry) => entry != null);
}

/**
 * Multi-lane markers move the time labels down by one lane for each annotation frame. As core
 * `getXAxisConfig`, only 2 or more lanes move them. 8 is the ECharts default margin.
 * https://echarts.apache.org/en/option.html#xAxis.axisLabel.margin
 */
export function getAnnotationLaneMargin(ctx: Pick<ChartContext, 'annotations' | 'options'>): { margin?: number } {
  const lanes = countAnnotationLanes(ctx.annotations);
  return readAnnotationDisplay(ctx.options.annotations).multiLane && lanes > 1
    ? { margin: 8 + lanes * ANNOTATION_LANE_SIZE }
    : {};
}
