import { type DataFrame, type GrafanaTheme2 } from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import { getMarkerTooltipRows } from 'lib/grafana/geo/tooltip';
import { type TooltipModel } from 'lib/echarts/tooltip/types';

/** Options of a cartesian exemplar tooltip. Core Heatmap leaves them unset. */
export interface ExemplarTooltipOptions {
  /** Skip a field with no value, unless it has a No value text, as core Time series `ExemplarMarker`. */
  hideEmpty?: boolean;
  /** Put the tooltip under the marker, and let the pointer go onto it, as core Time series. */
  enterable?: boolean;
}

/**
 * The tooltip of an exemplar marker, as core `ExemplarTooltip`: the header "Exemplar" with the time, a row for each
 * other field of the frame, and the data links of the fields. The rows are the rows of core
 * `getDisplayValuesAndLinks`. Core Heatmap and core Time series show this tooltip.
 * https://github.com/grafana/grafana/blob/main/public/app/features/visualization/data-hover/ExemplarTooltip.tsx
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/ExemplarMarker.tsx
 */
export function buildExemplarTooltipModel(
  frame: DataFrame,
  rowIndex: number,
  theme: GrafanaTheme2,
  timeZone?: TimeZone,
  options?: ExemplarTooltipOptions
): TooltipModel {
  const rows = getMarkerTooltipRows(frame, rowIndex, theme, timeZone).filter((row) => {
    if (options?.hideEmpty !== true) {
      return true;
    }
    // Core Time series skips a field with no value, unless the field has a No value text.
    return row.source.field.values[rowIndex] != null || row.source.field.config.noValue != null;
  });
  // As core, the header shows the field with the display name `Time`.
  const time = rows.find((row) => row.label === 'Time');
  return {
    header: { label: 'Exemplar', value: time?.value ?? '' },
    rows: rows.filter((row) => row !== time).map(({ label, value }) => ({ label, value })),
    exemplar: { sources: rows.map((row) => row.source), ...(options?.enterable === true ? { enterable: true } : {}) },
  };
}
