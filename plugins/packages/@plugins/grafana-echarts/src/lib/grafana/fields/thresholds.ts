import { type Field, getMinMaxAndDelta, type GrafanaTheme2, sortThresholds, ThresholdsMode } from '@grafana/data';
import { GraphThresholdsStyleMode, GraphTransform } from '@grafana/schema';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { isFieldHiddenFromViz } from 'lib/grafana/fields/fieldConfig';
import { type ConfigTypedField } from 'lib/grafana/types';

// Adapts Grafana's threshold field config into a chart-agnostic model that the
// ECharts option builder (lib/echarts/options/thresholds.ts) can render, keeping
// the Grafana API isolated from ECharts. Grafana docs:
// https://grafana.com/docs/grafana/latest/panels-visualizations/configure-thresholds/

// Field typed so the cartesian panel's custom config (`thresholdsStyle`) is
// visible without asserting on Grafana's untyped `FieldConfig.custom`.
type ThresholdField = ConfigTypedField<unknown, EChartsGraphFieldConfig>;

/** A threshold step resolved to an absolute y-axis value with a theme color. */
export interface ResolvedThreshold {
  /** Absolute y value; the leading base step keeps `-Infinity`. */
  value: number;
  color: string;
}

/** Which threshold visuals to draw, derived from the field's display mode. */
export interface ThresholdDisplayFlags {
  line: boolean;
  dashed: boolean;
  area: boolean;
}

/**
 * The per-field threshold display mode (custom field config `thresholdsStyle`),
 * defaulting to `Off` when unset.
 */
export function getThresholdsStyleMode(field: ThresholdField): GraphThresholdsStyleMode {
  return field.config.custom?.thresholdsStyle?.mode ?? GraphThresholdsStyleMode.Off;
}

/**
 * Map a Grafana threshold display mode to render flags. Returns `null` when
 * nothing should be drawn: `Off`, or the schema value `series`, which core does
 * not draw.
 */
export function thresholdDisplayForMode(mode: GraphThresholdsStyleMode): ThresholdDisplayFlags | null {
  switch (mode) {
    case GraphThresholdsStyleMode.Line:
      return { line: true, dashed: false, area: false };
    case GraphThresholdsStyleMode.Dashed:
      return { line: true, dashed: true, area: false };
    case GraphThresholdsStyleMode.Area:
      return { line: false, dashed: false, area: true };
    case GraphThresholdsStyleMode.LineAndArea:
      return { line: true, dashed: false, area: true };
    case GraphThresholdsStyleMode.DashedAndArea:
      return { line: true, dashed: true, area: true };
    default:
      return null;
  }
}

/**
 * Resolve a field's threshold steps to absolute y values with theme colors.
 *
 * Percentage-mode steps are on a 0-100 scale relative to the field's [min, max]
 * range (Grafana compares `percent * 100 >= step.value`; see
 * `getActiveThresholdForValue`), so they are mapped onto that range here. The
 * leading base step (`-Infinity`) is preserved so callers can pin the lowest
 * region to the axis edge. Returns `null` when the field has no thresholds.
 *
 * The range prefers `field.state.range`, which Grafana precomputes in
 * `applyFieldOverrides`. That precomputed range already honors the standard
 * Min/Max options, the cross-field global range, and the "Field min/max" toggle
 * (`config.fieldMinMax`: per-field vs. all-field range). This matches how
 * by-value color resolves (`getScaleCalculator`); the per-field
 * `getMinMaxAndDelta` is only a fallback for when no state range is present
 * (e.g. unit tests that build bare fields).
 *
 * `percentRange` replaces that range. The cartesian panel gives the range of the y scale
 * (`getThresholdPercentRange`).
 */
export function resolveFieldThresholds(
  field: Field,
  theme: GrafanaTheme2,
  percentRange?: { min: number; delta: number }
): ResolvedThreshold[] | null {
  // Thresholds are a standard field config, so a plain `Field` suffices here.
  const thresholds = field.config.thresholds;
  if (!thresholds?.steps?.length) {
    return null;
  }

  let range: { min: number; delta: number } | undefined;
  if (thresholds.mode === ThresholdsMode.Percentage) {
    const { min, delta } = percentRange ?? field.state?.range ?? getMinMaxAndDelta(field);
    range = { min: min ?? 0, delta: delta ?? 0 };
  }

  // Grafana normally stores steps ascending, but sort defensively (on a copy, to
  // avoid mutating the field config) since the area bands assume that order.
  return sortThresholds([...thresholds.steps]).map((step) => ({
    value: resolveStepValue(step.value, range),
    color: theme.visualization.getColorByName(step.color),
  }));
}

/**
 * Map a step value to absolute; percentage steps scale onto [min, min + delta].
 * Non-finite base values (`-Infinity`, or `null` from saved JSON) pass through so
 * the builder can pin the lowest region to the axis edge.
 */
function resolveStepValue(value: number, range?: { min: number; delta: number }): number {
  if (!range || !Number.isFinite(value)) {
    return value;
  }
  return range.min + (value / 100) * range.delta;
}

/**
 * The range of the percentage steps of `field`, as core `getGradientRange`
 * (https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/config/gradientFills.ts).
 * Each end is the Min or Max option, then the soft limit, then the smallest or largest value of `scaleFields`,
 * the fields on the y scale of `field` that are not hidden from the visualization. Core reads the options
 * from the field with the steps, not from the other fields of the scale. The values are the drawn values: a
 * "Negative Y" field gives the negated values, and a "Constant" field that is not a bar (`isBar`) gives only
 * its first value. Fields with no number give 0 to 100. Undefined when the steps are not percentages.
 */
export function getThresholdPercentRange(
  field: ThresholdField,
  scaleFields: ThresholdField[],
  isBar: (scaleField: ThresholdField) => boolean = () => false
): { min: number; delta: number } | undefined {
  if (field.config.thresholds?.mode !== ThresholdsMode.Percentage) {
    return undefined;
  }
  // shortcut: the values of the fields, not the stack totals; use the drawn extents when stacked panels need it.
  let low = Infinity;
  let high = -Infinity;
  for (const scaleField of scaleFields) {
    // Core `getDataRange` reads only the shown series.
    if (isFieldHiddenFromViz(scaleField)) {
      continue;
    }
    const transform = scaleField.config.custom?.transform;
    const sign = transform === GraphTransform.NegativeY ? -1 : 1;
    const constant = transform === GraphTransform.Constant && !isBar(scaleField);
    // A "Constant" line draws its first value that is not null (see `constantValues`).
    const values = constant ? scaleField.values.filter((value) => value != null).slice(0, 1) : scaleField.values;
    for (const raw of values) {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        continue;
      }
      const value = sign * raw;
      if (value < low) {
        low = value;
      }
      if (value > high) {
        high = value;
      }
    }
  }
  const custom = field.config.custom;
  const min = field.config.min ?? custom?.axisSoftMin ?? (low <= high ? low : 0);
  const max = field.config.max ?? custom?.axisSoftMax ?? (low <= high ? high : 100);
  return { min, delta: max - min };
}

/**
 * First field whose threshold display is active (style not `Off` or the schema
 * value `series`, which core does not draw, and steps configured). Core draws the steps of the first such
 * field of each y scale, so the caller gives the fields of one scale.
 */
export function findThresholdField(fields: ThresholdField[]): ThresholdField | undefined {
  return fields.find(
    (field) =>
      thresholdDisplayForMode(getThresholdsStyleMode(field)) !== null && !!field.config.thresholds?.steps?.length
  );
}
