import {
  colorManipulator,
  type Field,
  type FieldConfigSource,
  getDisplayProcessor,
  getFieldColorModeForField,
  type GrafanaTheme2,
} from '@grafana/data';
import { type SunburstSeriesOption, type TreemapSeriesOption } from 'echarts';
import { type ECBasicOption } from 'echarts/types/dist/shared';
import { type HierarchyChartContext } from 'lib/echarts/charts/types';
import { type HierarchyData, type HierarchyNode } from 'lib/echarts/converters/hierarchy';
import { createBaseOptions } from 'lib/echarts/options/base';
import { resolveContrastLabelColor } from 'lib/echarts/options/labels';
import { getPaletteColorByIndex } from 'lib/echarts/style';
import { buildHierarchyTooltipModel } from 'lib/echarts/tooltip/hierarchy';
import { seriesTooltip } from 'lib/echarts/tooltip/option';
import { type HierarchyTreeItem } from 'lib/echarts/tooltip/types';
import { getSeriesColorOverride } from 'lib/grafana/fields/seriesConfig';

/**
 * Base option for hierarchy charts. Series data is merged at render time. The
 * native ECharts legend is omitted: treemap/sunburst nodes are surfaced through
 * the Grafana DOM legend (see charts/hierarchy.ts `buildLegendItems`).
 */
export const hierarchyDefaultOptions: ECBasicOption = {
  ...createBaseOptions(),
};

/** Context needed to build a hierarchy series (colors + tooltip formatting). */
export interface HierarchySeriesContext extends HierarchyChartContext {
  // The numeric fields sizing the nodes (see `getHierarchyValueFields`). The Color
  // scheme of the first field drives node colors for by-value modes; with no
  // field, the nodes use the classic palette.
  valueFields?: Field[];
  // Top-level node names that the legend visibility toggle hides.
  hiddenRoots?: Set<string>;
}

/** Resolves the color for a single node; `undefined` leaves it to ECharts. */
export type HierarchyColorResolver = (
  name: string,
  value: number | null,
  index: number,
  depth: number
) => string | undefined;

/**
 * Build a node color resolver honoring the value field's Color scheme:
 * - a fixed-color override (legend color picker) always wins, matched by node name;
 * - a by-value scheme (continuous / thresholds) colors *every* node from its value
 *   via the field's display processor, so the scheme is visible on the whole tree;
 * - any other scheme (single color, shades, gradient, palettes) colors each
 *   top-level node with the Grafana color mode calculator. The node is the series:
 *   its position is the series index and its name the series name. Deeper nodes
 *   are left to the chart: the treemap inherits the parent color, the sunburst
 *   uses lighter shades of it (see `withContrastLabels`).
 *
 * See https://grafana.com/docs/grafana/latest/panels-visualizations/configure-standard-options/#color-scheme
 */
export function makeHierarchyColorResolver(
  theme: GrafanaTheme2,
  fieldConfig: FieldConfigSource,
  valueField?: Field
): HierarchyColorResolver {
  // With no color config set, Grafana's default mode is by-value (thresholds), but
  // the panel's registered default is the classic palette. So "unset" is classic.
  const mode = valueField?.config.color?.mode != null ? getFieldColorModeForField(valueField) : undefined;
  const display =
    mode?.isByValue && valueField
      ? (valueField.display ?? getDisplayProcessor({ field: valueField, theme }))
      : undefined;

  // Color of a top-level node from the field's color mode calculator.
  const bySeries = (name: string, value: number | null, index: number): string => {
    if (!mode || !valueField) {
      return getPaletteColorByIndex(index, theme);
    }
    const nodeField: Field = {
      ...valueField,
      name,
      state: { ...valueField.state, seriesIndex: index, displayName: name },
    };
    return mode.getCalculator(nodeField, theme)(value ?? 0, 0);
  };

  return (name, value, index, depth) => {
    const override = getSeriesColorOverride(fieldConfig, name, theme);
    if (override) {
      return override;
    }
    if (display) {
      return (value != null ? display(value).color : undefined) ?? getPaletteColorByIndex(index, theme);
    }
    return depth === 0 ? bySeries(name, value, index) : undefined;
  };
}

/**
 * Map the chart-agnostic tree to ECharts tree data, coloring nodes via
 * `resolveColor` (see `makeHierarchyColorResolver`). A node with no resolved
 * color is left for ECharts to shade. A root in `hiddenRoots` is dropped after
 * its color is resolved, so the other roots keep their palette colors.
 */
function toTreeData(
  nodes: HierarchyNode[],
  resolveColor: HierarchyColorResolver,
  depth = 0,
  parentPath: string[] = [],
  hiddenRoots?: Set<string>
): HierarchyTreeItem[] {
  const items = nodes.map((node, index) => {
    const path = [...parentPath, node.name];
    const item: HierarchyTreeItem = {
      // The path is unique where names repeat at different levels.
      id: JSON.stringify(path),
      name: node.name,
      // ECharts sizes tiles/arcs by `value`; map Grafana nulls to undefined.
      value: node.value ?? undefined,
    };
    if (node.self != null) {
      item.self = node.self;
    }
    if (node.sourceRowIndex != null) {
      item.sourceRowIndex = node.sourceRowIndex;
    }
    if (node.sourceFieldIndex != null) {
      item.sourceFieldIndex = node.sourceFieldIndex;
    }
    const color = resolveColor(node.name, node.value, index, depth);
    if (color != null) {
      item.itemStyle = { color };
    }
    if (node.children && node.children.length > 0) {
      item.children = toTreeData(node.children, resolveColor, depth + 1, path);
      // The tooltip shows the share of the parent.
      if (node.value != null) {
        for (const child of item.children) {
          child.parentValue = node.value;
        }
      }
    }
    return item;
  });
  return hiddenRoots ? items.filter((item) => !hiddenRoots.has(item.name)) : items;
}

