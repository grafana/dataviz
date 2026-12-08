import { chartOptions } from './chartOptions';

describe('histogram chart options', () => {
  // contract-rule: delivery.17. Histogram mode ignores these options, but other modes still use them.
  it.each(['custom.scaleDistribution', 'custom.axisCenteredZero', 'custom.axisSoftMin'])(
    'does not offer %s for a histogram, and keeps it for the other cartesian charts',
    (path) => {
      const generated = chartOptions();
      expect(generated.histogram.fieldConfig.map((option) => option.path)).not.toContain(path);
      for (const chart of ['timeseries', 'barchart', 'candlestick']) {
        expect(generated[chart].fieldConfig.find((option) => option.path === path)).toMatchObject({
          core: { root: 'fieldConfig', path },
        });
      }
    }
  );

  it('offers the supported histogram Axis settings without claiming core Histogram has them', () => {
    const fields = chartOptions().histogram.fieldConfig;
    for (const path of [
      'custom.axisPlacement',
      'custom.axisLabel',
      'custom.axisWidth',
      'custom.axisGridShow',
      'custom.axisColorMode',
      'custom.axisBorderShow',
      'custom.axisSoftMax',
    ]) {
      const option = fields.find((entry) => entry.path === path);
      expect(option).toBeDefined();
      expect(option).not.toHaveProperty('core');
    }
    expect(fields.find((option) => option.path === 'custom.hideFrom')).toMatchObject({
      core: { root: 'fieldConfig', path: 'custom.hideFrom' },
    });
  });
});
