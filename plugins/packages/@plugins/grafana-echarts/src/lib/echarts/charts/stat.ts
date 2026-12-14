import { type FieldDisplay, ReducerID } from '@grafana/data';
import { BigValueGraphMode } from '@grafana/schema';
import { resolveStatOptions } from 'editor/stat';
import { DEFAULT_CHART_LEGEND } from 'lib/echarts/options/legend';
import { getStatSeries } from 'lib/echarts/options/stat';
import { getNoTooltipOption } from 'lib/echarts/tooltip/option';
import { getDisplayLinks } from 'lib/grafana/dataLinks';
import { resolveFieldDisplays } from 'lib/grafana/fieldDisplays';
import { layoutRepeaterCells } from 'lib/grafana/repeater/layout';
import { describeValue } from 'lib/grafana/stat/accessibleText';
import { getStatTooltip, layoutStatCells, resolveStatTextMode, STAT_CELL_SPACING } from 'lib/grafana/stat/layout';
import { applyGlobalFieldRange } from 'lib/grafana/stat/range';
import { getStatIssue } from './statIssue';
import { type ChartContext, type ChartModule, type EChartStatOption } from './types';

/**
 * Stat chart family: one cell for each value, with the value as large text, its name, and a sparkline.
 * It is the core Stat panel on the ECharts canvas.
 * https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/stat/
 *
 * The data flow has three steps, and this file only composes them:
 * 1. `resolveStatDisplays`: Grafana reduces the frames to one `FieldDisplay` for each value.
 * 2. `layoutStatCells` (`lib/grafana/stat/layout.ts`): the position, size and color of each part, in pixels.
 * 3. `getStatSeries` (`lib/echarts/options/stat.ts`): one `custom` series that draws the cells.
 */
function resolveStatDisplays(ctx: ChartContext): FieldDisplay[] {
  return resolveFieldDisplays({
    frames: applyGlobalFieldRange(ctx.frames, ctx.theme, ctx.timeZone),
    fieldConfig: ctx.fieldConfig,
    reduceOptions: ctx.options.reduceOptions,
    defaultCalc: ReducerID.lastNotNull,
    replaceVariables: ctx.replaceVariables,
    theme: ctx.theme,
    timeZone: ctx.timeZone,
    sparkline: resolveStatOptions(ctx.options).graphMode !== BigValueGraphMode.None,
    percentChange: resolveStatOptions(ctx.options).showPercentChange,
  });
}

/** The options of the panel, with the text mode that the automatic mode gives. */
function resolveRenderOptions(ctx: ChartContext) {
  const options = resolveStatOptions(ctx.options);
  return {
    ...options,
    textMode: resolveStatTextMode(options.textMode, Boolean(ctx.fieldConfig.defaults.displayName), ctx.panelTitle),
  };
}

export const statChartModule: ChartModule = {
  // The panel has no legend: each cell shows the name of its value.
  legend: { ...DEFAULT_CHART_LEGEND, showLegend: false },

  getDataIssue(ctx) {
    return getStatIssue(resolveStatDisplays(ctx).length, ctx.fieldConfig.defaults.noValue);
  },

  // Core Stat has no tooltip.
  getTooltipOption: getNoTooltipOption,

  // One DOM element for each cell, with the box that `layoutStatCells` gives the cell on the canvas.
  getCells(ctx, { plotWidth, plotHeight }) {
    const values = resolveStatDisplays(ctx);
    const { orientation, textMode } = resolveRenderOptions(ctx);
    return layoutRepeaterCells({
      width: plotWidth,
      height: plotHeight,
      count: values.length,
      spacing: STAT_CELL_SPACING,
      orientation,
    }).map((cell, index) => ({
      ...cell,
      text: describeValue(values[index]),
      tooltip: getStatTooltip(values[index].display, textMode, values.length),
      getLinks: () => getDisplayLinks(values[index]),
    }));
  },

  buildOption(ctx): EChartStatOption | null {
    const values = resolveStatDisplays(ctx);
    if (values.length === 0) {
      return null;
    }
    const { theme, timeRange } = ctx;
    const options = resolveRenderOptions(ctx);

    return {
      series: [
        getStatSeries({
          count: values.length,
          layout: (width, height) => layoutStatCells({ width, height, values, options, theme, timeRange }),
          fontFamily: theme.typography.fontFamily,
          zlevel: ctx.options.zLevel?.series,
        }),
      ],
    };
  },

  buildLegendItems() {
    return [];
  },
};
