import { type CallbackDataParams } from 'echarts/types/dist/shared';
import { buildTooltipModel } from './model';
import { nearestIndex } from './proximity';
import { timeHeader } from './timeHeader';
import {
  type SyncedTooltip,
  type TooltipFieldResolver,
  type TooltipModel,
  type TooltipRowOptions,
  type TooltipValueFormatterResolver,
} from './types';

/** The drawn points of a series: the times and the field values. */
export interface SyncedSeries {
  name: string;
  color: string;
  x: ArrayLike<number>;
  values: ArrayLike<number | null | undefined>;
}

/** The parts of the synced tooltip of a chart with series on a time axis. */
export interface SyncedSeriesTooltip {
  series: SyncedSeries[];
  resolveValueFormatter: TooltipValueFormatterResolver;
  resolveField?: TooltipFieldResolver;
  rowOptions: TooltipRowOptions;
  timeZone: string;
}

export interface SeriesAtTime {
  time: number;
  items: Array<{ seriesIndex: number; dataIndex: number }>;
}

/**
 * The time of the synced tooltip is the nearest drawn time of all series, and its rows are the series with a value at
 * that time, as the All tooltip of the panel. At an equal distance, the earlier time wins, as `closestIdx` of uPlot.
 * Core shows each series at its own nearest point. See "Notes / gaps" in the parity document of Time series.
 */
export function seriesAtTime(series: readonly SyncedSeries[], time: number): SeriesAtTime | null {
  let nearest: number | null = null;
  let items: SeriesAtTime['items'] = [];
  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex++) {
    const { x, values } = series[seriesIndex];
    const dataIndex = nearestIndex(x, time);
    if (dataIndex < 0 || values[dataIndex] == null) {
      continue;
    }
    const at = x[dataIndex];
    const distance = Math.abs(at - time);
    if (
      nearest == null ||
      distance < Math.abs(nearest - time) ||
      (distance === Math.abs(nearest - time) && at < nearest)
    ) {
      nearest = at;
      items = [];
    }
    if (at === nearest) {
      items.push({ seriesIndex, dataIndex });
    }
  }
  return nearest == null ? null : { time: nearest, items };
}

/**
 * `prepare` runs at the first synced hover, not at each render. Many times have the same nearest drawn time, so the
 * model of the last nearest time is kept.
 */
export function buildSyncedSeriesTooltip(prepare: () => SyncedSeriesTooltip): SyncedTooltip {
  let parts: SyncedSeriesTooltip | undefined;
  let last: { time: number; model: TooltipModel | null } | undefined;
  return (time) => {
    const { series, resolveValueFormatter, resolveField, rowOptions, timeZone } = (parts ??= prepare());
    const at = seriesAtTime(series, time);
    if (at == null) {
      return null;
    }
    if (last?.time === at.time) {
      return last.model;
    }
    // The params that the tooltip formatter of ECharts gives, so the rows are the rows of the tooltip of the panel.
    // https://echarts.apache.org/en/option.html#tooltip.formatter
    const params = at.items.map(({ seriesIndex, dataIndex }): CallbackDataParams => {
      const { name, color, values } = series[seriesIndex];
      const value = [at.time, values[dataIndex]];
      return {
        componentType: 'series',
        componentSubType: '',
        componentIndex: seriesIndex,
        seriesIndex,
        seriesName: name,
        name: '',
        dataIndex,
        data: value,
        value,
        color,
        $vars: [],
      };
    });
    const model = buildTooltipModel(params, resolveValueFormatter, {
      rowOptions,
      resolveField,
      formatHeader: () => timeHeader(at.time, timeZone),
    });
    last = { time: at.time, model: model.rows.length > 0 ? model : null };
    return last.model;
  };
}
