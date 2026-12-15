import { FieldConfigEditorBuilder, type StandardEditorContext } from '@grafana/data';
import { ScaleDistribution } from '@grafana/schema';
import { commonOptionsBuilder } from '@grafana/ui';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { fillStandardRegistries } from 'lib/grafana/registries/standardRegistries';
import { hideUnreadFieldConfigInHistogram } from './histogram';

// The Axis options in the histogram mode (#411). Grafana 13.3 and later give the panel options in the context.
// The option builders look up their editors in the standard registry. Outside Grafana it is empty.
fillStandardRegistries();
const builder = new FieldConfigEditorBuilder<EChartsGraphFieldConfig>();
commonOptionsBuilder.addAxisConfig(builder, {});
hideUnreadFieldConfigInHistogram(builder);

const context = (options: object) => ({ options, data: [] }) as StandardEditorContext<unknown>;
const item = (id: string) => builder.getItems().find((entry) => entry.id === id)!;
const shown = (id: string, options?: object, config: EChartsGraphFieldConfig = {}) =>
  item(id).showIf?.(config, [], [], options && context(options)) ?? true;

describe('hideUnreadFieldConfigInHistogram', () => {
  it.each(['scaleDistribution', 'axisCenteredZero', 'axisSoftMin'])('hides %s in the histogram mode', (id) => {
    expect(shown(id, { seriesType: 'histogram' })).toBe(false);
    expect(item(id).showIfOverride?.(context({ seriesType: 'histogram' }))).toBe(false);
  });

  it.each(['scaleDistribution', 'axisCenteredZero', 'axisSoftMin'])(
    'shows %s in the other modes, and with no context',
    (id) => {
      expect(shown(id, { seriesType: 'bar' })).toBe(true);
      expect(shown(id)).toBe(true);
      expect(item(id).showIfOverride?.(context({}))).toBe(true);
    }
  );

  it('keeps the core condition of Centered zero: hidden on a log scale', () => {
    const log = { scaleDistribution: { type: ScaleDistribution.Log } };
    expect(shown('axisCenteredZero', { seriesType: 'bar' }, log)).toBe(false);
  });

  it.each([
    'axisPlacement',
    'axisLabel',
    'axisWidth',
    'axisGridShow',
    'axisColorMode',
    'axisBorderShow',
    'axisSoftMax',
  ])('shows %s in the histogram mode', (id) => expect(shown(id, { seriesType: 'histogram' })).toBe(true));
});
