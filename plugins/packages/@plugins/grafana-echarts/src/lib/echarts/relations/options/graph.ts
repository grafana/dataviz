import { type GraphSeriesOption } from 'echarts';
import { type ECBasicOption } from 'echarts/types/dist/shared';
import { RELATIONS_LINK_COLOR_DEFAULT } from 'editor/relations/constants';
import { createBaseOptions } from 'lib/echarts/options/base';
import { type RelationsSeriesContext } from 'lib/echarts/relations/context';
import { type NodeGraphData } from 'lib/echarts/relations/converters/model';
import {
  getGraphEdgeSymbol,
  getGraphEmphasis,
  getRelationsHoverAnimation,
} from 'lib/echarts/relations/options/emphasis';
import { toLinkItems, toNodeItems } from 'lib/echarts/relations/options/items';
import { getGraphLabel, getRelationsEdgeLabel, getRelationsLabelLayout } from 'lib/echarts/relations/options/labels';
import {
  getGraphForce,
  getGraphLayout,
  resolveFixedPositions,
  resolveGraphDraggable,
} from 'lib/echarts/relations/options/layout';
import { getGraphLinkStyle, makeEdgeGradientResolver, nodeColorsById } from 'lib/echarts/relations/options/linkColor';
import { separateParallelEdges } from 'lib/echarts/relations/options/parallelEdges';
import {
  getAutomaticGraphCenter,
  getRelationsViewState,
  resolveRelationsRoam,
} from 'lib/echarts/relations/options/view';

import { seriesTooltip } from 'lib/echarts/tooltip/option';

import { buildRelationsTooltipModel } from 'lib/echarts/relations/tooltip/model';

/** Base option shared by every relations render variant (graph, sankey, chord). */
export const relationsDefaultOptions: ECBasicOption = {
  ...createBaseOptions(),
};

/**
 * Graph series: nodes plus the links between them.
 * https://echarts.apache.org/en/option.html#series-graph
 */
export function getGraphSeries(
  data: NodeGraphData,
  ctx: RelationsSeriesContext,
  plotWidth?: number,
  plotHeight?: number
): GraphSeriesOption {
  const layout = getGraphLayout(data, ctx.options);
  const edgeSymbol = getGraphEdgeSymbol(ctx.options);
  const emphasis = getGraphEmphasis(ctx);
  const edgeLabel = getRelationsEdgeLabel(ctx);
  const labelLayout = getRelationsLabelLayout(ctx.options);
  // Resolve edge colors from the final node colors.
  const nodeColors = nodeColorsById(data);
  const mode = ctx.options.relationsLinkColor ?? RELATIONS_LINK_COLOR_DEFAULT;
  // Only fixed layout uses explicit positions.
  const positions = layout === 'none' ? resolveFixedPositions(data.nodes) : undefined;
  const resolveGradient = makeEdgeGradientResolver(positions, nodeColors, ctx.options);
  const automaticCenter = getAutomaticGraphCenter(data, ctx.options, layout, plotHeight);

  return {
    type: 'graph',
    layout,
    // The panel buttons control zoom separately.
    roam: resolveRelationsRoam(ctx.options),
    ...(automaticCenter ? { center: automaticCenter } : {}),
    // A remembered pan position overrides the automatic circular-layout center.
    ...getRelationsViewState(ctx.options),
    draggable: resolveGraphDraggable(ctx.options, layout),
    // Plugin defaults differ from ECharts defaults.
    force: getGraphForce(data, ctx.options, plotWidth, plotHeight),
    ...(edgeSymbol ? { edgeSymbol } : {}),
    ...(emphasis ? { emphasis } : {}),
    ...getRelationsHoverAnimation(ctx.options),
    ...(edgeLabel ? { edgeLabel } : {}),
    ...(labelLayout ? { labelLayout } : {}),
    label: getGraphLabel(ctx),
    lineStyle: getGraphLinkStyle(ctx.options),
    zlevel: ctx.options.zLevel?.series,
    data: toNodeItems(data, ctx, positions),
    links: separateParallelEdges(
      toLinkItems(data.links, nodeColors, mode, resolveGradient),
      layout,
      ctx.options.relationsCurveness
    ),
    tooltip: seriesTooltip(buildRelationsTooltipModel(ctx.marks, ctx.options), ctx.tooltipSink),
  };
}
