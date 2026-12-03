// The migration of the JSON of the stat panel. The rules of core have their tests in
// lib/grafana/panelChange/stat.test.ts.
import { type PanelModel } from '@grafana/data';

// Fills the registries that Grafana fills before it loads a plugin. It must load before the stat module.
import 'test/standardRegistries';
import { hasOldStatJson, statMigrationHandler } from './migration';
import { plugin } from './module';

const panel = (partial: Partial<PanelModel>): PanelModel => ({
  id: 1,
  type: 'grafana-echartsstat-panel',
  options: {},
  fieldConfig: { defaults: {}, overrides: [] },
  ...partial,
});

describe('hasOldStatJson', () => {
  it.each([
    ['valueOptions', panel({ options: { valueOptions: {} } })],
    ['fieldOptions', panel({ options: { fieldOptions: {} } })],
    ['the field setting title', panel({ fieldConfig: { defaults: { title: 'Load' } as object, overrides: [] } })],
  ])('is true for a panel with %s', (_name, old) => {
    expect(hasOldStatJson(old)).toBe(true);
  });

  it('is false for a panel with the options of this Grafana', () => {
    const current = panel({
      options: { reduceOptions: { calcs: ['mean'] } },
      fieldConfig: { defaults: { unit: 'percent' }, overrides: [] },
    });
    expect(hasOldStatJson(current)).toBe(false);
  });
});

describe('statMigrationHandler', () => {
  it('applies the migration of core Stat to old JSON', () => {
    const old = panel({
      pluginVersion: '6.7.0',
      options: { colorMode: 'value', fieldOptions: { calcs: ['max'], defaults: { unit: 'percent', title: 'Load' } } },
    });
    expect(statMigrationHandler(old)).toEqual({ colorMode: 'value', reduceOptions: { calcs: ['max'] } });
    expect(old.fieldConfig.defaults).toEqual({ unit: 'percent', displayName: 'Load', min: 0, max: 100 });
  });

  it('applies each rule to old JSON with the version of this plugin', () => {
    const old = panel({ pluginVersion: '0.0.1', options: { fieldOptions: { calcs: ['max'], defaults: {} } } });
    expect(statMigrationHandler(old)).toEqual({ reduceOptions: { calcs: ['max'] } });
  });

  // The `pluginVersion` of this plugin is not a Grafana version: the percent rule of core must not apply.
  it.each([undefined, '0.0.1'])('does not change other JSON with the plugin version %s', (pluginVersion) => {
    const options = { reduceOptions: { calcs: ['mean'] } };
    const current = panel({ pluginVersion, options, fieldConfig: { defaults: { unit: 'percent' }, overrides: [] } });
    expect(statMigrationHandler(current)).toBe(options);
    expect(current.fieldConfig.defaults).toEqual({ unit: 'percent' });
  });
});

describe('the stat plugin', () => {
  // Grafana calls the migration of a panel with the version of the plugin only when `shouldMigrate` is true.
  it('asks for the migration of old JSON only', () => {
    expect(plugin.shouldMigrate?.(panel({ options: { fieldOptions: {} } }))).toBe(true);
    expect(plugin.shouldMigrate?.(panel({}))).toBe(false);
  });

  it('has the migration handler', () => {
    expect(plugin.onPanelMigration).toBe(statMigrationHandler);
  });
});
