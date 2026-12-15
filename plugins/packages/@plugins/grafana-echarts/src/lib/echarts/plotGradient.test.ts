import { getScaleGradientStops } from 'lib/echarts/plotGradient';

// The stops of the core gradient mode "Scheme", as core `scaleGradient`:
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/config/gradientFills.ts

/** An axis from 0 (px 200, the bottom) to 100 (px 0, the top). */
const scale: [number, number] = [0, 100];
const toPx = (value: number) => 200 - value * 2;
const noData = (): [number, number] => {
  throw new Error('The data range is not necessary');
};

describe('getScaleGradientStops', () => {
  it('draws one band for each threshold step, from the axis minimum', () => {
    const steps: Array<[number, string]> = [
      [-Infinity, 'green'],
      [50, 'yellow'],
      [80, 'red'],
    ];
    expect(getScaleGradientStops({ stops: steps, discrete: true }, scale, noData, toPx)).toEqual({
      from: 200,
      to: 40,
      colorStops: [
        { offset: 0, color: 'green' },
        { offset: 0.625, color: 'green' },
        { offset: 0.625, color: 'yellow' },
        { offset: 1, color: 'yellow' },
        { offset: 1, color: 'red' },
      ],
    });
  });

  it('gives one color when the axis is in one threshold step', () => {
    const steps: Array<[number, string]> = [
      [-Infinity, 'green'],
      [500, 'red'],
    ];
    const { colorStops } = getScaleGradientStops({ stops: steps, discrete: true }, [600, 700], noData, toPx);
    expect(colorStops.map((stop) => stop.color)).toEqual(['red', 'red']);
  });

  it('spreads a continuous scheme over the limits of the field', () => {
    const colors: Array<[number, string]> = [
      [0, 'green'],
      [0.5, 'yellow'],
      [1, 'red'],
    ];
    const scheme = { stops: colors, discrete: false, range: { min: 20, max: 60 } };
    expect(getScaleGradientStops(scheme, scale, noData, toPx)).toEqual({
      from: 160,
      to: 80,
      colorStops: [
        { offset: 0, color: 'green' },
        { offset: 0.5, color: 'yellow' },
        { offset: 1, color: 'red' },
      ],
    });
  });

  it('uses the data range for an end with no limit', () => {
    const colors: Array<[number, string]> = [
      [0, 'green'],
      [1, 'red'],
    ];
    const scheme = { stops: colors, discrete: false, range: { max: 60 } };
    expect(getScaleGradientStops(scheme, scale, () => [10, 90], toPx)).toMatchObject({ from: 180, to: 80 });
  });

  it('gives one color when a px is not a number', () => {
    const colors: Array<[number, string]> = [
      [0, 'green'],
      [1, 'red'],
    ];
    const scheme = { stops: colors, discrete: false, range: { min: 0, max: 60 } };
    const { from, to, colorStops } = getScaleGradientStops(scheme, [1, 100], noData, Math.log);
    expect([from, to].every(Number.isFinite)).toBe(true);
    expect(colorStops.map((stop) => stop.color)).toEqual(['red', 'red']);
  });
});
