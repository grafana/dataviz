// The adapter of the core Stat panel: it changes Stat settings into the settings of the ECharts stat panel.
// Core panel: https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/stat/
// Core options: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/stat/panelcfg.cue
import type { FieldConfigSource, MatcherConfig, PanelModel } from '@grafana/data';

import capabilityFile from './capabilities/stat.json';
import { toCapability } from './capabilityFile';
import { isObject, pick } from './objects';
import { migrateSingleStat } from './singleStat';
import type { CoreOverride, CorePanel, ImportAdapter } from './types';

const TARGET = 'grafana-echartsstat-panel';

/** The options of core Stat. The stat panel has each of them with the same path and the same values. */
const OPTION_KEYS = [
  'reduceOptions',
  'orientation',
  'textMode',
  'wideLayout',
  'colorMode',
  'graphMode',
  'justifyMode',
  'showPercentChange',
  'percentChangeColorMode',
  'text',
];

/** The standard field options: the stat panel keeps all of them (`STAT_FIELD_OPTIONS`). Core Stat has no `custom`. */
const STANDARD_KEYS = [
  'color',
  'decimals',
  'displayName',
  'fieldMinMax',
  'filterable',
  'links',
  'mappings',
  'max',
  'min',
  'noValue',
  'thresholds',
  'unit',
];

/** The status of each Stat setting, from capabilities/stat.json. */
export const statCapability = toCapability(capabilityFile);

/** A field matcher: https://grafana.com/docs/grafana/latest/panels-visualizations/configure-overrides/ */
const isMatcher = (value: unknown): value is MatcherConfig => isObject(value) && typeof value.id === 'string';

/** The overrides with the standard properties. An override with no such property is left out. */
const translateOverrides = (overrides: CoreOverride[]): FieldConfigSource['overrides'] =>
  overrides.flatMap((override) => {
    const properties = (override.properties ?? [])
      .filter((property) => STANDARD_KEYS.includes(property.id))
      .map((property) => ({ id: property.id, value: structuredClone(property.value) }));
    return isMatcher(override.matcher) && properties.length > 0
      ? [{ matcher: structuredClone(override.matcher), properties }]
      : [];
  });

/**
 * Makes the stat panel from a core Stat panel. It does not change `panel`.
 *
 * It applies the migration of core Stat first, for JSON that Grafana did not load. The migration reads the
 * `pluginVersion` of the panel, and reads a panel with none as 6.1. It moves `valueOptions` and `fieldOptions`
 * (before Grafana 7.0) to `reduceOptions` and the field config, moves `title` (before 7.1) to `displayName`, and
 * gives a field with a percent unit the range of its unit (before 8.0).
 * The migration is `migrateSingleStat` (`singleStat.ts`).
 */
const translate = (panel: CorePanel) => {
  const defaults = isObject(panel.fieldConfig?.defaults) ? panel.fieldConfig.defaults : {};
  const overrides = Array.isArray(panel.fieldConfig?.overrides) ? panel.fieldConfig.overrides : [];
  // The migration of core changes its panel, so it gets a copy.
  const model: PanelModel<unknown> = {
    id: 0,
    type: panel.type,
    pluginVersion: typeof panel.pluginVersion === 'string' ? panel.pluginVersion : undefined,
    options: structuredClone(isObject(panel.options) ? panel.options : {}),
    fieldConfig: { defaults: structuredClone(defaults), overrides: translateOverrides(overrides) },
  };
  const options = migrateSingleStat(model);

  return {
    type: TARGET,
    options: pick(options, OPTION_KEYS),
    fieldConfig: {
      defaults: pick({ ...model.fieldConfig.defaults }, STANDARD_KEYS),
      // The migration adds the overrides of `fieldOptions`.
      overrides: translateOverrides(model.fieldConfig.overrides),
    },
  };
};

export const statAdapter: ImportAdapter = { capability: statCapability, translate };
