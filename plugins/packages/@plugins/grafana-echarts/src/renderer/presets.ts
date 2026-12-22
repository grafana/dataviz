// Spike for #751: the presets of the chart of a viz spec, and a viz spec with the values of a preset.
// shortcut: the pick lives only in the Renderer, so a save and a new tool call do not keep it. The contract needs
// a rule for the Renderer to tell the App the pick (#751).
import chartTypes from '@grafana/viz-contract/registry/chart-types.json';
import { type ChartPreset } from './chartOptions';
import chartOptionLists from './chartOptions.json';
import { isObject } from './parseSpec';

/** The presets of `chart-options.json` for the chart of `spec` (`delivery.39`). A spec with no panel has none. */
export function presetsOf(spec: unknown): ChartPreset[] {
  const panel = isObject(spec) && isObject(spec.panel) ? spec.panel : undefined;
  if (!panel) {
    return [];
  }
  const options = isObject(panel.options) ? panel.options : {};
  // The chart row of the panel: the row of the panel type whose options the spec has, else the first row.
  const rows = chartTypes.charts.filter((row) => row.panel === panel.type);
  const row =
    rows.find((item) => Object.entries(item.options).every(([key, value]) => options[key] === value)) ?? rows[0];
  const lists = Object.entries(chartOptionLists).find(([name]) => name === row?.name)?.[1];
  return lists && 'presets' in lists ? lists.presets : [];
}

/** A copy of `object` with `value` at `path`, for example `legend.placement`. */
function withValue(object: unknown, [key, ...rest]: string[], value: unknown): Record<string, unknown> {
  const base = isObject(object) ? object : {};
  return { ...base, [key]: rest.length > 0 ? withValue(base[key], rest, value) : value };
}

/**
 * `spec` with the values of the preset `name`. A value of the preset replaces the value of the viz spec, because
 * the pick of the user is later than the options of the model. With no such preset, the result is `spec`.
 */
export function applyPreset(spec: unknown, name: string | undefined): unknown {
  const preset = presetsOf(spec).find((item) => item.name === name);
  if (!preset || !isObject(spec)) {
    return spec;
  }
  let panel = spec.panel;
  for (const [path, value] of Object.entries(preset.options ?? {})) {
    panel = withValue(panel, ['options', ...path.split('.')], value);
  }
  for (const [path, value] of Object.entries(preset.fieldConfig ?? {})) {
    panel = withValue(panel, ['fieldConfig', 'defaults', ...path.split('.')], value);
  }
  return { ...spec, panel };
}

/** `threshold-value` as `Threshold value`. */
export const presetLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replaceAll('-', ' ');

/**
 * `spec` with the preset `name`, for a small preview: no interaction and no legend, as the preset cards of Grafana
 * (`lib/echarts/charts/suggestionCards.ts`).
 * shortcut: a preview draws each series and each row, give it the limits of `previewCardOptions` when a preview
 * of a large viz spec is slow.
 */
export function previewSpec(spec: unknown, name: string): unknown {
  const applied = applyPreset(spec, name);
  if (!isObject(applied)) {
    return applied;
  }
  const preview = withValue(applied.panel, ['options', 'isPreview'], true);
  return { ...applied, panel: withValue(preview, ['options', 'legend', 'showLegend'], false) };
}
