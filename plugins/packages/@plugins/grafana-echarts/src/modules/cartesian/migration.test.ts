import { type PanelModel } from '@grafana/data';
import { type PanelOptions } from 'types';
import { migrateHistogramOption } from './migration';

jest.mock('@grafana/i18n', () => ({
  initPluginTranslations: jest.fn(),
  t: (key: string) => key,
}));

describe('migrateHistogramOption', () => {
  it('changes the histogram switch to the histogram series type, and removes the switch', () => {
    expect(migrateHistogramOption({ histogram: true, seriesType: 'bar', bucketSize: 10 })).toEqual({
      seriesType: 'histogram',
      bucketSize: 10,
    });
  });

  it('removes a switch that is off, and keeps the series type', () => {
    expect(migrateHistogramOption({ histogram: false, seriesType: 'bar' })).toEqual({ seriesType: 'bar' });
  });

  it('gives the same object for options with no switch', () => {
    const options = { seriesType: 'line' };
    expect(migrateHistogramOption(options)).toBe(options);
  });
});

describe('the migration handler of the cartesian module', () => {
  it('gives a saved panel with the histogram switch the histogram series type', async () => {
    (globalThis as typeof globalThis & { __PLUGIN_ID__?: string }).__PLUGIN_ID__ = 'grafana-echarts-app';
    const { plugin } = await import('./module');
    const panel = { options: { histogram: true, bucketCount: 12 } } as unknown as PanelModel<PanelOptions>;
    expect(plugin.onPanelMigration?.(panel)).toEqual({ seriesType: 'histogram', bucketCount: 12 });
  });

  it('asks for the migration of a panel with the switch, also when the plugin version did not change', async () => {
    (globalThis as typeof globalThis & { __PLUGIN_ID__?: string }).__PLUGIN_ID__ = 'grafana-echarts-app';
    const { plugin } = await import('./module');
    const withSwitch = { options: { histogram: true }, pluginVersion: '0.0.1' } as unknown as PanelModel;
    const noSwitch = { options: { seriesType: 'histogram' }, pluginVersion: '0.0.1' } as unknown as PanelModel;
    expect(plugin.shouldMigrate?.(withSwitch)).toBe(true);
    expect(plugin.shouldMigrate?.(noSwitch)).toBe(false);
    expect(plugin.shouldMigrate?.({} as PanelModel)).toBe(false);
  });
});