/** The tooltip of both series. The total is the sum of the top-level nodes that the legend does not hide. */
function hierarchyTooltip(data: HierarchyData, ctx: HierarchySeriesContext) {
  const total = data.roots.reduce((sum, root) => (ctx.hiddenRoots?.has(root.name) ? sum : sum + (root.value ?? 0)), 0);
  return seriesTooltip(buildHierarchyTooltipModel({ ...ctx, total }), ctx.tooltipSink);
}

/**
 * Treemap series: nested rectangles sized by `value`. `zlevel` places the series
 * on its own canvas layer (see the panel's `zLevel.series`) so layered canvas
 * capture can isolate it, matching the other families.
 * https://echarts.apache.org/en/option.html#series-treemap
 */
export function getTreemapSeries(data: HierarchyData, ctx: HierarchySeriesContext): TreemapSeriesOption {
  return {
    type: 'treemap',
    roam: false,
    leafDepth: 5,
    // Off: ECharts' own `zoomToNode` also zooms on a leaf click, which must pin
    // the tooltip. `useTreemapDrillDown` drills down on a parent click only.
    nodeClick: false,
    // A border and a header strip make each parent node visible and clickable
    // (as the ECharts "Disk Usage" example). A click on the header drills down.
    // https://echarts.apache.org/en/option.html#series-treemap.upperLabel
    // https://echarts.apache.org/en/option.html#series-treemap.itemStyle
    upperLabel: { show: true, height: 20, color: ctx.theme.colors.text.primary },
    itemStyle: { borderWidth: 1, gapWidth: 1, borderColor: ctx.theme.colors.background.primary },
    // The first level is the hidden tree root: no header and no border.
    // https://echarts.apache.org/en/option.html#series-treemap.levels
    levels: [{ upperLabel: { show: false }, itemStyle: { borderWidth: 0 } }],
    // The trail of the drill down. A click on an item zooms back out, so it is
    // always shown.
    // https://echarts.apache.org/en/option.html#series-treemap.breadcrumb
    breadcrumb: {
      show: true,
      itemStyle: {
        color: ctx.theme.colors.background.secondary,
        textStyle: { color: ctx.theme.colors.text.primary },
      },
    },
    zlevel: ctx.options.zLevel?.series,
    data: toTreeData(
      data.roots,
      makeHierarchyColorResolver(ctx.theme, ctx.fieldConfig, ctx.valueFields?.[0]),
      0,
      [],
      ctx.hiddenRoots
    ),
    tooltip: hierarchyTooltip(data, ctx),
  };
}

/**
 * Sunburst series: radial rings sized by `value` (an "icicle" laid out in polar
 * coordinates). `zlevel` places the series on its own canvas layer (see the
 * panel's `zLevel.series`), matching the other families.
 * https://echarts.apache.org/en/option.html#series-sunburst
 */
export function getSunburstSeries(data: HierarchyData, ctx: HierarchySeriesContext): SunburstSeriesOption {
  return {
    type: 'sunburst',
    radius: [0, '95%'],
    nodeClick: false,
    // The gaps between the arcs use the panel background, as the treemap borders.
    // ECharts draws them white in both themes.
    // https://echarts.apache.org/en/option.html#series-sunburst.itemStyle
    itemStyle: { borderColor: ctx.theme.colors.background.primary },
    // A suggestion card is small: long series names go across the chart and out of it.
    // https://echarts.apache.org/en/option.html#series-sunburst.label.show
    ...(ctx.options.isPreview && { label: { show: false } }),
    zlevel: ctx.options.zLevel?.series,
    data: withContrastLabels(
      toTreeData(
        data.roots,
        makeHierarchyColorResolver(ctx.theme, ctx.fieldConfig, ctx.valueFields?.[0]),
        0,
        [],
        ctx.hiddenRoots
      ),
      ctx.theme
    ),
    tooltip: hierarchyTooltip(data, ctx),
  };
}

/** How much lighter each sunburst ring is than its parent (0 to 1). */
const SUNBURST_CHILD_LIGHTEN = 0.25;

/**
 * Give each sunburst node with no resolved color a lighter shade of its parent
 * color, and give every label the theme contrast text for its arc color, as the
 * pie does for inside labels. Without a color, ECharts colors the deeper arcs
 * from its own palette, not from the parent (the treemap keeps the parent color).
 * https://echarts.apache.org/en/option.html#series-sunburst.data.label
 */
function withContrastLabels(
  items: HierarchyTreeItem[],
  theme: GrafanaTheme2,
  parentColor?: string
): HierarchyTreeItem[] {
  return items.map((item) => {
    const color = item.itemStyle?.color ?? (parentColor != null ? lightenColor(parentColor) : undefined);
    if (color == null) {
      return item;
    }
    return {
      ...item,
      itemStyle: { ...item.itemStyle, color },
      label: { color: resolveContrastLabelColor(theme, color) },
      ...(item.children ? { children: withContrastLabels(item.children, theme, color) } : {}),
    };
  });
}

/** A lighter shade of `color`, or `color` itself when it cannot be parsed. */
function lightenColor(color: string): string {
  try {
    return colorManipulator.lighten(color, SUNBURST_CHILD_LIGHTEN);
  } catch {
    return color;
  }
}
