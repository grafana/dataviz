// The migration of the JSON of the stat panel.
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

  // Grafana 13.3 removes the field setting `title` of Grafana 7.0 before it calls the migration.
  it('is false for a panel with only the field setting title', () => {
    const defaults: object = { title: 'Load' };
    expect(hasOldStatJson(panel({ fieldConfig: { defaults, overrides: [] } }))).toBe(false);
  });
});

// Each rule of `sharedSingleStatMigrationHandler` of core for JSON from before Grafana 7.0.
describe('the rules of core Stat for old JSON', () => {
  it('moves the `valueOptions` of 6.1 to the reduction of the data and to the field settings', () => {
    const old = panel({
      pluginVersion: '6.1',
      options: {
        orientation: 'vertical',
        valueOptions: { unit: 'short', decimals: 1, stat: 'avg' },
        minValue: 5,
        maxValue: 50,
        valueMappings: [],
        thresholds: [
          { index: 0, value: null, color: 'green' },
          { index: 1, value: 80, color: 'red' },
        ],
      },
    });
    expect(statMigrationHandler(old)).toEqual({ orientation: 'vertical', reduceOptions: { calcs: ['mean'] } });
    expect(old.fieldConfig.defaults).toMatchObject({ unit: 'short', decimals: 1, min: 5, max: 50, mappings: [] });
    expect(old.fieldConfig.defaults.thresholds).toMatchObject({
      mode: 'absolute',
      steps: [{ color: 'green' }, { value: 80, color: 'red' }],
    });
  });

  it('moves the mappings of 6.2 to the field settings', () => {
    const mappings = [{ type: 'value', options: { '1': { text: 'Up' } } }];
    const old = panel({
      pluginVersion: '6.2',
      options: { fieldOptions: { calcs: ['last'], mappings, defaults: { unit: 'short' } } },
    });
    statMigrationHandler(old);
    expect(old.fieldConfig.defaults).toEqual({ unit: 'short', mappings });
  });

  it('makes threshold steps and a fixed color from the field settings of 6.3 to 6.5, and removes `override`', () => {
    const steps = [
      { value: -Infinity, color: 'green' },
      { value: 80, color: 'red' },
    ];
    const old = panel({
      pluginVersion: '6.5',
      options: {
        fieldOptions: { calcs: ['last'], override: { decimals: 4 }, defaults: { color: 'blue', thresholds: steps } },
      },
    });
    statMigrationHandler(old);
    expect(old.fieldConfig).toEqual({
      defaults: { color: { mode: 'fixed', fixedColor: 'blue' }, thresholds: { mode: 'absolute', steps } },
      overrides: [],
    });
  });

  it('moves the `fieldOptions` of 6.6 and 6.7 to the reduction of the data and to the field config', () => {
    const override = { matcher: { id: 'byName', options: 'cpu' }, properties: [{ id: 'decimals', value: 2 }] };
    const old = panel({
      pluginVersion: '6.7.0',
      options: {
        colorMode: 'background',
        fieldOptions: { values: true, limit: 5, calcs: ['max'], defaults: { unit: 'short' }, overrides: [override] },
      },
      fieldConfig: { defaults: { decimals: 1 }, overrides: [] },
    });
    expect(statMigrationHandler(old)).toEqual({
      colorMode: 'background',
      reduceOptions: { values: true, limit: 5, calcs: ['max'] },
    });
    expect(old.fieldConfig).toEqual({ defaults: { decimals: 1, unit: 'short' }, overrides: [override] });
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
