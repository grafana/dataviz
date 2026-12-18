// The panel change handler of the stat panel: a switch from core Stat keeps its options and overrides, and a
// switch from each other panel type keeps the reduction of the data and the orientation.
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/migration-handler-for-panels
// https://github.com/grafana/scenes/blob/main/packages/scenes/src/components/VizPanel/VizPanel.tsx
// The mapping is the Stat adapter in lib/grafana/panelChange.
import { type FieldConfigSource, type PanelModel } from '@grafana/data';
import { writeFieldConfig } from 'lib/grafana/panelChange/fieldConfigWrite';
import { isObject } from 'lib/grafana/panelChange/objects';
import { keepSingleStatOptions } from 'lib/grafana/panelChange/singleStat';
import { statAdapter } from 'lib/grafana/panelChange/stat';

/**
 * The options after a change from `prevPluginId`. Every result starts from `panel.options`, because Scenes
 * replaces the options with a result that is not empty. For core Stat, it adds the Stat options, which Grafana
 * does not keep in a type change, and it changes `panel.fieldConfig` in place, as the handler of the cartesian
 * panel (`modules/cartesian/panelChange.ts`). For each other type, it adds the reduction of the data and the
 * orientation of the previous panel, and does not change the field config that Grafana kept.
 *
 * Grafana runs the migration of core Stat when it loads the panel, so the range of an old panel with a percent
 * unit is in `prevFieldConfig`.
 */
export function statPanelChangeHandler(
  panel: PanelModel,
  prevPluginId: string,
  prevOptions: Record<string, unknown>,
  prevFieldConfig: FieldConfigSource
): Record<string, unknown> {
  if (prevPluginId !== 'stat') {
    // Scenes replaces the options with a result that is not empty, so keep the ones the panel already has.
    const options = isObject(panel.options) ? panel.options : {};
    return { ...options, ...keepSingleStatOptions(prevOptions) };
  }
  const imported = statAdapter.translate({
    type: prevPluginId,
    options: prevOptions,
    fieldConfig: { defaults: { ...prevFieldConfig.defaults }, overrides: prevFieldConfig.overrides },
  });
  writeFieldConfig(panel, imported.fieldConfig);
  return { ...(isObject(panel.options) ? panel.options : {}), ...imported.options };
}
