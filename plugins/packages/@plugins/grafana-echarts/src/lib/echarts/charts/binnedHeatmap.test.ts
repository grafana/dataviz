import { createTheme } from '@grafana/data';
import { LegendDisplayMode, type VizLegendOptions } from '@grafana/schema';
import { seriesTypePath } from 'editor/constants';
import { frameToBinnedHeatmap } from 'lib/echarts/converters/binnedHeatmap';
import { buildPanelChartOption, buildPanelSyncedTooltip } from 'lib/echarts/options/panelOption';
import { leRowsFrame } from 'test/heatmapCanvas';
import { defaultTimeRange } from 'test/panel';
import { type PanelOptions } from 'types';
import { type ChartContext } from './types';

// The real converter, with a count of the calls.
jest.mock('lib/echarts/converters/binnedHeatmap', () => {
  const actual = jest.requireActual('lib/echarts/converters/binnedHeatmap');
  return { ...actual, frameToBinnedHeatmap: jest.fn(actual.frameToBinnedHeatmap) };
});

const legend: VizLegendOptions = {
  showLegend: true,
  displayMode: LegendDisplayMode.List,
  placement: 'bottom',
  calcs: [],
};

describe('binned heatmap synced tooltip', () => {
  it('converts the frames one time for the chart and its synced tooltips', () => {
    const ctx: ChartContext = {
      frames: [leRowsFrame],
      theme: createTheme(),
      timeZone: 'utc',
      timeRange: defaultTimeRange,
      options: {
        [seriesTypePath]: 'heatmap',
        legend,
      } as PanelOptions,
      seriesType: 'heatmap',
      formatValue: (value) => ({ text: String(value) }),
      replaceVariables: (value) => value,
      fieldConfig: { defaults: {}, overrides: [] },
    };
    const [, second, third] = leRowsFrame.fields[0].values;

    buildPanelChartOption(ctx, { isGrafanaLegend: true, plotWidth: 400, plotHeight: 300 });
    const syncedTooltip = buildPanelSyncedTooltip(ctx);

    expect(syncedTooltip?.(second)?.rows).toHaveLength(3);
    expect(syncedTooltip?.(third)?.rows).toHaveLength(3);
    expect(frameToBinnedHeatmap).toHaveBeenCalledTimes(1);
  });
});
