import { timeHeader } from './timeHeader';
import { type TopLevelFormatterParams } from 'echarts/types/dist/shared';
import { type StreamLayer } from 'lib/echarts/converters/stream';
import { formatEChartsValue, getValueFormatter } from 'lib/echarts/style';
import { type StreamTooltipContext, type TooltipModel, type TooltipSource } from 'lib/echarts/tooltip/types';

/** The point of a layer nearest `time`, preferring the first point when there is no time. */
function nearestPoint(
  layer: StreamLayer | undefined,
  time: number | undefined
): { point: [number, number]; rowIndex: number } | undefined {
  if (layer == null || layer.points.length === 0) {
    return undefined;
  }
  if (time == null || !Number.isFinite(time)) {
    return { point: layer.points[0], rowIndex: 0 };
  }

  let rowIndex = 0;
  let distance = Math.abs(layer.points[0][0] - time);
  for (let index = 1; index < layer.points.length; index++) {
    const next = Math.abs(layer.points[index][0] - time);
    if (next < distance) {
      rowIndex = index;
      distance = next;
    }
  }
  return { point: layer.points[rowIndex], rowIndex };
}

/**
 * Tooltip content model for the themeRiver series, rendered by the React overlay
 * (`EChartsTooltip`). https://echarts.apache.org/en/option.html#series-themeRiver.tooltip
 *
 * The family cannot use the generic `buildTooltipModel`: a themeRiver item's
 * `value` is the `[time, value, name]` triple, and the generic model reads the
 * *last* element as the magnitude — which would print the layer name where the
 * value belongs. So this reads the dimensions positionally instead: the time into
 * the header (formatted in the dashboard time zone, matching the cartesian
 * families) and the value into a row labelled with the layer name.
 *
 * ECharts draws one graphic for a whole layer and sets its index as the graphic's
 * `dataIndex` (`ThemeRiverView`'s `data.setItemGraphicEl(layerIndex, polygon)`), so
 * the item's `dataIndex` is the layer index, not an index into the flattened
 * triples. The point within that layer is the one nearest the pointer time; the
 * item's `value` is the raw triple at the layer index and belongs to another
 * layer, so it must not be read here.
 *
 * Each row formats with its own layer's field unit/decimals where there is one; a
 * long-path layer (rows grouped by a label column, so no single source field)
 * falls back to the panel formatter and carries no data-link footer.
 */
export function buildStreamTooltipModel(
  layers: StreamLayer[],
  ctx: StreamTooltipContext
): (params: TopLevelFormatterParams) => TooltipModel {
  const formatters = layers.map((layer) =>
    layer.field ? getValueFormatter(layer.field, ctx.theme, ctx.timeZone) : ctx.formatValue
  );

  return (params) => {
    const param = Array.isArray(params) ? params[0] : params;
    // `[time, value, name]`, the dimension order themeRiver fixes for its data.
    const triple = Array.isArray(param?.value) ? param.value : undefined;
    const rawTime = typeof triple?.[0] === 'number' ? triple[0] : undefined;
    // Fall back to the raw triple's time when there is no pointer (for example a
    // programmatic `showTip`); it still snaps to the correct layer's point.
    const pointerTime = ctx.tooltipPointerTime?.() ?? rawTime;
    const layerIndex = param?.dataIndex;
    const layer = layerIndex != null ? layers[layerIndex] : undefined;
    // Core `custom.hideFrom.tooltip`: the layer draws, but has no tooltip.
    if (layer?.hideFromTooltip) {
      return { header: { label: '', value: '' }, rows: [] };
    }
    const resolved = nearestPoint(layer, pointerTime ?? undefined);
    const time = resolved?.point[0] ?? rawTime;
    const value = resolved?.point[1] ?? (typeof triple?.[1] === 'number' ? triple[1] : null);
    const formatValue = (layerIndex != null ? formatters[layerIndex] : undefined) ?? ctx.formatValue;

    // Links come from the layer's own field at the hovered row; only the fields
    // path has one (see `StreamLayer.field`).
    const source: TooltipSource | undefined =
      layer?.field != null && resolved != null ? { field: layer.field, rowIndex: resolved.rowIndex } : undefined;

    return {
      // Time axis: the formatted time is the header value with no label, matching
      // core Grafana's `TimeSeriesTooltip` (see `makeHeaderValueFormatter`).
      header: time != null ? timeHeader(time, ctx.timeZone) : { label: '', value: '' },
      rows: [
        {
          color: layer?.color ?? (typeof param?.color === 'string' ? param.color : undefined),
          label: layer?.name ?? String(param?.name ?? ''),
          value: formatEChartsValue(value, formatValue),
          seriesIndex: param?.seriesIndex,
          rawValue: value,
          source,
        },
      ],
      source,
    };
  };
}
