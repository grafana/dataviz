// The props of the panel for a viz spec, made as Grafana makes them for a panel JSON (`spec.10`).
import {
  applyFieldOverrides,
  getThemeById,
  EventBusSrv,
  getPanelOptionsWithDefaults,
  type GrafanaTheme2,
  type PanelProps,
} from '@grafana/data';
import { type Notice } from '@grafana/viz-contract/renderer-api';
import { type Adapter } from './adapter';
import { withoutCallOuts } from './callOuts';
import { toSpecData } from './toPanelData';
import { type VizSpec } from './vizSpec';

const themes = new Map<VizSpec['theme'], GrafanaTheme2>();

/**
 * The Grafana theme of `spec.theme` (`renderer.11`).
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/themes/createTheme.ts
 */
export function themeOf(mode: VizSpec['theme']): GrafanaTheme2 {
  let theme = themes.get(mode);
  if (!theme) {
    const base = getThemeById(`visual_refresh_${mode}`);
    theme = { ...base, flags: { ...base.flags, visualDesignRefresh: true } };
    themes.set(mode, theme);
  }
  return theme;
}

const identity = (value: string) => value;
const noop = () => {};

/** The props of the panel with no size. The size comes from `el` when the Renderer draws. */
export type SpecPanelProps = Omit<PanelProps, 'width' | 'height'>;

/**
 * The options and field config get the defaults of the plugin, as in Grafana (`getPanelOptionsWithDefaults`).
 * Then the field overrides are applied to the frames, as `VizPanel.applyFieldConfig` does in Grafana.
 * The panel gets no ad-hoc filter handler. `toSpecData` removes links and actions from the spec and frames. Only the
 * Renderer can add Ask in chat (`renderer.12`).
 * The Renderer supplies the handler for time range changes when it draws the panel (`renderer.74`).
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/panel/getPanelOptionsWithDefaults.ts
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/field/fieldOverrides.ts
 */
export const toPanelProps = (spec: VizSpec, adapter: Adapter): SpecPanelProps => preparePanel(spec, adapter).props;

/**
 * `toPanelProps`, and the notices of the adapter. `Adapter.prepare` runs between the defaults of the plugin and the
 * field overrides. `session` and `redraw` are for the interaction state of the adapter (`PrepareInput`).
 */
export function preparePanel(
  spec: VizSpec,
  adapter: Adapter,
  session: object = {},
  redraw: () => void = noop
): { props: SpecPanelProps; notices: Notice[] } {
  const theme = themeOf(spec.theme);
  const defaults = getPanelOptionsWithDefaults({
    plugin: adapter.plugin,
    currentOptions: spec.panel.options,
    currentFieldConfig: withoutCallOuts(spec.panel.fieldConfig),
    isAfterPluginChange: false,
  });
  const data = toSpecData(spec, adapter);
  const prepared = adapter.prepare?.({ spec, ...defaults, series: data.series, session, redraw }) ?? {};
  const fieldConfig = prepared.fieldConfig ?? defaults.fieldConfig;
  const series = applyFieldOverrides({
    data: prepared.series ?? data.series,
    fieldConfig,
    fieldConfigRegistry: adapter.plugin.fieldConfigRegistry,
    replaceVariables: identity,
    theme,
    timeZone: spec.timeZone,
  });
  const props: SpecPanelProps = {
    id: 1,
    title: '',
    data: { ...data, series },
    timeRange: data.timeRange,
    timeZone: spec.timeZone,
    options: prepared.options ?? defaults.options,
    fieldConfig,
    transparent: false,
    renderCounter: 0,
    eventBus: new EventBusSrv(),
    replaceVariables: identity,
    onOptionsChange: noop,
    onFieldConfigChange: prepared.onFieldConfigChange ?? noop,
    onChangeTimeRange: noop,
  };
  return { props, notices: prepared.notices ?? [] };
}
