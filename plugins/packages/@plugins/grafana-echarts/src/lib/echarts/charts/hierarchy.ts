import { getHierarchyIssue } from './hierarchyIssue';
import { type VizLegendItem } from '@grafana/ui';
import { type FieldConfigSource } from '@grafana/data';
import { frameToHierarchy, getHierarchyValueFields, type HierarchyData } from 'lib/echarts/converters/hierarchy';
import { getFlameGraphSeries, getFlameGraphViewport } from 'lib/echarts/options/flameGraph';
import {
  getSunburstSeries,
  getTreemapSeries,
  hierarchyDefaultOptions,
  type HierarchySeriesContext,
  makeHierarchyColorResolver,
} from 'lib/echarts/options/hierarchy';
import { DEFAULT_CHART_LEGEND } from 'lib/echarts/options/legend';
import { getValueFormatter } from 'lib/echarts/style';
import { getHiddenSeriesNames } from 'lib/grafana/fields/seriesConfig';
import {
  type ChartModule,
  type EChartFlameGraphOption,
  type EChartSunburstSeriesOption,
  type EChartTreemapSeriesOption,
  type HierarchyChartContext,
} from './types';

/**
 * Top-level node names that the legend visibility toggle hides. The legend lists
 * the roots, so the toggle writes root names into the `hideSeriesFrom` override.
 * https://grafana.com/docs/grafana/latest/panels-visualizations/configure-legend/#isolate-series-data-in-a-visualization
 */
function getHiddenRootNames(data: HierarchyData, fieldConfig: FieldConfigSource): Set<string> {
  return getHiddenSeriesNames(
    fieldConfig,
    data.roots.map((root) => root.name)
  );
}

/**
 * Hierarchy chart family: treemap, sunburst and flame graph built from a value-weighted tree.
 *
 * The tree is reconstructed from either a flame-graph nested-set frame or a flat
 * categorical frame (see echarts/converters/hierarchy.ts). The render variants
 * share the same model; `ctx.seriesType` selects one.
 */
export const hierarchyChartModule: ChartModule = {
  legend: DEFAULT_CHART_LEGEND,

  getDataIssue(ctx) {
    return getHierarchyIssue(ctx.frames, ctx.options.reduceOptions);
  },

  getViewport(ctx, viewRoot) {
    const data =
      ctx.seriesType === 'flamegraph'
        ? frameToHierarchy(ctx.frames, ctx.theme, ctx.options.hierarchyLevels, ctx.options.reduceOptions)
        : null;
    return data ? getFlameGraphViewport(data, getHiddenRootNames(data, ctx.fieldConfig), viewRoot) : undefined;
  },

  buildOption(
    ctx: HierarchyChartContext,
    { plotWidth = 0, viewRoot }
  ): EChartTreemapSeriesOption | EChartSunburstSeriesOption | EChartFlameGraphOption | null {
    const data = frameToHierarchy(ctx.frames, ctx.theme, ctx.options.hierarchyLevels, ctx.options.reduceOptions);
    if (!data) {
      return null;
    }

    const valueFields = getHierarchyValueFields(ctx.frames, ctx.options.reduceOptions);
    const seriesCtx: HierarchySeriesContext = {
      ...ctx,
      valueFields,
      formatValue: valueFields[0] ? getValueFormatter(valueFields[0], ctx.theme, ctx.timeZone) : ctx.formatValue,
      // A legend click hides a top-level node, as a core pie hides a slice.
      hiddenRoots: getHiddenRootNames(data, ctx.fieldConfig),
    };

    if (ctx.seriesType === 'flamegraph') {
      return { ...hierarchyDefaultOptions, series: [getFlameGraphSeries(data, seriesCtx, plotWidth, viewRoot)] };
    }
    if (ctx.seriesType === 'sunburst') {
      return { ...hierarchyDefaultOptions, series: [getSunburstSeries(data, seriesCtx)] };
    }
    return { ...hierarchyDefaultOptions, series: [getTreemapSeries(data, seriesCtx)] };
  },

  buildLegendItems(ctx): VizLegendItem[] {
    const data = frameToHierarchy(ctx.frames, ctx.theme, ctx.options.hierarchyLevels, ctx.options.reduceOptions);
    if (!data) {
      return [];
    }

    // Only top-level nodes are listed; deeper nodes inherit derived shades and
    // would overwhelm a flat legend. Swatch color mirrors the chart via the shared
    // resolver: a fixed-color override wins, then the field's by-value color
    // scheme, then the classic palette by position.
    const hidden = getHiddenRootNames(data, ctx.fieldConfig);
    const resolveColor = makeHierarchyColorResolver(
      ctx.theme,
      ctx.fieldConfig,
      getHierarchyValueFields(ctx.frames, ctx.options.reduceOptions)[0]
    );
    return data.roots.map((root, index) => ({
      label: root.name,
      fieldName: root.name,
      color: resolveColor(root.name, root.value, index, 0),
      yAxis: 1,
      disabled: hidden.has(root.name),
      getItemKey: () => `hierarchy-${index}`,
      getDisplayValues: () => [],
    }));
  },
};
