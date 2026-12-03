// The rules of core for a single-value panel (stat, gauge): the migration of old JSON, and the options that the
// panel keeps in a change from each other panel type.
// Core: `sharedSingleStatMigrationHandler` and `sharedSingleStatPanelChangedHandler` in
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/SingleStatShared/SingleStatBaseOptions.ts
import type { PanelModel } from '@grafana/data';
import { type SingleStatBaseOptions, sharedSingleStatMigrationHandler } from '@grafana/ui';

import { isObject } from './objects';

/** The migration of core reads each option as JSON, so a panel with an options object is sufficient. */
const hasOptions = (panel: PanelModel<unknown>): panel is PanelModel<SingleStatBaseOptions> => isObject(panel.options);

/**
 * The options of a single-value panel after the migration of core for the `pluginVersion` of `panel`. Core reads
 * a panel with no `pluginVersion` as 6.1. The migration changes `panel.options` and `panel.fieldConfig`.
 * Core: `sharedSingleStatMigrationHandler` in the file above.
 */
export const migrateSingleStat = (panel: PanelModel<unknown>): Record<string, unknown> =>
  hasOptions(panel) ? { ...sharedSingleStatMigrationHandler(panel) } : {};

/** The options of `SingleStatBaseOptions` that core keeps: the reduction of the data, and the orientation. */
const KEPT_OPTION_KEYS = ['reduceOptions', 'orientation'];

/**
 * A copy of each kept option that the options of the previous panel have. The result is empty when they have
 * none. Core Gauge and core Bar gauge have the two options, with the same values as the single-value panels.
 * Core has more rules for the Angular Singlestat and Graph panels, which Grafana does not have now: this
 * function does not have them.
 */
export function keepSingleStatOptions(prevOptions: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    KEPT_OPTION_KEYS.filter((key) => prevOptions[key] !== undefined).map((key) => [
      key,
      structuredClone(prevOptions[key]),
    ])
  );
}
