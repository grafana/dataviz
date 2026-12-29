import { type DataFrame } from '@grafana/data';
import { toSymlog } from 'lib/echarts/axes/symlog';
import { getSymlogThresholds } from 'lib/echarts/axes/yAxes';
import { collectTimeSeriesFields } from 'lib/echarts/converters/frames';
import { nearestCategoryIndex } from 'lib/echarts/options/annotations';
import { resolvePanelStacking } from 'lib/echarts/options/bars';
import { buildExemplarDiamondSeries } from 'lib/echarts/options/exemplarMarkers';
import { getCartesianSeriesColor } from 'lib/echarts/style';
import { buildExemplarTooltipModel } from 'lib/echarts/tooltip/exemplar';
import { type TooltipModel } from 'lib/echarts/tooltip/types';
import { readExemplarFrames } from 'lib/grafana/exemplars';
import { isNumberField } from 'lib/grafana/narrowing';
import { type CartesianContext } from './types';

// The exemplar markers of the cartesian panel, as core Time series and core Candlestick: a diamond at the time and
// the value of each exemplar of each query, on the first Y axis.
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/ExemplarsPlugin.tsx

interface Marker {
  x: number;
  y: number;
  color: string;
}

/** The value of the exemplar in the field `name`, or `undefined` when its frame has no such field. */
type ReadLabel = (name: string) => unknown;

/**
 * The markers of a time axis. The color is the color of the first series that has the labels of the exemplar, else of
 * the first series. When the legend hides a series, only the exemplars with all the labels of a drawn series show.
 */
export function buildTimeExemplarSeries(ctx: CartesianContext) {
  // Not the joined frames of stacked series: the join adds a `name` label to each field.
  const fields = collectTimeSeriesFields(ctx.frames);
  const exemplars = readExemplarFrames(ctx.annotations, ctx.replaceVariables);
  if (fields.length === 0 || exemplars.length === 0) {
    return [];
  }
  const series = fields.map((field) => ({
    labels: Object.entries(field.labels ?? {}),
    color: getCartesianSeriesColor(field, ctx.frames, ctx.theme),
  }));
  const allDrawn = collectTimeSeriesFields(ctx.sourceFrames ?? ctx.frames).length === fields.length;
  const symlog = getSymlogThresholds(fields, resolvePanelStacking(ctx.options))[0];

  return buildExemplarSeries(ctx, exemplars, (x, y, label) => {
    if (!allDrawn && !series.some(({ labels }) => labels.every(([name, value]) => label(name) === value))) {
      return undefined;
    }
    // An exemplar does not always have each label of its series, so the color compares the labels that it has.
    const match = series.find(({ labels }) => {
      const shared = labels.filter(([name]) => label(name) !== undefined);
      return shared.length > 0 && shared.every(([name, value]) => label(name) === value);
    });
    return { x, y: symlog == null ? y : toSymlog(y, symlog), color: (match ?? series[0]).color };
  });
}

/**
 * The markers of a candlestick, in the color of the first number field, as core. A marker is at the candle nearest to
 * its time, as an annotation (see `toCategoryAnnotationMarks`). `categoryTimes` are the times of the candles.
 */
export function buildCandlestickExemplarSeries(ctx: CartesianContext, categoryTimes: number[]) {
  const field = ctx.frames.flatMap((frame) => frame.fields).find(isNumberField);
  const exemplars = readExemplarFrames(ctx.annotations, ctx.replaceVariables);
  if (!field || categoryTimes.length === 0 || exemplars.length === 0) {
    return [];
  }
  const color = getCartesianSeriesColor(field, ctx.frames, ctx.theme);
  return buildExemplarSeries(ctx, exemplars, (time, y) => {
    const x = nearestCategoryIndex(time, categoryTimes);
    return x >= 0 && x < categoryTimes.length ? { x, y, color } : undefined;
  });
}

/** The series with the marker that `place` gives for each exemplar. No series when there is no marker. */
function buildExemplarSeries(
  ctx: CartesianContext,
  exemplars: DataFrame[],
  place: (time: number, value: number, label: ReadLabel) => Marker | undefined
) {
  const markers: Array<Marker & { tooltip: () => TooltipModel }> = [];
  for (const frame of exemplars) {
    const columns = new Map(frame.fields.map((field): [string, unknown[]] => [field.name, field.values]));
    const times: unknown[] = frame.fields[0].values;
    for (let rowIndex = 0; rowIndex < frame.length; rowIndex++) {
      const label: ReadLabel = (name) => columns.get(name)?.[rowIndex];
      const time = times[rowIndex];
      const value = label('Value');
      if (typeof time !== 'number' || typeof value !== 'number' || !Number.isFinite(time) || !Number.isFinite(value)) {
        continue;
      }
      const marker = place(time, value, label);
      if (marker) {
        // With no frame name, the value field has the label `Value`, as core Time series. Core Heatmap shows the frame name.
        const tooltip = () =>
          buildExemplarTooltipModel({ ...frame, name: undefined }, rowIndex, ctx.theme, ctx.timeZone);
        markers.push({ ...marker, tooltip });
      }
    }
  }
  const series = buildExemplarDiamondSeries(markers, {
    tooltip: (index) => markers[index].tooltip(),
    sink: ctx.tooltipSink,
    zlevel: ctx.options.zLevel?.series,
  });
  return series ? [series] : [];
}
