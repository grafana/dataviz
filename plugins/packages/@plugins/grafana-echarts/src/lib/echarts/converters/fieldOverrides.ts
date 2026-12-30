import { type Field } from '@grafana/data';
import { BarAlignment, GraphGradientMode, LineInterpolation } from '@grafana/schema';
import {
  LINE_STACK_GROUP_ID,
  pointShapeOptions,
  STACK_GROUP_ID,
  XY_FILL_OPACITY_DEFAULT,
  XY_LINE_WIDTH_DEFAULT,
  XY_POINT_STROKE_WIDTH_DEFAULT,
  xyShowOptions,
} from 'editor/cartesian';
import { type CartesianSingleValueSeriesType, type PerformanceMode } from 'editor/types';
import { isCartesianSingleValueSeriesType } from 'lib/echarts/charts/narrowing';
import { type SpanNulls } from 'lib/echarts/converters/spanNulls';
import { type XYStyle } from 'lib/echarts/options/types';
import { getAxisGroupKey, getFieldConfigFromField } from 'lib/grafana/fields/fieldConfig';
import { type PanelOptions } from 'types';

/**
 * Per-field cartesian render overrides, shared by both cartesian converters
 * (time axis and category axis) so a panel mixes render types the same way
 * whichever axis its data selects. The editor registers these for the whole
 * cartesian family (see `modules/cartesian/module.tsx`), so reading them on only
 * one axis path leaves the control visible but inert.
 */

/**
 * Resolve the series type for a single value field: field override wins when cartesian.
 *
 * The `isCartesianSingleValueSeriesType` gate drops overrides the per-field
 * picker offers but no single series can render — `candlestick` / `boxplot` build
 * one series from several fields, and `Auto` means "inherit" — so those fall back
 * to `defaultType` (the panel-level series type).
 */
export function resolveFieldSeriesType<T>(field: Field, defaultType: T): T | CartesianSingleValueSeriesType {
  const seriesTypeOverride = getFieldConfigFromField(field).custom?.seriesType;
  if (seriesTypeOverride && isCartesianSingleValueSeriesType(seriesTypeOverride)) {
    return seriesTypeOverride;
  }
  return defaultType;
}

/**
 * Whether a field should stack: field override wins over the panel default.
 * Bar series stack, and line series on a time axis (`isTimeSeriesStacked`), so
 * callers gate on the resolved render type.
 */
export function resolveFieldStack(field: Field, panelStack = false): boolean {
  const override = getFieldConfigFromField(field).custom?.stackSeries;
  return override ?? panelStack;
}

/** The default stack group of core Time series (`custom.stacking.group`). */
export const DEFAULT_STACK_GROUP = 'A';

/**
 * The ECharts `stack` id of a stacked field: its draw style (bar or line), its stack group and the key of its
 * y-axis (`getAxisGroupKey`: the unit, and the Right placement), as the stack key of core `getStackingGroups`,
 * where that key is the scale key. Fields on different y-axes (`buildCartesianYAxes`) do not stack together.
 * The default group keeps the id without a group, and a field with no unit on a shared axis keeps the id
 * without a key.
 * https://echarts.apache.org/en/option.html#series-bar.stack
 */
export function getFieldStackId(field: Field, isBar: boolean): string {
  const base = isBar ? STACK_GROUP_ID : LINE_STACK_GROUP_ID;
  const config = getFieldConfigFromField(field);
  const group = config.custom?.stackGroup;
  const id = typeof group !== 'string' || group === '' || group === DEFAULT_STACK_GROUP ? base : `${base}:${group}`;
  const key = getAxisGroupKey(field);
  return key ? `${id}@${key}` : id;
}

/**
 * The "Connect null values" setting of a field (core `custom.spanNulls`, default `false`). A value
 * that is not a boolean or a finite number reads as `false`. See `spanNulls.ts`.
 */
export function resolveFieldSpanNulls(field: Field): SpanNulls {
  const spanNulls = getFieldConfigFromField(field).custom?.spanNulls;
  if (typeof spanNulls === 'boolean' || (typeof spanNulls === 'number' && Number.isFinite(spanNulls))) {
    return spanNulls;
  }
  return false;
}

/**
 * The "Line interpolation" of a field (core `custom.lineInterpolation`, default `linear`). An unknown value reads as
 * `linear`. Core: https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/time-series/#line-interpolation
 */
export function resolveFieldLineInterpolation(field: Field): LineInterpolation {
  const value = getFieldConfigFromField(field).custom?.lineInterpolation;
  return value !== undefined && Object.values(LineInterpolation).includes(value) ? value : LineInterpolation.Linear;
}

/**
 * The "Bar alignment" of a field (core `custom.barAlignment`, default `0`): `-1` is before the time, `0` is at the
 * center and `1` is after the time. An unknown value reads as `0`.
 * Core: https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/time-series/#bar-alignment
 */
