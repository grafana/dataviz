// The migration of the JSON of the stat panel: JSON of core Stat from before Grafana 7.1 with the type of this
// panel gets the migration of core Stat. This panel has the option names of core Stat, so the result is its JSON.
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/migration-handler-for-panels
import { type PanelModel } from '@grafana/data';
import { isObject } from 'lib/grafana/panelChange/objects';
import { migrateSingleStat } from 'lib/grafana/panelChange/singleStat';
import { type PanelOptions } from 'types';

/**
 * True for a panel with a setting that only JSON from before Grafana 7.1 has: `options.valueOptions`,
 * `options.fieldOptions`, or the field setting `title`. Grafana calls the migration for such a panel also when
 * its `pluginVersion` is the version of this plugin.
 */
export const hasOldStatJson = (panel: PanelModel<unknown>): boolean =>
  (isObject(panel.options) && ('valueOptions' in panel.options || 'fieldOptions' in panel.options)) ||
  'title' in panel.fieldConfig.defaults;

/**
 * The options of the panel. Old JSON gets each rule of core Stat for its `pluginVersion`, which changes
 * `panel.fieldConfig` also. Other JSON does not change: the `pluginVersion` of a panel that this plugin saved is
 * not a Grafana version, so the rules of core for a version do not apply to it.
 * The rules are in `migrateSingleStat` (`lib/grafana/panelChange/singleStat.ts`).
 */
export const statMigrationHandler = (panel: PanelModel<PanelOptions>): Partial<PanelOptions> =>
  hasOldStatJson(panel) ? migrateSingleStat(panel) : panel.options;
