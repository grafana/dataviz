import { type PanelModel } from '@grafana/data';
import { takeChangedFieldConfig } from 'lib/grafana/panelChange/fieldConfigWrite';
import { cartesianPanelChangeHandler } from './panelChange';

const panel = (): PanelModel => ({
  id: 1,
  type: 'grafana-echartscartesian-panel',
  options: { keep: true },
  fieldConfig: { defaults: {}, overrides: [] },
});

describe('cartesianPanelChangeHandler', () => {
  it('maps the core Time series options and overrides to the cartesian panel', () => {
    const target = panel();
    const state = target.fieldConfig;
    const options = cartesianPanelChangeHandler(
      target,
      'timeseries',
      { legend: { displayMode: 'table', placement: 'right', showLegend: true, calcs: [] } },
      {
        defaults: { unit: 'percent', custom: { drawStyle: 'bars', lineWidth: 2, fillOpacity: 30, axisLabel: 'Y' } },
        overrides: [
          { matcher: { id: 'byName', options: 'b' }, properties: [{ id: 'custom.drawStyle', value: 'line' }] },
        ],
      }
    );
    expect(options).toMatchObject({
      legend: { displayMode: 'table', placement: 'right' },
      seriesType: 'bar',
      lineWidth: 2,
      fillOpacity: 30,
      barsIncludeZero: false,
    });
    // Scenes keeps its own field config object, so the handler changes it in place.
    expect(target.fieldConfig).toBe(state);
    // The panel component applies only a write that the handler recorded.
    expect(takeChangedFieldConfig(target.fieldConfig)).toBe(true);
    expect(target.fieldConfig.defaults).toMatchObject({ unit: 'percent', custom: { axisLabel: 'Y' } });
    expect(target.fieldConfig.overrides).toEqual([
      { matcher: { id: 'byName', options: 'b' }, properties: [{ id: 'custom.seriesType', value: 'line' }] },
    ]);
  });

  it('keeps the options of a suggestion under the mapped core Time series options', () => {
    const target = panel();
    target.options = { keep: true, suggestion: 'kept', lineWidth: 99 };
    const options = cartesianPanelChangeHandler(
      target,
      'timeseries',
      { legend: { displayMode: 'table', placement: 'right', showLegend: true, calcs: [] } },
      { defaults: { custom: { drawStyle: 'bars', lineWidth: 2 } }, overrides: [] }
    );
    expect(options).toMatchObject({ keep: true, suggestion: 'kept', seriesType: 'bar', lineWidth: 2 });
  });

  it('keeps the series type of a suggestion card over the mapped core Time series series type', () => {
    const target = panel();
    target.options = { seriesType: 'bar' };
    const options = cartesianPanelChangeHandler(target, 'timeseries', {}, { defaults: {}, overrides: [] });
    expect(options).toMatchObject({ seriesType: 'bar' });
  });

  it('maps the core series type when the panel series type is the default Auto', () => {
    const target = panel();
    target.options = { seriesType: 'Auto' };
    const options = cartesianPanelChangeHandler(target, 'timeseries', {}, { defaults: {}, overrides: [] });
    expect(options).toMatchObject({ seriesType: 'line' });
  });

  it('turns on Histogram mode and keeps the core Histogram options and field settings', () => {
    const target = panel();
    const state = target.fieldConfig;
    const legend = { displayMode: 'table', placement: 'right', showLegend: true, calcs: [] };
    const tooltip = { mode: 'multi', sort: 'desc' };
    const fieldConfig = {
      defaults: {
        unit: 'ms',
        custom: { stacking: { mode: 'normal', group: 'A' }, fillOpacity: 40, lineWidth: 3, gradientMode: 'hue' },
      },
      overrides: [{ matcher: { id: 'byName', options: 'b' }, properties: [{ id: 'custom.fillOpacity', value: 10 }] }],
    };
    const options = cartesianPanelChangeHandler(
      target,
      'histogram',
      { bucketCount: 12, bucketSize: 5, bucketOffset: 2, combine: true, legend, tooltip, other: 1 },
      fieldConfig
    );
    expect(options).toEqual({
      keep: true,
      seriesType: 'histogram',
      bucketCount: 12,
      bucketSize: 5,
      bucketOffset: 2,
      combine: true,
      legend,
      tooltip,
    });
    expect(target.fieldConfig).toBe(state);
    expect(takeChangedFieldConfig(target.fieldConfig)).toBe(true);
    expect(target.fieldConfig).toEqual(fieldConfig);
  });

  it('keeps the options that Grafana cached for the cartesian panel on a change back from core Histogram', () => {
    const target = panel();
    target.options = { bucketSize: 5, barFillOpacity: 25, lineWidth: 6 };
    const options = cartesianPanelChangeHandler(
      target,
      'histogram',
      { bucketCount: 12 },
      { defaults: {}, overrides: [] }
    );
    expect(options).toEqual({
      bucketSize: 5,
      barFillOpacity: 25,
      lineWidth: 6,
      bucketCount: 12,
      seriesType: 'histogram',
    });
  });

  it('changes nothing for another panel type', () => {
    const target = panel();
    expect(cartesianPanelChangeHandler(target, 'barchart', {}, { defaults: {}, overrides: [] })).toEqual({});
    expect(target.fieldConfig).toEqual({ defaults: {}, overrides: [] });
  });
});
