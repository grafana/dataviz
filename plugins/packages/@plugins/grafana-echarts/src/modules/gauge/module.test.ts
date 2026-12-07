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

  it('keeps the reduction of the data and the orientation in a change from another panel type', async () => {
    const { plugin } = await import('./module');
    const reduceOptions = { values: false, calcs: ['mean'], fields: '' };
    const fieldConfig = { defaults: {}, overrides: [] };
    const panel = { id: 1, type: 'grafana-echartsgauge-panel', options: {} as PanelOptions, fieldConfig };
    const prevOptions = { reduceOptions, orientation: 'vertical', colorMode: 'none' };
    expect(plugin.onPanelTypeChanged?.(panel, 'stat', prevOptions, fieldConfig)).toEqual({
      reduceOptions,
      orientation: 'vertical',
    });
  });
});
