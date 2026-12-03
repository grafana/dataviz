// The panel change handler of the stat panel: a switch from core Stat keeps its options and overrides, and a
// switch from each other panel type keeps the reduction of the data and the orientation.
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/migration-handler-for-panels
// The mapping is the Stat adapter in lib/grafana/panelChange.
import { type FieldConfigSource, type PanelModel } from '@grafana/data';
import { writeFieldConfig } from 'lib/grafana/panelChange/fieldConfigWrite';
import { keepSingleStatOptions } from 'lib/grafana/panelChange/singleStat';
import { statAdapter } from 'lib/grafana/panelChange/stat';

/**
 * The options after a change from `prevPluginId`. For core Stat, it gives the Stat options, which Grafana does
 * not keep in a type change, and it changes `panel.fieldConfig` in place, as the handler of the cartesian panel
 * (`modules/cartesian/panelChange.ts`). For each other type, it gives the reduction of the data and the
 * orientation of the previous panel, as core Stat, and does not change the field config that Grafana kept.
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
    // Scenes keeps the options for an empty result.
    return keepSingleStatOptions(prevOptions);
  }
  const imported = statAdapter.translate({
    type: prevPluginId,
    options: prevOptions,
    fieldConfig: { defaults: { ...prevFieldConfig.defaults }, overrides: prevFieldConfig.overrides },
  });
  writeFieldConfig(panel, imported.fieldConfig);
  return imported.options;
}
