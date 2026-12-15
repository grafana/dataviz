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

export interface SyncedSeries {
  name: string;
  color: string;
  x: ArrayLike<number>;
  values: ArrayLike<number | null | undefined>;
}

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
