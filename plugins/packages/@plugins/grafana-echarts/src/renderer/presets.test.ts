import { fixtureSpec } from 'test/rendererFixtures';
import { applyPreset, presetsOf, previewSpec } from './presets';

describe('presets of a viz spec', () => {
  it('gives the presets of the chart of the spec, and none for a chart with no presets', () => {
    expect(presetsOf(fixtureSpec('smoke-stat'))).toHaveLength(8);
    expect(presetsOf(fixtureSpec('smoke-sankey')).map((preset) => preset.name)).toEqual(['weighted-flow']);
    expect(presetsOf(fixtureSpec('prometheus-line'))).toEqual([]);
    expect(presetsOf(null)).toEqual([]);
  });

  it('sets the values of the preset at their paths, and does not change the spec', () => {
    const spec = fixtureSpec('smoke-stat') as { panel: { options?: object; fieldConfig?: object } };
    const before = JSON.stringify(spec);
    const applied = applyPreset(spec, 'wide-list') as typeof spec;
    expect(applied.panel.options).toMatchObject({ orientation: 'horizontal', textMode: 'value_and_name' });
    expect(applied.panel.fieldConfig).toMatchObject({ defaults: { color: { mode: 'fixed', fixedColor: 'blue' } } });
    expect(JSON.stringify(spec)).toBe(before);
  });

  it('gives a preview the preset, with no legend and no interaction', () => {
    const preview = previewSpec(fixtureSpec('smoke-nodeGraph'), 'circular-network') as { panel: { options: object } };
    expect(preview.panel.options).toMatchObject({
      relationsLayout: 'circular',
      isPreview: true,
      legend: { showLegend: false, placement: 'bottom' },
    });
  });

  it('gives the same spec for no preset and for an unknown preset', () => {
    const spec = fixtureSpec('smoke-stat');
    expect(applyPreset(spec, undefined)).toBe(spec);
    expect(applyPreset(spec, 'no-such-preset')).toBe(spec);
  });
});
