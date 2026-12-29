import { FieldType, toDataFrame } from '@grafana/data';
import { GraphGradientMode } from '@grafana/schema';
import { resolveFieldGradientMode, resolveFieldStyleOptions } from 'lib/echarts/converters/fieldOverrides';
import { type PanelOptions } from 'types';

const field = (custom: Record<string, unknown>) =>
  toDataFrame({ fields: [{ name: 'a', type: FieldType.number, values: [1], config: { custom } }] }).fields[0];

const options = {
  lineWidth: 1,
  fillOpacity: 0,
  pointSize: 5,
  performance: { showPoints: 'auto', downsampling: true },
} as PanelOptions;

describe('resolveFieldStyleOptions', () => {
  it('keeps the panel options when the field has no style', () => {
    expect(resolveFieldStyleOptions(field({}), options)).toBe(options);
  });

  it('gives the field values precedence over the panel options', () => {
    expect(
      resolveFieldStyleOptions(field({ lineWidth: 4, fillOpacity: 30, pointSize: 12, showPoints: 'never' }), options)
    ).toEqual({
      lineWidth: 4,
      fillOpacity: 30,
      barFillOpacity: 30,
      pointSize: 12,
      performance: { showPoints: 'never', downsampling: true },
    });
  });

  it('changes the bar width factor of the field into the bar width percent', () => {
    expect(resolveFieldStyleOptions(field({ barWidthFactor: 0.25 }), { ...options, barWidth: 60 }).barWidth).toBe(25);
    expect(resolveFieldStyleOptions(field({ barWidthFactor: 0 }), options)).toBe(options);
  });

  it.each([
    [true, 'always'],
    [false, 'never'],
  ])('reads the core switch custom.showValues %s as %s', (showValues, expected) => {
    expect(resolveFieldStyleOptions(field({ showValues }), { ...options, showValues: 'auto' }).showValues).toBe(
      expected
    );
  });

  it('keeps the panel "Show values" for a field value that is not a boolean', () => {
    expect(resolveFieldStyleOptions(field({ showValues: 'always' }), options)).toBe(options);
  });

  it('ignores a value that is not valid', () => {
    expect(resolveFieldStyleOptions(field({ lineWidth: 'x', showPoints: 'sometimes' }), options)).toBe(options);
  });
});

describe('resolveFieldGradientMode', () => {
  it.each(Object.values(GraphGradientMode))('reads the core mode %s', (gradientMode) => {
    expect(resolveFieldGradientMode(field({ gradientMode }))).toBe(gradientMode);
  });

  it('reads a field with no mode, or with a mode that is not valid, as None', () => {
    expect(resolveFieldGradientMode(field({}))).toBe(GraphGradientMode.None);
    expect(resolveFieldGradientMode(field({ gradientMode: 'rainbow' }))).toBe(GraphGradientMode.None);
  });
});
