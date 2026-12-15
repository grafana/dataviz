import { type TopLevelFormatterParams } from 'echarts/types/dist/shared';
import { formatPieShare } from 'lib/echarts/converters/pie';
import { formatEChartsValue } from 'lib/echarts/style';
import { isSeriesHiddenByName } from 'lib/grafana/fields/seriesConfig';
import {
  type HierarchyTooltipContext,
  type HierarchyTreeItem,
  type TooltipModel,
  type TooltipRow,
} from 'lib/echarts/tooltip/types';

/** Type guard so tooltip params (`data`) narrow without a type assertion. */
function isHierarchyTreeItem(value: unknown): value is HierarchyTreeItem {
  return typeof value === 'object' && value !== null && 'name' in value;
}

/**
 * Tooltip content model for hierarchy series, rendered by the React overlay
 * (`EChartsTooltip`). https://echarts.apache.org/en/option.html#series-treemap.tooltip
 *
 * The hovered node: its name as header, cumulative `value`, and (when present)
 * `self`. Hierarchy always hovers per item (no shared axis pointer), so this is
 * built in the formatter rather than via an axis-triggered tooltip.
 */
export function buildHierarchyTooltipModel(
  ctx: HierarchyTooltipContext
): (params: TopLevelFormatterParams) => TooltipModel {
  return (params) => {
    const param = Array.isArray(params) ? params[0] : params;
    const hovered = isHierarchyTreeItem(param?.data) ? param.data : undefined;
    // A "Fields with name" override that names the node sets `hideFrom.tooltip`: the node draws, with no tooltip.
    if (hovered && ctx.fieldConfig && isSeriesHiddenByName(ctx.fieldConfig, hovered.name, 'tooltip')) {
      return { header: { label: '', value: '' }, rows: [] };
    }
    // A node built from a single source row resolves that row's data links
    // against its value field (see `EChartsTooltip`). Nodes with no backing row
    // (aggregated flame-graph parents) render no footer.
    const field = ctx.valueFields?.[hovered?.sourceFieldIndex ?? 0];
    const source =
      field != null && hovered?.sourceRowIndex != null ? { field, rowIndex: hovered.sourceRowIndex } : undefined;
    const rows: TooltipRow[] = [
      {
        color: typeof param?.color === 'string' ? param.color : undefined,
        label: 'Value',
        value: formatEChartsValue(hovered?.value ?? null, ctx.formatValue),
        rawValue: hovered?.value ?? null,
        source,
      },
    ];
    if (hovered?.self != null) {
      rows.push({ label: 'Self', value: formatEChartsValue(hovered.self, ctx.formatValue) });
    }
    // The share of the node, as the core Pie chart tooltip shows the percent.
    if (hovered?.value != null && ctx.total) {
      rows.push({ label: 'Of total', value: formatPieShare(hovered.value, ctx.total) });
    }
    if (hovered?.value != null && hovered.parentValue) {
      rows.push({ label: 'Of parent', value: formatPieShare(hovered.value, hovered.parentValue) });
    }
    // Item chart: the hovered node's name is the header label.
    return { header: { label: hovered?.name ?? String(param?.name ?? ''), value: '' }, rows, source };
  };
}
