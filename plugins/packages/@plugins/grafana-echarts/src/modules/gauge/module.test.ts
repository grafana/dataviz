import { initPluginTranslations } from '@grafana/i18n';
import { type PanelOptions } from 'types';

jest.mock('@grafana/i18n', () => ({
  initPluginTranslations: jest.fn(),
  t: (_key: string, text: string) => text,
}));

describe('Gauge plugin module', () => {
  it('initializes translations with the webpack-selected plugin ID', async () => {
    (globalThis as typeof globalThis & { __PLUGIN_ID__?: string }).__PLUGIN_ID__ = 'grafana-echarts-app';

    await import('./module');

    expect(initPluginTranslations).toHaveBeenCalledWith('grafana-echarts-app');
  });

  // Grafana replaces the options of the panel with a handler result that is not empty. `panel.options` has the
  // options that Grafana kept for this panel type, so a return to the gauge must give them back.
  it('adds the reduction of the data and the orientation of another panel type to the options of the panel', async () => {
    const { plugin } = await import('./module');
    const reduceOptions = { values: false, calcs: ['mean'], fields: '' };
    const fieldConfig = { defaults: {}, overrides: [] };
    const options = { barWidthFactor: 1, reduceOptions: { values: false, calcs: ['max'], fields: '' } };
    const panel = { id: 1, type: 'grafana-echartsgauge-panel', options: options as PanelOptions, fieldConfig };
    const prevOptions = { reduceOptions, orientation: 'vertical', colorMode: 'none' };
    expect(plugin.onPanelTypeChanged?.(panel, 'stat', prevOptions, fieldConfig)).toEqual({
      barWidthFactor: 1,
      reduceOptions,
      orientation: 'vertical',
    });
  });
});