export function resolveFieldBarAlignment(field: Field): BarAlignment {
  const value = getFieldConfigFromField(field).custom?.barAlignment;
  return value === BarAlignment.Before || value === BarAlignment.After ? value : BarAlignment.Center;
}

/**
 * The "Gradient mode" of a field (core `custom.gradientMode`, default `none`). An unknown value reads as `none`.
 * Core: https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/time-series/#gradient-mode
 */
export function resolveFieldGradientMode(field: Field): GraphGradientMode {
  const custom: Record<string, unknown> = { ...getFieldConfigFromField(field).custom };
  return Object.values(GraphGradientMode).find((mode) => mode === custom.gradientMode) ?? GraphGradientMode.None;
}

/**
 * The ECharts dash of a field (core `custom.lineStyle`): `undefined` for a solid line. A dash or a dot
 * without segments uses `[10, 10]`, and a dot has round ends, as core `UPlotSeriesBuilder`:
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/config/UPlotSeriesBuilder.ts
 */
export function resolveFieldLineDash(field: Field): { lineDash: number[]; lineRoundCap?: boolean } | undefined {
  const custom: Record<string, unknown> = { ...getFieldConfigFromField(field).custom };
  const lineStyle: Record<string, unknown> =
    typeof custom.lineStyle === 'object' && custom.lineStyle !== null ? { ...custom.lineStyle } : {};
  const { fill, dash } = lineStyle;
  if (fill !== 'dash' && fill !== 'dot') {
    return undefined;
  }
  const segments: unknown[] = Array.isArray(dash) ? dash : [];
  const numbers = segments.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  const lineDash = numbers.length > 0 && numbers.length === segments.length ? numbers : [10, 10];
  return { lineDash, ...(fill === 'dot' ? { lineRoundCap: true } : {}) };
}

/**
 * The panel options of one series, with the series style of its field: `custom.lineWidth`,
 * `custom.fillOpacity`, `custom.pointSize`, `custom.showPoints`, `custom.barWidthFactor` and `custom.showValues`. A
 * field value wins over the panel
 * option, as in core Time series. A field with no value keeps the panel option.
 * Core: https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/time-series/#graph-styles
 */
export function resolveFieldStyleOptions(field: Field, options: PanelOptions): PanelOptions {
  const custom: Record<string, unknown> = { ...getFieldConfigFromField(field).custom };
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
  const lineWidth = number(custom.lineWidth);
  const fillOpacity = number(custom.fillOpacity);
  const pointSize = number(custom.pointSize);
  const showPoints = SHOW_POINTS.find((mode) => mode === custom.showPoints);
  // Core `custom.barWidthFactor` is a part of the band (0 to 1). The panel "Bar width" is a percent of the band.
  const factor = number(custom.barWidthFactor);
  const barWidth = factor !== undefined && factor > 0 ? Math.min(100, factor * 100) : undefined;
  // Core "Show values" is a switch for each field. On: the labels of `always`. Off: no labels.
  const showValues = typeof custom.showValues === 'boolean' ? custom.showValues : undefined;
  if (
    lineWidth === undefined &&
    fillOpacity === undefined &&
    pointSize === undefined &&
    showPoints === undefined &&
    barWidth === undefined &&
    showValues === undefined
  ) {
    return options;
  }
  return {
    ...options,
    ...(barWidth !== undefined ? { barWidth } : {}),
    ...(showValues !== undefined ? { showValues: showValues ? ('always' as const) : ('never' as const) } : {}),
    ...(lineWidth !== undefined ? { lineWidth } : {}),
    // Core Time series has one Fill opacity for lines and bars.
    ...(fillOpacity !== undefined ? { fillOpacity, barFillOpacity: fillOpacity } : {}),
    ...(pointSize !== undefined ? { pointSize } : {}),
    ...(showPoints !== undefined ? { performance: { ...options.performance, showPoints } } : {}),
  };
}

/** The core `showPoints` values (`VisibilityMode`). They are the same as the panel `performance.showPoints`. */
const SHOW_POINTS: PerformanceMode[] = ['auto', 'always', 'never'];

/**
 * The core XY chart style of a scatter on a number x axis. A value that is not set or not valid reads as the core
 * default. The panel Line width and Fill opacity are for other series types, so this style does not read them.
 * Core: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/xychart/config.ts
 */
export function resolveFieldXYStyle(field: Field): XYStyle {
  const custom: Record<string, unknown> = { ...getFieldConfigFromField(field).custom };
  const number = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return {
    show: xyShowOptions.find(({ value }) => value === custom.show)?.value ?? 'points',
    pointShape: pointShapeOptions.find(({ value }) => value === custom.pointShape)?.value ?? 'circle',
    pointStrokeWidth: number(custom.pointStrokeWidth, XY_POINT_STROKE_WIDTH_DEFAULT),
    fillOpacity: number(custom.fillOpacity, XY_FILL_OPACITY_DEFAULT),
    lineWidth: number(custom.lineWidth, XY_LINE_WIDTH_DEFAULT),
  };
}
