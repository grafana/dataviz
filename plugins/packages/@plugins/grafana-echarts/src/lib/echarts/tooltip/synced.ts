import { type CallbackDataParams } from 'echarts/types/dist/shared';
import { buildTooltipModel } from './model';
import { nearestIndex, NULL_SCAN_PROXIMITY_PX, scanForValue } from './proximity';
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
  /** The x pixel of a time, for core's 15 px search when the nearest point of a series is a gap. */
  timeToPixel?: (time: number) => number;
}

export interface SeriesAtTime {
  time: number;
  items: Array<{ seriesIndex: number; dataIndex: number }>;
}

/**
 * Finds the nearest drawn time of all series first, as the header time; at an equal distance, the earlier time wins,
 * as `closestIdx` of uPlot. Each series is then shown at its nearest point to that header time, also with the earlier
 * point on a tie. If that point is a gap, the series looks for a real point within {@link NULL_SCAN_PROXIMITY_PX} px
 * of the pointer, as core.
 */
export function seriesAtTime(
  series: readonly SyncedSeries[],
  time: number,
  { timeToPixel }: Pick<SyncedSeriesTooltip, 'timeToPixel'> = {}
): SeriesAtTime | null {
  let header: number | null = null;
  for (const { x } of series) {
    const index = nearestIndex(x, time);
    if (index < 0) {
      continue;
    }
    const at = x[index];
    const distance = Math.abs(at - time);
    if (header == null || distance < Math.abs(header - time) || (distance === Math.abs(header - time) && at < header)) {
      header = at;
    }
  }
  if (header == null) {
    return null;
  }

  const items: SeriesAtTime['items'] = [];
  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex++) {
    const { x, values } = series[seriesIndex];
    const snapped = nearestIndex(x, header);
    if (snapped < 0) {
      continue;
    }
    let dataIndex: number | null = snapped;
    if (values[snapped] == null) {
      dataIndex = null;
      if (timeToPixel != null) {
        const cursorPx = timeToPixel(time);
        if (Number.isFinite(cursorPx)) {
          const left = scanForValue(values, snapped - 1, -1);
          const right = scanForValue(values, snapped + 1, 1);
          const leftPx = left == null ? null : timeToPixel(x[left]);
          const rightPx = right == null ? null : timeToPixel(x[right]);
          const leftDelta = leftPx == null || !Number.isFinite(leftPx) ? Infinity : cursorPx - leftPx;
          const rightDelta = rightPx == null || !Number.isFinite(rightPx) ? Infinity : rightPx - cursorPx;
          if (leftDelta <= rightDelta) {
            dataIndex = leftDelta <= NULL_SCAN_PROXIMITY_PX ? left : null;
          } else {
            dataIndex = rightDelta <= NULL_SCAN_PROXIMITY_PX ? right : null;
          }
        }
      }
    }
    if (dataIndex == null) {
      continue;
    }
    items.push({ seriesIndex, dataIndex });
  }
  return items.length === 0 ? null : { time: header, items };
}

/**
 * `prepare` runs at the first synced hover, not at each render. Many times have the same nearest drawn time, so the
 * model of the last nearest time is kept.
 */
export function buildSyncedSeriesTooltip(prepare: () => SyncedSeriesTooltip): SyncedTooltip {
  let parts: SyncedSeriesTooltip | undefined;
  let last: { time: number; items: SeriesAtTime['items']; model: TooltipModel | null } | undefined;
  return (time) => {
    const { series, resolveValueFormatter, resolveField, rowOptions, timeZone, timeToPixel } = (parts ??= prepare());
    const at = seriesAtTime(series, time, { timeToPixel });
    if (at == null) {
      return null;
    }
    if (
      last?.time === at.time &&
      last.items.length === at.items.length &&
      last.items.every(
        (item, index) =>
          item.seriesIndex === at.items[index].seriesIndex && item.dataIndex === at.items[index].dataIndex
      )
    ) {
      return last.model;
    }
    // The params that the tooltip formatter of ECharts gives, so the rows are the rows of the tooltip of the panel.
    // https://echarts.apache.org/en/option.html#tooltip.formatter
    const params = at.items.map(({ seriesIndex, dataIndex }): CallbackDataParams => {
      const { name, color, x, values } = series[seriesIndex];
      const value = [x[dataIndex], values[dataIndex]];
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
    last = { time: at.time, items: at.items, model: model.rows.length > 0 ? model : null };
    return last.model;
  };
}
