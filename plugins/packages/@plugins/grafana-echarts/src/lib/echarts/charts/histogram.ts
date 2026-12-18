import { type DataFrame } from '@grafana/data';
import { type VizLegendItem } from '@grafana/ui';
import {
  buildHistogramModel,
  getHistogramOptions,
  type HistogramModel,
  MAX_HISTOGRAM_BUCKETS,
} from 'lib/echarts/converters/histogram';
import { buildHistogramOption, getHistogramColors } from 'lib/echarts/options/histogram';
import { getCalcDisplayValues } from 'lib/echarts/options/legendItems';
import { getHiddenSeriesNames } from 'lib/grafana/fields/seriesConfig';
import {
  type BaseOptionParts,
  type ChartContext,
  type ChartDataIssue,
  type EChartCartesianSeriesOption,
} from './types';

// The `histogram` series type of the cartesian panel. The cartesian chart module calls these functions
// for that type (`isHistogramPanel`).

// `getDataIssue`, `buildOption` and `buildLegendItems` run on the same render. The last model of each
// frames array is kept, so the frames are bucketed once. The theme is part of the key, because the field
// `display` of the model uses it. https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/WeakMap
const modelCache = new WeakMap<
  DataFrame[],
  { key: string; theme: ChartContext['theme']; model: HistogramModel | undefined }
>();

/** The histogram model of the context. The same frames, bucket options and theme give the same model. */
export function getHistogramModel(ctx: ChartContext): HistogramModel | undefined {
  const key = JSON.stringify(getHistogramOptions(ctx.options));
  const cached = modelCache.get(ctx.frames);
  if (cached?.key === key && cached.theme === ctx.theme) {
    return cached.model;
  }
  const model = buildHistogramModel(ctx.frames, getHistogramOptions(ctx.options), ctx.theme);
  modelCache.set(ctx.frames, { key, theme: ctx.theme, model });
  return model;
}

/** The data issue of the histogram: more buckets than `MAX_HISTOGRAM_BUCKETS`. */
export function getHistogramDataIssue(ctx: ChartContext): ChartDataIssue | undefined {
  const model = getHistogramModel(ctx);
  if (model && model.xMin.values.length > MAX_HISTOGRAM_BUCKETS) {
    return {
      reason: 'histogram-too-many-buckets',
      message:
        `The histogram has ${model.xMin.values.length} buckets. The limit is ${MAX_HISTOGRAM_BUCKETS}. ` +
        'Use a larger bucket size or a smaller bucket count.',
    };
  }
  return undefined;
}

/** The histogram option, or `null` when the frames have no histogram ("No histogram found in response"). */
export function buildHistogramChartOption(
  ctx: ChartContext,
  { isGrafanaLegend, plotWidth, plotHeight }: BaseOptionParts
): EChartCartesianSeriesOption | null {
  if (getHistogramDataIssue(ctx)) {
    return null;
  }
  const model = getHistogramModel(ctx);
  if (!model) {
    return null;
  }
  return buildHistogramOption({
    model,
    theme: ctx.theme,
    options: ctx.options,
    fieldConfig: ctx.fieldConfig,
    isGrafanaLegend,
    plotWidth,
    plotHeight,
    tooltipSink: ctx.tooltipSink,
  });
}

/**
 * One legend item for each count field. A field hidden from the chart stays in the legend, so it can be
 * shown again. The legend calcs reduce the raw values of the field, as core `PlotLegend` (`HistogramModel.legendFields`).
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/PlotLegend.tsx
 */
export function buildHistogramLegendItems(ctx: ChartContext, calcs: string[]): VizLegendItem[] {
  const model = getHistogramModel(ctx);
  if (!model) {
    return [];
  }
  const colors = getHistogramColors(model, ctx.theme);
  const hidden = getHiddenSeriesNames(ctx.fieldConfig, model.names);
  return model.names.map((name, index) => ({
    label: name,
    fieldName: name,
    color: colors[index],
    yAxis: 1,
    disabled: hidden.has(name),
    getItemKey: () => `histogram-${index}`,
    getDisplayValues: () => getCalcDisplayValues(calcs, model.legendFields[index], ctx.theme, ctx.timeZone),
  }));
}
