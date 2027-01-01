import { type VizLegendItem } from '@grafana/ui';

import {
  type ChartModule,
  type ChartNotice,
  type ChartZoomAction,
  type EChartChordSeriesOption,
  type EChartGraphSeriesOption,
  type EChartSankeySeriesOption,
  type LegendHighlightTarget,
  type RelationsChartContext,
} from 'lib/echarts/charts/types';
import { DEFAULT_CHART_LEGEND } from 'lib/echarts/options/legend';
import { type RelationsSeriesContext } from 'lib/echarts/relations/context';
import { toSankeyLinks } from 'lib/echarts/relations/converters/dag';

import { frameToRelationsGraph } from 'lib/echarts/relations/converters/nodeGraph';

import { graphWideTimeline } from 'lib/echarts/relations/converters/timeStops';
import { getChordSeries } from 'lib/echarts/relations/options/chord';
import { getGraphSeries, relationsDefaultOptions } from 'lib/echarts/relations/options/graph';
import { getGraphForce, getGraphLayout } from 'lib/echarts/relations/options/layout';
import { getSankeyDroppedNoticeText, getSankeySeries } from 'lib/echarts/relations/options/sankey';
import { resolveRelationsTimeSlider } from 'lib/echarts/relations/options/timeSlider';
import { resolveRelationsZoom } from 'lib/echarts/relations/options/view';
import { getRelationsTooltipMarks } from 'lib/echarts/relations/tooltip/marks';
import { getHiddenNodeIds, getVisibleRelationsGraph } from 'lib/echarts/relations/visibleGraph';
import { getLegendHiddenFields } from 'lib/grafana/fields/seriesConfig';

const ISSUE_MESSAGES = {
  'unsupported-frame-shape': 'Graph data is missing edges. Add source and target labels to each numeric edge field.',
  'nodes-without-edges': 'Graph data contains nodes but no edges. Add an edges frame.',
  'edges-without-endpoints':
    'Graph edge fields are missing endpoints. Add source and target labels to each numeric edge field.',
  'legacy-row-data':
    'Row-based Node Graph data was not converted. Add a Rows to fields transformation, or enable panel system transformations in Grafana.',
  'hidden-marks': 'All graph marks are hidden. Show at least one node or edge in the field configuration.',
};

/** Format a Relations limit problem for the panel data-error view. */
function getMarkLimitMessage(result: Extract<ReturnType<typeof getVisibleRelationsGraph>, { reason: 'mark-limit' }>) {
  const { variant, nodeCount, linkCount, maxNodes, maxMarks } = result.details;
  const name = variant === 'sankey' || variant === 'chord' ? variant : `${variant} graph`;
  const linkLabel = linkCount === 1 ? 'edge' : 'edges';
  return `This ${name} has ${nodeCount} nodes and ${linkCount} ${linkLabel}. The active max is ${maxNodes} nodes and ${maxMarks - maxNodes} edges. Reduce the query size.`;
}

