import { type Field, type GrafanaTheme2, type ValueFormatter } from '@grafana/data';
import { AxisColorMode, AxisPlacement, type GraphFieldConfig, ScaleDistribution, StackingMode } from '@grafana/schema';
import { type TimeAxisBaseOption } from 'echarts/types/src/coord/axisCommonTypes';
import { type CartesianAxisOption, type YAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { type AxisLabelGap } from 'lib/echarts/axes/axisLabelGap';
import { AXIS_FONT_SIZE } from 'lib/echarts/options/base';
import { type AxisLimits, type AxisRange, type CartesianYAxes } from 'lib/echarts/axes/types';
import { mergeAxisStyle } from 'lib/echarts/options/cartesian';
import { getValueFormatter } from 'lib/echarts/style';
import {
  getAxisGroupKey,
  getFieldConfigFromField,
  getFieldMinMax,
  isRightAxisField,
} from 'lib/grafana/fields/fieldConfig';
import { getCoreYAxisTicks } from 'lib/echarts/axes/yTicks';
import { fromSymlog, getSymlogRange, getSymlogTicks, toSymlog } from 'lib/echarts/axes/symlog';

/**
 * ECharts rounds a tick to 20 decimals at most, so a smaller step gives an axis with no labels.
 * https://github.com/apache/echarts/blob/6.1.0/src/util/number.ts
 */
const MIN_TICK_STEP = 1e-20;

/** Horizontal gap (px) between stacked axes sharing a side. */
export const AXIS_OFFSET_STEP = 50;
/** Space (px) an axis name ("Axis > Label") takes beside the tick labels. */
export const AXIS_NAME_SPACE = 20;
/**
 * Space (px) that ECharts adds to the label box of "Axis > Width" on a vertical axis: the grid padding (8), the
 * label margin (8) and 3 px next to the text. The label box is smaller by this space, so the plot starts where
 * core Time series starts it with the same width (measured in a browser, see `docs/plot-alignment.md`).
 */
const AXIS_WIDTH_SPACE = 19;
/** Space (px) that an axis name takes in ECharts above the space that it takes in core (28 px against 20 px). */
const AXIS_WIDTH_NAME_SPACE = 8;
/** Unit group of the stacked fields in percent stacking: they share one percent axis. */
const PERCENT_GROUP = '\0percent';

type Side = 'left' | 'right';

/** The axis key of a field: its unit, and the Right placement. The stack id has the same key (`getFieldStackId`). */
const unitOf = getAxisGroupKey;

/**
 * The linear threshold of the symlog axis of each field, or `undefined` for a field on another scale. The first
 * field of a unit decides, because the fields of a unit share one axis. The series draw their values at the
 * symlog positions (`resolveDrawnValues`), and the axis has the symlog range and ticks (`buildCartesianYAxes`).
 * Percent stacking has no symlog axis: the stack is on the percent axis.
 */
export function getSymlogThresholds(fields: Field[], stacking: StackingMode): Array<number | undefined> {
  const byUnit = new Map<string, number | undefined>();
  return fields.map((field) => {
    const unit = unitOf(field);
    if (!byUnit.has(unit)) {
      const custom: GraphFieldConfig = getFieldConfigFromField(field).custom ?? {};
      const scale = custom.scaleDistribution;
      const threshold = scale?.linearThreshold ?? 1;
      const symlog = scale?.type === ScaleDistribution.Symlog && stacking !== StackingMode.Percent;
      byUnit.set(unit, symlog ? (threshold > 0 ? threshold : 1) : undefined);
    }
    return byUnit.get(unit);
  });
}

/**
 * Unit group of a field: its axis key, or the shared percent group. A field that does not stack goes on the
 * percent axis when a stacked field has its axis key, because core gives one scale to each key
 * (`buildScaleKey` in
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/internal.ts).
 * The Right fields have their own percent group, because their stack is not the stack of the other fields.
 */
function unitGroupOf(field: Field, percentFields: Set<Field> | undefined): string {
  const unit = unitOf(field);
  const percent = percentFields?.has(field) || [...(percentFields ?? [])].some((stacked) => unitOf(stacked) === unit);
  return percent ? (isRightAxisField(field) ? `${PERCENT_GROUP}\0right` : PERCENT_GROUP) : unit;
}

/** Group fields by unit, preserving first-appearance order. */
function groupFieldsByUnit(
  fields: Field[],
  percentFields: Set<Field> | undefined
): { units: string[]; byUnit: Map<string, Field[]> } {
  const units: string[] = [];
  const byUnit = new Map<string, Field[]>();
  for (const field of fields) {
    const unit = unitGroupOf(field, percentFields);
    const group = byUnit.get(unit);
    if (group) {
      group.push(field);
    } else {
      byUnit.set(unit, [field]);
      units.push(unit);
    }
  }
  return { units, byUnit };
}

/**
 * Resolve a unit group's placement: the first field with an explicit (non-auto)
 * placement wins, otherwise `Auto`. Fields sharing a unit share one axis, so a
 * single placement is chosen for the group.
 */
function resolveGroupPlacement(fields: Field[]): AxisPlacement {
  for (const field of fields) {
    const placement = getFieldConfigFromField(field).custom?.axisPlacement;
    if (placement != null && placement !== AxisPlacement.Auto) {
      return placement;
    }
  }
  return AxisPlacement.Auto;
}

/**
 * Side of the axis of each unit group. `Auto` is the left side until an axis is on the left, then the right
 * side, as core `UPlotConfigBuilder.addAxis` in
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/config/UPlotConfigBuilder.ts
 * `autoSide` replaces that rule.
 */
function resolveGroupSides(groups: Field[][], autoSide?: Side): Array<Side | 'hidden'> {
  let hasLeft = false;
  return groups.map((groupFields) => {
    const placement = resolveGroupPlacement(groupFields);
    if (placement === AxisPlacement.Hidden) {
      return 'hidden';
    }
    const side =
      placement === AxisPlacement.Left
        ? 'left'
        : placement === AxisPlacement.Right
          ? 'right'
          : (autoSide ?? (hasLeft ? 'right' : 'left'));
    hasLeft ||= side === 'left';
    return side;
  });
}

/**
 * Side of the axis of each field, with the placement rules of `buildCartesianYAxes`. The legend uses it:
 * core shows "(right y-axis)" for an item on the right axis (`yAxis: 2` in `PlotLegend`,
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/PlotLegend.tsx,
 * and `LegendTableItem` in
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/VizLegend/VizLegendTableItem.tsx).
 * `percentFields` are the stacked fields in percent stacking: they share one axis.
 */
export function getFieldAxisSides(fields: Field[], percentFields?: Set<Field>): Array<Side | 'hidden'> {
  const { units, byUnit } = groupFieldsByUnit(fields, percentFields);
  const sides = resolveGroupSides(units.map((unit) => byUnit.get(unit) ?? []));
  const sideOf = new Map(units.map((unit, groupIndex) => [unit, sides[groupIndex]]));
  return fields.map((field) => sideOf.get(unitGroupOf(field, percentFields)) ?? 'left');
}

/**
 * Build one y-axis per distinct field unit and map each series (field) to its
 * axis. Placement rules mirror core Grafana:
 * - `Auto`: the left side until an axis is on the left, then the right side.
 * - `Left`/`Right`: force the side. A field on the right has its own axis, also with the unit of a field on the left.
 * - `Hidden`: the axis is not drawn but the series still plots against it.
 *
 * Axes sharing a side are offset so they don't overlap, and only the first
 * visible axis draws grid split lines to avoid a cluttered grid.
 *
 * When `fields` is empty (e.g. multi-value candlestick/boxplot) a single axis is
 * returned using `fallbackFormatter`, preserving the pre-multi-axis behavior.
 * https://echarts.apache.org/en/option.html#yAxis
 */
export function buildCartesianYAxes(params: {
  fields: Field[];
  baseYAxis: YAXisOption;
  axisStyle: CartesianAxisOption | TimeAxisBaseOption;
  theme: GrafanaTheme2;
  timeZone?: string;
  fallbackFormatter: ValueFormatter;
  zlevel?: number;
  /**
   * Side that `Auto`-placed unit groups resolve to. Defaults to the core Grafana
   * rule (first unit left, the rest right). The heatmap overlay passes the side
   * across from the bucket axis, so its axes don't collide with it.
   */
  autoSide?: Side;
  /**
   * Axes already occupying each side before these are laid out, so offsets and
   * grid spacing account for them. The heatmap passes 1 for the side of its
   * bucket axis, pushing any overlay axis on that side outboard of it.
   */
  initialLeftCount?: number;
  initialRightCount?: number;
  /**
   * Space (px) that an initial axis takes. The next axis on its side starts after it.
   * Defaults to one `AXIS_OFFSET_STEP`. The heatmap passes the size of its bucket axis.
   */
  initialAxisSize?: number;
  /** Fields drawn as bars. Their axis includes zero unless a min or max is set, as core Bar chart. */
  barFields?: Set<Field>;
  /**
   * Stacked fields in percent stacking. They share one axis from 0% to 100%. The axis grows to show
   * the fields that do not stack and have the unit of a stacked field.
   */
  percentFields?: Set<Field>;
  /** The symlog linear threshold of each field (`getSymlogThresholds`). Its axis is a symlog axis. */
  symlog?: Array<number | undefined>;
  /** Horizontal bars: the value axes lie along x, `left` draws at the bottom and `right` at the top. */
  horizontal?: boolean;
  /** The minimum space in pixels between two labels of a linear axis along x (see `registerAxisLabelGap`). */
  labelGap?: number;
  /** Series color of each field, for "Axis > Color: Series". */
  colorOf?: (field: Field) => string | undefined;
  /**
   * The length in pixels of the value axes and the drawn extent of each field. With both, a linear axis gets
   * the range and the ticks of core (see `getCoreYAxisTicks`).
   */
  coreTicks?: { axisLength: number; fieldExtents: Array<[number, number] | undefined> };
  /** The limits of each axis after a drag zoom (`useXYZoom`). They replace the range of the settings. */
  zoom?: AxisLimits[];
}): CartesianYAxes {
  const {
    fields,
    baseYAxis,
    axisStyle,
    theme,
    timeZone,
    fallbackFormatter,
    zlevel,
    autoSide,
    initialLeftCount = 0,
    initialRightCount = 0,
    initialAxisSize = AXIS_OFFSET_STEP,
    barFields,
    percentFields,
    symlog,
    horizontal = false,
    labelGap,
    colorOf,
    coreTicks,
    zoom,
  } = params;

  if (fields.length === 0) {
    const yAxis = mergeAxisStyle<YAXisOption>(baseYAxis, axisStyle, { zlevel }, fallbackFormatter);
    return { yAxis: [yAxis], seriesYAxisIndex: [], leftAxisCount: 1, rightAxisCount: 0 };
  }

  const { units, byUnit } = groupFieldsByUnit(fields, percentFields);
  const unitAxisIndex = new Map(units.map((unit, index) => [unit, index]));
  const sides = resolveGroupSides(
    units.map((unit) => byUnit.get(unit) ?? []),
    autoSide
  );

  let leftAxisCount = initialLeftCount;
  let rightAxisCount = initialRightCount;
  let leftNameCount = 0;
  let rightNameCount = 0;
  let splitLineAssigned = initialLeftCount > 0 || initialRightCount > 0;

  const yAxis = units.map((unit, groupIndex) => {
    const groupFields = byUnit.get(unit) ?? [];
    const hidden = sides[groupIndex] === 'hidden';
    // A hidden axis draws nothing, so its side has no effect.
    const side: Side = sides[groupIndex] === 'right' ? 'right' : 'left';

    // Only visible axes take up grid space / an offset slot.
    let offset = 0;
    if (!hidden) {
      if (side === 'left') {
        offset = initialLeftCount * initialAxisSize + (leftAxisCount - initialLeftCount) * AXIS_OFFSET_STEP;
        leftAxisCount++;
      } else {
        offset = initialRightCount * initialAxisSize + (rightAxisCount - initialRightCount) * AXIS_OFFSET_STEP;
        rightAxisCount++;
      }
    }

    const showSplitLine = !hidden && !splitLineAssigned;
    if (showSplitLine) {
      splitLineAssigned = true;
    }

    const representative = groupFields[0];
    const percent = unit.startsWith(PERCENT_GROUP);
    const formatter = getValueFormatter(
      percent
        ? { ...representative, display: undefined, config: { ...representative.config, unit: 'percentunit' } }
        : representative,
      theme,
      timeZone
    );
    // Explicit standard-option Min/Max pin the axis; `scale: true` (from the base
    // axis) still auto-fits any side left unset. Read from the group's
    // representative field, as the formatter/placement above.
    const custom: GraphFieldConfig = getFieldConfigFromField(representative).custom ?? {};
    const threshold = symlog?.[fields.indexOf(representative)];
    const limits = zoom?.[groupIndex];
    const range = {
      ...getAxisRange({
        ...getFieldMinMax(representative),
        custom,
        includeZero: groupFields.some((field) => barFields?.has(field)),
        percent: percent ? (groupFields.every((field) => percentFields?.has(field)) ? 'fixed' : 'soft') : false,
        symlog: threshold,
      }),
      ...limits,
    };
    const ticks =
      percent || threshold != null
        ? undefined
        : getGroupCoreTicks(groupFields, fields, range, custom, coreTicks, limits);
    // A symlog axis has its ticks at the symlog positions of the tick values. ECharts draws the ticks in the range.
    // A zoomed range can be between two powers, so its ends are ticks too.
    const tickValues =
      threshold != null
        ? getSymlogTicks(threshold, custom.scaleDistribution?.log ?? 2)
            .map((value) => toSymlog(value, threshold))
            .concat(limits ? [limits.min, limits.max] : [])
        : ticks?.ticks;
    const color = custom.axisColorMode === AxisColorMode.Series ? colorOf?.(representative) : undefined;
    const name = !hidden && custom.axisLabel ? custom.axisLabel : undefined;
    if (name) {
      side === 'left' ? leftNameCount++ : rightNameCount++;
    }
    const extras: CartesianAxisOption & AxisLabelGap = {
      position: horizontal ? (side === 'left' ? 'bottom' : 'top') : side,
      offset,
      zlevel,
      ...range,
      ...(ticks ? { min: ticks.min, max: ticks.max } : {}),
      // Along x, the width of the labels sets the tick step, as core (`calculateSpace`).
      ...(labelGap != null && !hidden && threshold == null && range.type !== 'log'
        ? { labelGap, minInterval: MIN_TICK_STEP }
        : {}),
      splitLine: { show: custom.axisGridShow ?? showSplitLine },
      // "Show border" draws the axis line, and its ticks, in the axis color (core `UPlotAxisBuilder`).
      // The grid lines follow the custom `axisTick` values of the core ticks.
      // `onZero: false` keeps the line on the axis side. With a number x axis (histogram), ECharts else draws
      // the line where x is 0. https://echarts.apache.org/en/option.html#yAxis.axisLine.onZero
      // A hidden axis draws no border.
      ...(custom.axisBorderShow && !hidden
        ? { axisLine: { show: true, onZero: false, lineStyle: { color: color ?? theme.colors.text.primary } } }
        : {}),
      axisTick: {
        ...(custom.axisBorderShow ? { show: true, lineStyle: { color: color ?? theme.colors.text.primary } } : {}),
        ...(tickValues ? { customValues: tickValues } : {}),
        ...(hidden ? { show: false } : {}),
      },
      ...(name
        ? {
            name,
            nameLocation: 'middle',
            nameGap: horizontal ? 25 : 45,
            nameRotate: horizontal ? 0 : side === 'left' ? 90 : -90,
            nameTextStyle: {
              color: color ?? theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily,
              fontSize: AXIS_FONT_SIZE,
            },
          }
        : {}),
      ...(hidden
        ? {
            axisLabel: { show: false },
          }
        : {
            axisLabel: {
              ...(color ? { color } : {}),
              ...(tickValues ? { customValues: tickValues } : {}),
              // ECharts adds a label at a limit that is not a tick. A zoomed axis shows the labels of its ticks only.
              // A log axis keeps the labels of its limits, because a range between two powers has no tick.
              // https://echarts.apache.org/en/option.html#yAxis.axisLabel.showMinLabel
              ...(limits && !tickValues && range.type !== 'log' ? { showMinLabel: false, showMaxLabel: false } : {}),
              // The powers of a symlog axis are near each other at a large range. Along x, a label needs more space
              // than on a vertical axis, and a log axis has no `labelGap`.
              // https://echarts.apache.org/en/option.html#yAxis.axisLabel.hideOverlap
              ...(threshold != null || horizontal ? { hideOverlap: true } : {}),
              // "Axis > Width": a longer label is cut. On a vertical axis, the invisible background makes each
              // label a box, so the plot starts at the same position with short and long labels, and at the
              // position of core, which gives the axis this size. Without a background, ECharts measures only
              // the text. https://echarts.apache.org/en/option.html#yAxis.axisLabel.backgroundColor
              ...(custom.axisWidth
                ? horizontal
                  ? { width: custom.axisWidth, overflow: 'truncate' }
                  : {
                      width: Math.max(1, custom.axisWidth - AXIS_WIDTH_SPACE - (name ? AXIS_WIDTH_NAME_SPACE : 0)),
                      overflow: 'truncate',
                      backgroundColor: 'transparent',
                    }
                : {}),
            },
          }),
    };

    const decimals = ticks?.decimals;
    const tickFormatter: ValueFormatter =
      threshold != null
        ? (position) => formatter(fromSymlog(position, threshold))
        : decimals != null
          ? (value) => formatter(value, decimals)
          : formatter;
    return mergeAxisStyle<YAXisOption>(baseYAxis, axisStyle, extras, tickFormatter);
  });

  const seriesYAxisIndex = fields.map((field) => unitAxisIndex.get(unitGroupOf(field, percentFields)) ?? 0);

  return { yAxis, seriesYAxisIndex, leftAxisCount, rightAxisCount, leftNameCount, rightNameCount };
}

/**
 * The core range and ticks of a linear axis that fits the data: not a log, centered zero or bar axis
 * (`range` has no `scale` or `type`). Undefined without a layout or with no drawn value.
 */
function getGroupCoreTicks(
  groupFields: Field[],
  fields: Field[],
  range: AxisRange,
  custom: GraphFieldConfig,
  coreTicks: { axisLength: number; fieldExtents: Array<[number, number] | undefined> } | undefined,
  limits: AxisLimits | undefined
) {
  if (!coreTicks || coreTicks.axisLength <= 0 || range.type || range.scale != null || custom.axisCenteredZero) {
    return undefined;
  }
  const extents = groupFields.flatMap((field) => {
    const extent = coreTicks.fieldExtents[fields.indexOf(field)];
    return extent ? [extent] : [];
  });
  if (extents.length === 0) {
    return undefined;
  }
  const { min, max, decimals } = { ...getFieldConfigFromField(groupFields[0]), ...limits };
  return getCoreYAxisTicks(
    {
      dataMin: Math.min(...extents.map(([low]) => low)),
      dataMax: Math.max(...extents.map(([, high]) => high)),
      softMin: limits ? undefined : (custom.axisSoftMin ?? undefined),
      softMax: limits ? undefined : (custom.axisSoftMax ?? undefined),
      hardMin: min ?? undefined,
      hardMax: max ?? undefined,
      decimals: decimals ?? undefined,
    },
    coreTicks.axisLength
  );
}

/**
 * Value axis range and scale from the core axis options, as core Bar chart and
 * Time series. Explicit Min/Max pin the ends. "Soft min/max" extend the data
 * range to include them. "Centered zero" makes the data range symmetric around 0,
 * before the soft limits. A
 * bar axis includes zero (core Bar chart sets a soft min and max of 0). A percent axis is 0% to 100%.
 * With fields that do not stack, 0% and 100% are soft limits, as the core `UPlotScaleBuilder` for
 * `StackingMode.Percent`. Else
 * ECharts fits the data (`scale: true` from the base axis). "Scale:
 * Logarithmic" makes a log axis, without soft limits (as core). "Scale: Symlog" gives the symlog positions of the
 * core range (`getSymlogRange`), also without soft limits, because the series draw symlog positions.
 * https://echarts.apache.org/en/option.html#yAxis.min
 * https://echarts.apache.org/en/option.html#yAxis.type
 */
export function getAxisRange(params: {
  min?: number;
  max?: number;
  custom: GraphFieldConfig;
  includeZero: boolean;
  /** `fixed`: only stacked fields, `soft`: also fields that do not stack, `false`: no percent axis. */
  percent: 'fixed' | 'soft' | false;
  /** The linear threshold of a symlog axis. The data extent and the result are symlog positions. */
  symlog?: number;
}): AxisRange {
  const { custom, includeZero, percent, symlog } = params;
  if (symlog != null && !percent) {
    // "Centered zero" and a bar axis change the data extent. Then each end of the extent moves to a power of the
    // base (`getSymlogRange`). A Min or Max is the end as set, with no move: core Time series draws Min 5 and
    // Max 5000 as 5 to 5000. An axis with no data has the range of 0 to 1.
    const ends = (extent: { min: number; max: number }) => {
      let [min, max] =
        extent.max >= extent.min ? [fromSymlog(extent.min, symlog), fromSymlog(extent.max, symlog)] : [0, 1];
      if (custom.axisCenteredZero) {
        max = Math.max(Math.abs(min), Math.abs(max));
        min = -max;
      } else if (includeZero) {
        [min, max] = [Math.min(min, 0), Math.max(max, 0)];
      }
      return getSymlogRange(min, max, custom.scaleDistribution?.log ?? 2);
    };
    return {
      min: params.min != null ? toSymlog(params.min, symlog) : (extent) => toSymlog(ends(extent)[0], symlog),
      max: params.max != null ? toSymlog(params.max, symlog) : (extent) => toSymlog(ends(extent)[1], symlog),
    };
  }
  const log = custom.scaleDistribution?.type === ScaleDistribution.Log;
  const logScale = log ? { type: 'log' as const, logBase: custom.scaleDistribution?.log ?? 2 } : {};
  if (percent === 'fixed') {
    return { min: params.min ?? 0, max: params.max ?? 1, scale: false };
  }
  if (percent === 'soft') {
    return {
      min: params.min ?? ((value) => Math.min(value.min, 0)),
      max: params.max ?? ((value) => Math.max(value.max, 1)),
    };
  }
  if (custom.axisCenteredZero && !log) {
    const extent = (value: { min: number; max: number }) => Math.max(Math.abs(value.min), Math.abs(value.max));
    // Core `UPlotScaleBuilder` makes the data extent symmetric, then applies the soft limits. So a soft
    // limit farther from zero than the data moves only its own end.
    return {
      min: params.min ?? ((value) => Math.min(-extent(value), custom.axisSoftMin ?? 0)),
      max: params.max ?? ((value) => Math.max(extent(value), custom.axisSoftMax ?? 0)),
    };
  }
  // Core `UPlotScaleBuilder` ignores soft limits on a log scale: `uPlot.rangeLog` fits the data only.
  const softMin = log ? undefined : custom.axisSoftMin;
  const softMax = log ? undefined : custom.axisSoftMax;
  const min = params.min ?? (softMin != null ? (value: { min: number }) => Math.min(value.min, softMin) : undefined);
  const max = params.max ?? (softMax != null ? (value: { max: number }) => Math.max(value.max, softMax) : undefined);
  return {
    ...logScale,
    min,
    max,
    // `scale: false` makes ECharts include zero, with nice ticks.
    ...(includeZero && !log ? { scale: false } : {}),
  };
}

/** Extra grid padding (px) needed for offset axes beyond the first on each side. */
export function getAxisGridSpacing(
  axes: Pick<CartesianYAxes, 'leftAxisCount' | 'rightAxisCount' | 'leftNameCount' | 'rightNameCount'>
): {
  left: number;
  right: number;
} {
  return {
    left: Math.max(0, axes.leftAxisCount - 1) * AXIS_OFFSET_STEP + (axes.leftNameCount ?? 0) * AXIS_NAME_SPACE,
    right: Math.max(0, axes.rightAxisCount - 1) * AXIS_OFFSET_STEP + (axes.rightNameCount ?? 0) * AXIS_NAME_SPACE,
  };
}
