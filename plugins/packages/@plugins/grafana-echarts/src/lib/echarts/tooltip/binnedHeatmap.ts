import { dateTimeFormat } from '@grafana/data';
import { type TopLevelFormatterParams } from 'echarts/types/dist/shared';
import {
  type BinnedHeatmapBucket,
  type BinnedHeatmapCell,
  type BinnedHeatmapData,
  formatBucketBound,
} from 'lib/echarts/converters/binnedHeatmap';
import { formatMilliseconds } from 'lib/echarts/format';
// The cell tuple layout is owned by the series encode (`encodeBinnedHeatmapData`),
// which is what hands this formatter its `params.value`.
import { HEATMAP_VALUE_DIM } from 'lib/echarts/options/constants';
import { formatEChartsValue } from 'lib/echarts/style';
import { type BinnedHeatmapTooltipContext, type TooltipModel, type TooltipRow } from 'lib/echarts/tooltip/types';

/**
 * Per-cell tooltip for the binned heatmap custom series, with the rows of the
 * core Heatmap tooltip (`HeatmapTooltip.tsx`). The header has the X (time/value):
 * see `BinnedHeatmapData.xHeaderAtEnd`.
 *
 * - Single mode: the value with its name, the bucket (`Bucket min-max`, or
 *   `Name` for a row that a field name labels), and `Duration` when the X field
 *   has an interval.
 * - All mode (`ctx.allBuckets`): one row for each bucket of the hovered column
 *   that has a value. The row of the hovered cell is active.
 *
 * ECharts hands `params.value` back the encoded `[xStart, yStart, xEnd, yEnd,
 * value]` tuple (item trigger).
 * See https://echarts.apache.org/en/option.html#series-custom.tooltip
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/heatmap/HeatmapTooltip.tsx
 */
export function buildBinnedHeatmapTooltipModel(
  data: BinnedHeatmapData,
  ctx: BinnedHeatmapTooltipContext
): (params: TopLevelFormatterParams) => TooltipModel {
  const buckets = new Map<string, BinnedHeatmapBucket>();
  for (const bucket of data.yBuckets) {
    buckets.set(`${bucket.start}:${bucket.end}`, bucket);
  }

  const formatX = (x: number): string => {
    if (!Number.isFinite(x)) {
      return String(x);
    }
    return data.xIsTime ? dateTimeFormat(x, { timeZone: ctx.timeZone }) : formatBucketBound(x);
  };
  const formatY =
    ctx.formatY ?? ((bound: number | string) => (typeof bound === 'number' ? formatBucketBound(bound) : bound));

  // An ordinal bucket shows the labels of its bounds. Each other bucket shows its numeric bounds.
  const bucketRow = (yStart: number, yEnd: number): { label: string; value: string } => {
    const bucket = buckets.get(`${yStart}:${yEnd}`);
    if (bucket?.isName) {
      // As core, a numeric name gets the unit and the decimals of the Y axis.
      return { label: 'Name', value: formatY(bucket.label) };
    }
    // The `+Inf` bucket of a numeric scale has no end: `yEnd` is only the top of the drawn cell.
    const [min, max] =
      bucket?.lowerLabel != null
        ? [bucket.lowerLabel, bucket.label]
        : [yStart, bucket?.openEnded ? bucket.label : yEnd];
    return { label: 'Bucket', value: `${formatY(min)}-${formatY(max)}` };
  };

  // The cells of each column, from the lowest bucket up. Made at the first All tooltip.
  let columns: Map<number, BinnedHeatmapCell[]> | undefined;
  const columnOf = (xStart: number): BinnedHeatmapCell[] => {
    if (!columns) {
      columns = new Map();
      for (const cell of data.cells) {
        const column = columns.get(cell.xStart);
        if (column) {
          column.push(cell);
        } else {
          columns.set(cell.xStart, [cell]);
        }
      }
      columns.forEach((column) => column.sort((a, b) => a.yStart - b.yStart));
    }
    return columns.get(xStart) ?? [];
  };

  return (params) => {
    const param = Array.isArray(params) ? params[0] : params;
    const tuple = Array.isArray(param?.value) ? param.value : [];
    const xStart = Number(tuple[0]);
    const headerX = data.xHeaderAtEnd ? Number(tuple[2]) : xStart;
    const value = tuple[HEATMAP_VALUE_DIM] ?? null;
    // The swatch carries the cell's own colour-scale colour, so the tooltip
    // shows which bucket of the scale was hit — the heatmap equivalent of a
    // series swatch. Only a plain CSS colour is usable (see `tooltipColor`).
    const color = typeof param?.color === 'string' ? param.color : undefined;

    // Cells are encoded 1:1 from `data.cells`, so the hovered item's index maps
    // straight back to the field + row it was built from — what the footer needs
    // to resolve the cell's data links.
    const cell = param?.dataIndex != null ? data.cells[param.dataIndex] : undefined;
    const source = cell ? { field: cell.field, rowIndex: cell.rowIndex } : undefined;

    const cellRows: TooltipRow[] = [
      {
        color,
        label: data.valueName,
        value: formatEChartsValue(value, ctx.formatValue),
        rawValue: typeof value === 'number' ? value : null,
        source,
      },
      bucketRow(Number(tuple[1]), Number(tuple[3])),
      ...(data.xInterval ? [{ label: 'Duration', value: formatMilliseconds(data.xInterval) }] : []),
    ];
    // All mode: the rows of the column. As in core, the pinned tooltip has the rows of the cell.
    const columnRows =
      ctx.allBuckets && cell
        ? columnOf(cell.xStart)
            // As in core, a bucket with no value or a value of 0 has no row.
            .filter((other) => other.value)
            .map((other) => {
              const bucket = bucketRow(other.yStart, other.yEnd);
              return {
                color: other === cell ? color : ctx.colorOf?.(other.value ?? NaN),
                label: `${bucket.label} ${bucket.value}`,
                value: formatEChartsValue(other.value, ctx.formatValue),
                rawValue: other.value,
                emphasis: other === cell,
                source: { field: other.field, rowIndex: other.rowIndex },
              };
            })
        : undefined;

    // Time-style header: the x (time/value) goes in `value`, matching core's
    // heatmap tooltip composition.
    return {
      header: {
        label: '',
        // As core: the end of the bucket of a heatmap-cells frame, the time of a heatmap-rows row.
        // The coordinate is the same point as the text: the Renderer sends both in one message.
        value: formatX(headerX),
        coordinate: { type: data.xIsTime ? 'time' : 'number', value: headerX },
      },
      rows: columnRows ?? cellRows,
      ...(columnRows && { pinnedRows: cellRows }),
      source,
    };
  };
}
