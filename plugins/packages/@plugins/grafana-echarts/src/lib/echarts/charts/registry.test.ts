import { hierarchySeriesTypes } from 'editor/constants';
import {
  cartesianChartModule,
  gaugeChartModule,
  heatmapChartModule,
  hierarchyChartModule,
  multivariateChartModule,
  partToWholeChartModule,
  pieChartModule,
  relationsChartModule,
  resolveChartModule,
  statChartModule,
  streamChartModule,
  supportedChartSeriesTypes,
  timelineChartModule,
} from 'lib/echarts/charts/registry';

describe('resolveChartModule', () => {
  it('routes the heatmap family (composite panel) to the heatmap module', () => {
    expect(resolveChartModule('heatmap')).toBe(heatmapChartModule);
  });

  it('routes cartesian types (single- and multi-value) to the cartesian module', () => {
    // Panel identity fixes the family; the module picks the build path from the type.
    expect(resolveChartModule('line')).toBe(cartesianChartModule);
    expect(resolveChartModule('bar')).toBe(cartesianChartModule);
    expect(resolveChartModule('candlestick')).toBe(cartesianChartModule);
    expect(resolveChartModule('boxplot')).toBe(cartesianChartModule);
  });

  it('routes pie to its module and both multivariate types to the multivariate module', () => {
    expect(resolveChartModule('pie')).toBe(pieChartModule);
    // Radar and parallel share the (renamed) multivariate module; the module
    // picks the coordinate system from the type.
    expect(resolveChartModule('radar')).toBe(multivariateChartModule);
    expect(resolveChartModule('parallel')).toBe(multivariateChartModule);
  });

  it('routes the part-to-whole family (pie + funnel) to the shared module', () => {
    // Pie and funnel share one module (the module picks the variant from the type);
    // `partToWholeChartModule` is the family alias of `pieChartModule`.
    expect(resolveChartModule('funnel')).toBe(partToWholeChartModule);
    expect(resolveChartModule('pie')).toBe(partToWholeChartModule);
  });

  it('routes all three relations types to the shared module', () => {
    // Graph, sankey and chord share one module (the module picks the variant from the
    // type), since all three ECharts series read the identical node/link input.
    expect(resolveChartModule('graph')).toBe(relationsChartModule);
    expect(resolveChartModule('sankey')).toBe(relationsChartModule);
    expect(resolveChartModule('chord')).toBe(relationsChartModule);
  });

  it('routes the hierarchy types to the shared module', () => {
    expect(hierarchySeriesTypes.map(resolveChartModule)).toEqual(hierarchySeriesTypes.map(() => hierarchyChartModule));
  });

  it('routes themeRiver to the stream module', () => {
    expect(resolveChartModule('themeRiver')).toBe(streamChartModule);
  });

  it('routes custom to the timeline module', () => {
    expect(resolveChartModule('custom')).toBe(timelineChartModule);
  });

  it('routes stat to the stat module', () => {
    expect(resolveChartModule('stat')).toBe(statChartModule);
  });

  it('routes gauge to the gauge module', () => {
    expect(resolveChartModule('gauge')).toBe(gaugeChartModule);
  });

  it('throws for unsupported concrete types', () => {
    // `lines` is a deliberate deferral, not an oversight: it needs coordinate-pair
    // polylines, which no Grafana frame carries. See #29.
    expect(() => resolveChartModule('lines')).toThrow();
  });

  it('lists all supported series types', () => {
    expect(supportedChartSeriesTypes).toEqual(
      expect.arrayContaining([
        'line',
        'bar',
        'scatter',
        'effectScatter',
        'heatmap',
        'pie',
        'funnel',
        'radar',
        'parallel',
        'graph',
        'themeRiver',
        'custom',
        'stat',
      ])
    );
  });
});
