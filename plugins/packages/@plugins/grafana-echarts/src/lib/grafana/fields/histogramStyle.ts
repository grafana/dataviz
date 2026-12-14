import { type Field } from '@grafana/data';
import { GraphGradientMode, type GraphFieldConfig, StackingMode } from '@grafana/schema';
import { CARTESIAN_BAR_BORDER_WIDTH_DEFAULT, CARTESIAN_BAR_FILL_OPACITY_DEFAULT } from 'editor/cartesian';
import { type PanelOptions } from 'types';

// The field settings of the core Histogram panel: `custom.stacking`, `custom.fillOpacity`, `custom.lineWidth` and
// `custom.gradientMode`. Core reads them from each count field, so an override changes one field.
// Core source: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/histogram/Histogram.tsx
// Field config types: https://grafana.com/developers/plugin-tools/reference/panel-options

/** The group name of a field with no `custom.stacking.group`, as core `defaultHistogramConfig`. */
const DEFAULT_STACKING_GROUP = 'A';

/**
 * The value of each Axis field setting that histogram mode does not apply to its count axis: Scale, Centered
 * zero and Soft min. The editor hides these Axis options (`hideAxisConfigInHistogram`), the count axis field
 * clears them (`getCountAxisField`), and `chartOptions` lists no Axis option that the editor hides.
 */
export const HISTOGRAM_COUNT_AXIS_OMITTED = {
  scaleDistribution: undefined,
  axisCenteredZero: false,
  axisSoftMin: undefined,
} as const;

/** The style of the bars of one count field. */
export interface HistogramFieldStyle {
  stacking: StackingMode;
  /** The name of the stacking group. */
  group: string;
  /** 0 to 100. */
  fillOpacity: number;
  /** px. */
  lineWidth: number;
  gradientMode: GraphGradientMode;
}

/** The fields of one stacking group, as indexes into the count fields. */
export interface HistogramStackingGroup {
  mode: StackingMode.Normal | StackingMode.Percent;
  fields: number[];
}

/**
 * The style of each count field. A field setting wins. With no field setting, the panel options `stacking` and
 * `barFillOpacity` apply, and then the core defaults. The line width has no panel option: the editor hides the
 * panel Line width for a histogram, so a field with no Line width gets the core default.
 */
export function getHistogramFieldStyles(counts: Field[], options: PanelOptions): HistogramFieldStyle[] {
  return counts.map((field) => {
    const custom = customOf(field);
    return {
      stacking: custom.stacking?.mode ?? options.stacking ?? StackingMode.None,
      group: custom.stacking?.group || DEFAULT_STACKING_GROUP,
      fillOpacity: finite(custom.fillOpacity) ?? finite(options.barFillOpacity) ?? CARTESIAN_BAR_FILL_OPACITY_DEFAULT,
      lineWidth: finite(custom.lineWidth) ?? CARTESIAN_BAR_BORDER_WIDTH_DEFAULT,
      gradientMode: custom.gradientMode ?? GraphGradientMode.None,
    };
  });
}

/**
 * The stacking groups of the count fields, as core `getStackingGroups`. Fields stack together when they have the
 * same stacking mode, the same group name and the same scale key. A field that is hidden, or that does not
 * stack, is in no group. Counts are never negative, so all groups stack up.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/utils.ts
 */
export function getHistogramStackingGroups(
  counts: Field[],
  styles: HistogramFieldStyle[],
  hidden: (index: number) => boolean
): HistogramStackingGroup[] {
  const groups = new Map<string, HistogramStackingGroup>();
  counts.forEach((field, i) => {
    const { stacking: mode, group } = styles[i];
    if (hidden(i) || (mode !== StackingMode.Normal && mode !== StackingMode.Percent)) {
      return;
    }
    const key = `${mode}|${group}|${buildScaleKey(field)}`;
    const found = groups.get(key) ?? { mode, fields: [] };
    found.fields.push(i);
    groups.set(key, found);
  });
  return [...groups.values()];
}

/**
 * The scale part of the stacking key: unit, min and max, and field type. All series share one count axis, so
 * per-series axis settings (soft min and max, placement, label and scale distribution) cannot make two scales and
 * must not split the stack.
 */
function buildScaleKey(field: Field): string {
  const { config, type } = field;
  const na = 'na';
  return [config.unit ?? '__fixed', `${config.min ?? na}-${config.max ?? na}`, type].join('/');
}

/** `field.config.custom`, which `@grafana/data` types as `any`. */
function customOf(field: Field): GraphFieldConfig {
  const custom: unknown = field.config.custom;
  return isObject(custom) ? custom : {};
}

function isObject(value: unknown): value is GraphFieldConfig {
  return typeof value === 'object' && value !== null;
}

/** The value when it is a finite number. */
function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
