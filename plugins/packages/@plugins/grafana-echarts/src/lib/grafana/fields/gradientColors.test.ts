import {
  createTheme,
  type Field,
  FieldColorModeId,
  type FieldConfig,
  FieldType,
  type ThresholdsConfig,
  ThresholdsMode,
} from '@grafana/data';
import { GraphGradientMode, ScaleDistribution } from '@grafana/schema';
import { getHueGradientStops, getOpacityGradientStops, getSchemeGradient } from './gradientColors';

// The gradient colors of core `gradientFills.ts`. The expected hue colors are the output of `tinycolor2` 1.6.0
// with the steps of core `getHueGradientFn`.
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/config/gradientFills.ts

describe('getOpacityGradientStops', () => {
  it('goes from the color at the opacity on the top to transparent at the bottom, as core colorManipulator.alpha', () => {
    expect(getOpacityGradientStops('#73BF69', 0.8)).toEqual([
      { offset: 0, color: '#73BF69cc' },
      { offset: 1, color: '#73BF6900' },
    ]);
  });
});

describe('getHueGradientStops', () => {
  it.each([
    ['#73BF69', 'rgba(154, 243, 174, 0.8)', 'rgba(113, 154, 66, 0.8)', 'rgba(138, 183, 87, 0.8)'],
    ['#F2CC0C', 'rgba(240, 255, 76, 0.8)', 'rgba(169, 76, 8, 0.8)', 'rgba(218, 97, 11, 0.8)'],
    ['#8AB8FF', 'rgba(214, 217, 255, 0.8)', 'rgba(61, 218, 255, 0.8)', 'rgba(112, 228, 255, 0.8)'],
    ['#FF780A', 'rgba(255, 233, 86, 0.8)', 'rgba(188, 6, 0, 0.8)', 'rgba(239, 8, 0, 0.8)'],
    ['#808080', 'rgba(197, 173, 160, 0.8)', 'rgba(90, 90, 90, 0.8)', 'rgba(115, 115, 115, 0.8)'],
  ])('gives the tinycolor2 colors of core for %s', (color, top, darkBottom, lightBottom) => {
    expect(getHueGradientStops(color, 0.8, true)).toEqual([
      { offset: 0, color: top },
      { offset: 1, color: darkBottom },
    ]);
    expect(getHueGradientStops(color, 0.8, false)).toEqual([
      { offset: 0, color: top },
      { offset: 1, color: lightBottom },
    ]);
  });

  it('gives hex colors at an opacity of 1, as tinycolor2 for a hex color', () => {
    expect(getHueGradientStops('#73BF69', 1, true).map(({ color }) => color)).toEqual(['#9af3ae', '#719a42']);
  });
});

describe('getSchemeGradient', () => {
  const theme = createTheme();
  const color = (name: string) => theme.visualization.getColorByName(name);
  const steps = [
    { value: -Infinity, color: 'green' },
    { value: 80, color: 'red' },
  ];
  const field = (config: FieldConfig): Field => ({ name: 'a', type: FieldType.number, values: [1, 2], config });
  const scheme = { gradientMode: GraphGradientMode.Scheme };
  const fromThresholds = { mode: FieldColorModeId.Thresholds };

  it('gives one band for each absolute threshold step, at the value of the step', () => {
    const thresholds = { mode: ThresholdsMode.Absolute, steps };
    expect(getSchemeGradient(field({ custom: scheme, color: fromThresholds, thresholds }), theme)).toEqual({
      stops: [
        [-Infinity, color('green')],
        [80, color('red')],
      ],
      discrete: true,
    });
  });

  // A saved dashboard has `null` for the base step. As 0, the base is above a step below zero, and the axis from
  // -100 to -10 with a step at -50 has one color.
  it.each([ThresholdsMode.Absolute, ThresholdsMode.Percentage])(
    'reads the null base step of a saved dashboard as -Infinity (%s)',
    (mode) => {
      const thresholds: ThresholdsConfig = JSON.parse(
        `{"mode":"${mode}","steps":[{"color":"green","value":null},{"color":"red","value":-50}]}`
      );
      const gradient = getSchemeGradient(field({ custom: scheme, color: fromThresholds, thresholds }), theme);
      expect(gradient?.stops).toEqual([
        [-Infinity, color('green')],
        [mode === ThresholdsMode.Percentage ? -0.5 : -50, color('red')],
      ]);
    }
  );

  it('gives percentage threshold steps as fractions of the hard, then the soft limits', () => {
    const thresholds = { mode: ThresholdsMode.Percentage, steps };
    const custom = { ...scheme, axisSoftMin: 5, axisSoftMax: 50 };
    expect(getSchemeGradient(field({ custom, color: fromThresholds, thresholds, max: 200 }), theme)).toEqual({
      stops: [
        [-Infinity, color('green')],
        [0.8, color('red')],
      ],
      discrete: true,
      range: { min: 5, max: 200 },
    });
  });

  it('spreads the colors of a continuous scheme evenly, over the data range when the field has no limits', () => {
    const gradient = getSchemeGradient(
      field({ custom: scheme, color: { mode: FieldColorModeId.ContinuousGrYlRd } }),
      theme
    );
    expect(gradient).toMatchObject({ discrete: false, range: { min: undefined, max: undefined } });
    expect(gradient?.stops.map(([fraction]) => fraction)).toEqual([0, 0.5, 1]);
  });

  it.each([
    ['a fixed color', { custom: scheme, color: { mode: FieldColorModeId.Fixed, fixedColor: 'red' } }],
    ['another gradient mode', { custom: { gradientMode: GraphGradientMode.Hue }, color: fromThresholds }],
    [
      'a symlog axis',
      {
        custom: { ...scheme, scaleDistribution: { type: ScaleDistribution.Symlog } },
        color: { mode: FieldColorModeId.ContinuousGrYlRd },
      },
    ],
  ])('gives no gradient for %s', (_, config) => {
    expect(getSchemeGradient(field(config), theme)).toBeUndefined();
  });
});