/** Build a relations chart from Grafana's field-based graph contract. */
export const relationsChartModule: ChartModule = {
  legend: DEFAULT_CHART_LEGEND,

  buildOption(
    ctx: RelationsChartContext,
    { plotWidth, plotHeight }
  ): EChartGraphSeriesOption | EChartSankeySeriesOption | EChartChordSeriesOption | null {
    const result = getVisibleRelationsGraph(ctx);
    if (result.kind === 'issue') {
      return null;
    }
    const { data } = result;

    // Build tooltip metadata only for visible marks.
    const seriesCtx: RelationsSeriesContext = {
      ...ctx,
      marks: getRelationsTooltipMarks(data, ctx.theme, ctx.timeZone, ctx.fieldConfig),
    };

    if (ctx.seriesType === 'sankey') {
      // ECharts sankey layouts reject cycles. Report any removed links as notices.
      const { series } = getSankeySeries(data, seriesCtx);
      return { ...relationsDefaultOptions, series: [series] };
    }

    // Chord accepts cyclic data.
    if (ctx.seriesType === 'chord') {
      return { ...relationsDefaultOptions, series: [getChordSeries(data, seriesCtx)] };
    }

    return { ...relationsDefaultOptions, series: [getGraphSeries(data, seriesCtx, plotWidth, plotHeight)] };
  },

  /** Explain why the selected variant cannot draw the response. */
  getDataIssue(ctx: RelationsChartContext) {
    const result = getVisibleRelationsGraph(ctx);
    if (result.kind !== 'issue') {
      return undefined;
    }

    const message = result.reason === 'mark-limit' ? getMarkLimitMessage(result) : ISSUE_MESSAGES[result.reason];

    return {
      reason: result.reason,
      message,
    };
  },

  /** Animate raw resizes only while ECharts owns a force layout. */
  getResizeStrategy(ctx: RelationsChartContext) {
    const result = getVisibleRelationsGraph(ctx);
    if (result.kind === 'issue' || ctx.seriesType !== 'graph') {
      return 'immediate';
    }
    if (getGraphLayout(result.data, ctx.options) !== 'force') {
      return 'immediate';
    }
    // Keep the preset card's first force layout. Grafana can resize the card
    // while it arranges the picker, but the preview must stay still.
    return ctx.options.isPreview === true ? 'fixed' : 'animated-force';
  },

  /** Apply final size-aware force values without replacing the complete chart option. */
  getSettledResizeOption(ctx: RelationsChartContext, { plotWidth, plotHeight }) {
    const result = getVisibleRelationsGraph(ctx);
    if (
      result.kind === 'issue' ||
      ctx.seriesType !== 'graph' ||
      ctx.options.isPreview === true ||
      getGraphLayout(result.data, ctx.options) !== 'force'
    ) {
      return undefined;
    }

    return {
      series: [
        {
          type: 'graph',
          force: {
            ...getGraphForce(result.data, ctx.options, plotWidth, plotHeight),
            initLayout: 'none',
            layoutAnimation: true,
          },
        },
      ],
    };
  },

  /** Report data that the panel cannot draw as requested. */
  getNotices(ctx: RelationsChartContext): ChartNotice[] {
    if (getVisibleRelationsGraph(ctx).kind === 'issue') {
      return [];
    }
    const notices: ChartNotice[] = [];

    if (resolveRelationsTimeSlider(ctx.options) && this.getTimeline?.(ctx) == null) {
      notices.push({
        severity: 'info',
        text: 'This query returns one value per mark, so there is no timeline to step through. Marks are read as they are; switch the time slider off to choose a calculation.',
      });
    }

    if (ctx.seriesType === 'sankey') {
      // Count removed links after hidden marks are filtered.
      const result = getVisibleRelationsGraph(ctx);
      const text =
        result.kind === 'data' ? getSankeyDroppedNoticeText(toSankeyLinks(result.data.links).droppedCount) : null;
      if (text != null) {
        notices.push({ severity: 'warning', text });
      }
    }

    return notices;
  },

  /** The timestamps the panel's slider can step through, or `null` for no slider. */
  getTimeline(ctx: RelationsChartContext): number[] | null {
    if (!resolveRelationsTimeSlider(ctx.options)) {
      return null;
    }
    const timeline = graphWideTimeline(ctx.frames);
    return timeline.length > 1 ? timeline : null;
  },

  /** The roam action the panel's zoom buttons dispatch, when zoom is switched on. */
  getZoomAction(ctx: RelationsChartContext): ChartZoomAction | undefined {
    if (
      !resolveRelationsZoom(ctx.options) ||
      ctx.seriesType === 'chord' ||
      getVisibleRelationsGraph(ctx).kind === 'issue'
    ) {
      return undefined;
    }
    // The family emits exactly one series per render, whichever variant is selected.
    return { type: ctx.seriesType === 'sankey' ? 'sankeyRoam' : 'graphRoam', seriesIndex: 0 };
  },

  /**
   * Emphasize only the legend node, as a hover on the node does. The node's adjacency focus keeps its links and
   * neighbors out of the blur. A second `highlight` for the links blurs again from the first link's focus, and the
   * node and its other neighbors lose their emphasis (https://github.com/grafana/dataViz/issues/58).
   */
  getLegendHighlightTargets(ctx: RelationsChartContext, label: string): LegendHighlightTarget[] {
    const result = getVisibleRelationsGraph(ctx);
    if (result.kind === 'issue') {
      return [];
    }
    const nodeIndex = result.data.nodes.findIndex((node) => node.name === label);
    return nodeIndex < 0 ? [] : [{ dataType: 'node', dataIndex: [nodeIndex] }];
  },

  /** Nodes and edges, because both are fields and the legend lists only nodes. */
  getOverrideTargetNames(ctx: RelationsChartContext): string[] {
    const result = frameToRelationsGraph(ctx.frames, ctx.theme, ctx.options.reduceOptions, ctx.selectedTime);
    if (result.kind === 'issue') {
      return [];
    }
    const { data } = result;
    const hiddenByLegend = getLegendHiddenFields(ctx.frames, ctx.fieldConfig, ctx.options.legendListsHiddenFields);
    const links = data.links.filter((link) => !hiddenByLegend.has(link.field));
    // Overrides match node display names and edge field names.
    return [...data.nodes.map((node) => node.name), ...links.map((link) => link.field?.name ?? link.id)];
  },

  buildLegendItems(ctx): VizLegendItem[] {
    // Keep hidden nodes in the legend so users can show them again.
    const result = frameToRelationsGraph(ctx.frames, ctx.theme, ctx.options.reduceOptions, ctx.selectedTime);
    if (result.kind === 'issue') {
      return [];
    }
    const { data } = result;

    const hidden = getHiddenNodeIds(data, ctx.fieldConfig);
    return data.nodes.map((node) => ({
      label: node.name,
      fieldName: node.name,
      color: node.color,
      yAxis: 1,
      disabled: hidden.has(node.id),
      getItemKey: () => `relations-${node.id}`,
      getDisplayValues: () => [],
    }));
  },

  // A relations hover is always a single node or link, so an "All" tooltip has
  // nothing to list. Set here as well as via the editor's `singleOnly`, so a
  // dashboard saved with `tooltip.mode: multi` is clamped back rather than
  // building an axis trigger (the gap hierarchy deliberately left open).
  singleTooltipOnly: true,
};
