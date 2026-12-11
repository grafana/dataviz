import { fixtureSpec } from 'test/rendererFixtures';
import { migrateHistogramOption } from './histogramOption';
import { parseSpec } from '../../parseSpec';
import { preparePanel } from '../../toPanelProps';
import { ECHARTS_ADAPTERS } from './index';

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

describe('preparePanel', () => {
  // The Source writes the options of the chart row into the viz spec (`tool.41` of the contract).
  it('gives a histogram chart of the contract the histogram series type', () => {
    const parsed = parseSpec(fixtureSpec('smoke-histogram'));
    if (!parsed.ok) {
      throw new Error(parsed.error.message);
    }
    expect(parsed.spec.panel.options).toMatchObject({ histogram: true });
    const { options } = preparePanel(parsed.spec, ECHARTS_ADAPTERS[parsed.spec.panel.type]).props;
    expect(options).toMatchObject({ seriesType: 'histogram' });
    expect(options).not.toHaveProperty('histogram');
  });
});
