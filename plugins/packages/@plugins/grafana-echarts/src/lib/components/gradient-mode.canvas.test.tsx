import {
  type DataFrame,
  FieldColorModeId,
  type FieldConfig,
  FieldType,
  ThresholdsMode,
  toDataFrame,
} from '@grafana/data';
import { GraphGradientMode, ScaleDistribution, StackingMode, VizOrientation } from '@grafana/schema';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent, height, width } from 'test/panel';
import { type PanelOptions } from 'types';

// Canvas baselines of the core "Gradient mode" of line series (#120, #322). The claims are in
// `gradient-mode.integration.test.tsx`.

const START = 1783137094497;
const times = [0, 1, 2, 3].map((i) => START + i * 30 * 60_000);

describe('cartesian line gradient mode', () => {
  // `a` has Opacity, and `b` has Hue. The two series have a fill opacity of 40.
  it('draws the gradient of each series over the plot', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: times },
        {
          name: 'a',
          type: FieldType.number,
          values: [6, 5, 8, 7],
          config: { custom: { gradientMode: GraphGradientMode.Opacity } },
        },
        {
          name: 'b',
          type: FieldType.number,
          values: [1, 3, 2, 4],
          config: { custom: { gradientMode: GraphGradientMode.Hue } },
        },
      ],
    });
    const { container } = render(
      getComponent([frame], 'line', {
        lineWidth: 2,
        fillOpacity: 40,
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
      })
    );
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  // Gradient mode Scheme (#322), as core `getScaleGradientFn`. Each case is a pair of panels in the dashboard
  // `cartesian-gradient-mode.json`. `a` is 20 to 40 and `b` is 4 to 9, with a fill opacity of 50.
  const steps = (orange: number, red: number) => [
    { value: -Infinity, color: 'green' },
    { value: orange, color: 'orange' },
    { value: red, color: 'red' },
  ];
  const fromThresholds = (mode: ThresholdsMode, orange: number, red: number): FieldConfig => ({
    color: { mode: FieldColorModeId.Thresholds },
    thresholds: { mode, steps: steps(orange, red) },
  });
  const continuous: FieldConfig = { color: { mode: FieldColorModeId.ContinuousGrYlRd } };
  const schemeCases: Array<[string, FieldConfig, Record<string, unknown>, Partial<PanelOptions>]> = [
    ['a band for each absolute threshold step', fromThresholds(ThresholdsMode.Absolute, 15, 30), {}, {}],
    [
      'the percentage threshold steps at a percent of the data range',
      fromThresholds(ThresholdsMode.Percentage, 50, 80),
      {},
      {},
    ],
    ['a continuous color scheme over the data range', continuous, {}, {}],
    ['a continuous color scheme over the soft limits', continuous, { axisSoftMin: 0, axisSoftMax: 60 }, {}],
    [
      'the absolute threshold steps on a log axis',
      fromThresholds(ThresholdsMode.Absolute, 15, 30),
      { scaleDistribution: { type: ScaleDistribution.Log, log: 10 } },
      {},
    ],
    [
      // The name starts with other words than the case above: the snapshot viewer cuts a long name.
      'stacked series, and the percentage threshold steps at a percent of the stacked data range',
      fromThresholds(ThresholdsMode.Percentage, 50, 80),
      {},
      { stacking: StackingMode.Normal },
    ],
  ];

  it.each(schemeCases)('draws Scheme with %s', async (_, config, custom, options) => {
    const fieldConfig = { ...config, custom: { gradientMode: GraphGradientMode.Scheme, ...custom } };
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: times },
        { name: 'a', type: FieldType.number, values: [20, 35, 25, 40], config: fieldConfig },
        { name: 'b', type: FieldType.number, values: [5, 9, 4, 7], config: fieldConfig },
      ],
    });
    const { container } = render(
      getComponent([frame], 'line', {
        lineWidth: 2,
        fillOpacity: 50,
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        ...options,
      })
    );
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  const scheme = { gradientMode: GraphGradientMode.Scheme };
  const capture = async (
    frame: DataFrame,
    options: Partial<PanelOptions> = {},
    seriesType: 'line' | 'bar' = 'line'
  ) => {
    const { container } = render(
      getComponent([frame], seriesType, {
        lineWidth: 2,
        fillOpacity: 50,
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        ...options,
      })
    );
    return getCanvasEvents(container);
  };

  // Core "Fill below to" (#121): the band from `a` down to `b` has the threshold bands of `a`.
  it('draws Scheme on a Fill below to band', async () => {
    const thresholds = fromThresholds(ThresholdsMode.Absolute, 15, 30);
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: times },
        {
          name: 'a',
          type: FieldType.number,
          values: [20, 35, 25, 40],
          config: { ...thresholds, custom: { ...scheme, fillBelowTo: 'b' } },
        },
        {
          name: 'b',
          type: FieldType.number,
          values: [5, 9, 4, 7],
          config: { ...thresholds, custom: { ...scheme, fillOpacity: 0 } },
        },
      ],
    });
    const { defaultEvents, seriesEvents } = await capture(frame);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  // The classic palette is a color scheme with a list of colors, so core spreads the colors of the palette over
  // the data range.
  it('draws Scheme with the colors of the classic palette', async () => {
    const config = { color: { mode: FieldColorModeId.PaletteClassic }, custom: scheme };
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: times },
        { name: 'a', type: FieldType.number, values: [20, 35, 25, 40], config },
        { name: 'b', type: FieldType.number, values: [5, 9, 4, 7], config },
      ],
    });
    const { defaultEvents, seriesEvents } = await capture(frame);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  // The value axis of a horizontal chart is the x axis, so the bands are from the left to the right. Only a bar
  // panel is horizontal, so the fields have the line series type.
  it('draws Scheme along the x axis of a horizontal chart', async () => {
    const custom = { ...scheme, seriesType: 'line' };
    const config = { ...fromThresholds(ThresholdsMode.Absolute, 15, 30), custom };
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['w', 'x', 'y', 'z'] },
        { name: 'a', type: FieldType.number, values: [20, 35, 25, 40], config },
        { name: 'b', type: FieldType.number, values: [5, 9, 4, 7], config },
      ],
    });
    const { defaultEvents, seriesEvents } = await capture(frame, { orientation: VizOrientation.Horizontal }, 'bar');
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
