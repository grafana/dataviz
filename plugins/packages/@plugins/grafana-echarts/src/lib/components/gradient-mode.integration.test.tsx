import { FieldColorModeId, type FieldConfig, FieldType, ThresholdsMode, toDataFrame } from '@grafana/data';
import { GraphGradientMode } from '@grafana/schema';
import { render } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { getChart, normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents } from 'test/panel';

// The core "Gradient mode" of line series (#120). Core draws one gradient from the top to the bottom of the plot
// for each series (`plot.bbox`), so two series with different values have the same gradient geometry:
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/config/gradientFills.ts
// https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/time-series/#gradient-mode

const START = 1783137094497;
const times = [0, 1, 2, 3].map((i) => START + i * 30 * 60_000);

/**
 * Two line series. `b` has values 10 times the values of `a`, so the two lines have different bounding boxes.
 * `custom` is the field config of the two series. `customB` replaces it for `b`.
 */
const renderLines = async (
  custom: Record<string, unknown>,
  fillOpacity: number,
  beforeCapture?: (chart: EChartsType) => void,
  customB = custom,
  config: FieldConfig = {}
) => {
  const frame = toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: times },
      { name: 'a', type: FieldType.number, values: [1, 3, 2, 4], config: { ...config, custom } },
      { name: 'b', type: FieldType.number, values: [10, 30, 20, 40], config: { ...config, custom: customB } },
    ],
  });
  const { container, unmount } = render(
    getComponent([frame], 'line', {
      lineWidth: 1,
      fillOpacity,
      zLevel: { series: SERIES_ZLEVEL },
      animation: { enabled: false },
    })
  );
  const { seriesEvents } = await getSeriesCanvasEvents(container, beforeCapture);
  const { chart } = getChart(container);
  const gradients = seriesEvents.filter((event) => event.type === 'createLinearGradient').map((event) => event.props);
  // An x position in the plot, to find the top and the bottom edge of the plot.
  const [x] = chart?.convertToPixel({ seriesIndex: 0 }, [times[1], 3]) ?? [];
  const inPlot = (y: number) => chart?.containPixel({ gridIndex: 0 }, [x, y]) === true;
  const [first] = gradients;
  const edges = first
    ? {
        topInPlot: inPlot(Number(first.y0) + 0.5),
        aboveTopInPlot: inPlot(Number(first.y0) - 0.5),
        bottomInPlot: inPlot(Number(first.y1) - 0.5),
        belowBottomInPlot: inPlot(Number(first.y1) + 0.5),
      }
    : undefined;
  // The y of the value 20, as the px of a gradient end (core and the hook round it).
  const y20 = Math.round(chart?.convertToPixel({ seriesIndex: 0 }, [times[1], 20])[1] ?? NaN);
  /** The color stops of each gradient that the series set as a stroke or as a fill. */
  const colorStops = (type: 'strokeStyle' | 'fillStyle') =>
    seriesEvents
      .filter((event) => event.type === type)
      .map((event): unknown => event.props.value)
      .filter((value) => value instanceof CanvasGradient)
      .map((gradient) => jest.mocked(gradient.addColorStop).mock.calls);
  unmount();
  return { gradients, edges, y20, colorStops, events: normalizeCanvasEvents(seriesEvents) };
};

const GREEN = '#00ff00';
const RED = '#ff0000';
/** The color scheme "From thresholds": green below 20, and red from 20. */
const THRESHOLDS: FieldConfig = {
  color: { mode: FieldColorModeId.Thresholds },
  thresholds: {
    mode: ThresholdsMode.Absolute,
    steps: [
      { value: -Infinity, color: GREEN },
      { value: 20, color: RED },
    ],
  },
};
const FIXED: FieldConfig = { color: { mode: FieldColorModeId.Fixed, fixedColor: RED } };

/** A gradient that starts on the top edge of the plot and ends on the bottom edge. */
const PLOT_EDGES = { topInPlot: true, aboveTopInPlot: false, bottomInPlot: true, belowBottomInPlot: false };

describe('cartesian line gradient mode', () => {
  it.each([
    ['Opacity fills the areas', GraphGradientMode.Opacity, 50],
    ['Hue fills the areas and draws the lines', GraphGradientMode.Hue, 50],
    ['Hue draws the lines when there is no fill', GraphGradientMode.Hue, 0],
  ])('%s with one gradient from the top to the bottom of the plot', async (_, gradientMode, fillOpacity) => {
    const { gradients, edges } = await renderLines({ gradientMode }, fillOpacity);
    // One gradient or more for each series.
    expect(gradients.length).toBeGreaterThanOrEqual(2);
    // The series have different values, but the same gradient geometry.
    const [first] = gradients;
    gradients.forEach((gradient) => expect(gradient).toEqual(first));
    expect(first.x0).toBe(first.x1);
    expect(edges).toEqual(PLOT_EDGES);
  });

  it('draws no gradient for Opacity when there is no fill', async () => {
    const { gradients, events } = await renderLines({ gradientMode: GraphGradientMode.Opacity }, 0);
    expect(gradients).toEqual([]);
    expect(events).toEqual((await renderLines({}, 0)).events);
  });

  it.each([
    ['None', { gradientMode: GraphGradientMode.None }, {}],
    ['Scheme with a fixed color', { gradientMode: GraphGradientMode.Scheme }, FIXED],
  ])('draws Gradient mode %s as a field with no gradient mode', async (_, custom, config) => {
    const { gradients, events } = await renderLines(custom, 50, undefined, custom, config);
    expect(gradients).toEqual([]);
    expect(events).toEqual((await renderLines({}, 50, undefined, {}, config)).events);
  });

  // Core `getScaleGradientFn` (#322): one color band for each threshold step, at the value of the step on the y axis.
  it('draws Scheme with the threshold colors, from the bottom of the plot to the last step', async () => {
    const custom = { gradientMode: GraphGradientMode.Scheme };
    const { gradients, edges, y20, colorStops } = await renderLines(custom, 50, undefined, custom, THRESHOLDS);
    // The two series have the same axis, so the lines and the fills have the same gradient.
    expect(gradients.length).toBeGreaterThanOrEqual(4);
    const [first] = gradients;
    gradients.forEach((gradient) => expect(gradient).toEqual(first));
    expect(first.x0).toBe(first.x1);
    // The gradient starts on the bottom edge (`y0`), and ends at the step of 20 (`y1`).
    expect({ bottomInPlot: edges?.topInPlot, belowBottomInPlot: edges?.aboveTopInPlot }).toEqual({
      bottomInPlot: false,
      belowBottomInPlot: true,
    });
    expect(Number(first.y1)).toBe(y20);
    // Green from the bottom to the step, and red from the step: the canvas draws the last color after the end.
    const addColorStop = [
      [0, GREEN],
      [1, GREEN],
      [1, RED],
    ];
    expect(colorStops('strokeStyle')).toContainEqual(addColorStop);
    expect(colorStops('fillStyle')).toContainEqual(addColorStop);
  });

  // Core "Fill below to" (#121) draws the fill of the series as a band to another series, with the same gradient.
  // `a` has no fill, and the line of Opacity is solid, so each gradient of the render is from the band of `b`.
  it('fills a Fill below to band with the Opacity gradient of its series, over the plot', async () => {
    const band = { gradientMode: GraphGradientMode.Opacity, fillBelowTo: 'a' };
    const { gradients, edges } = await renderLines({ fillOpacity: 0 }, 50, undefined, band);
    expect(gradients.length).toBeGreaterThanOrEqual(1);
    expect(edges).toEqual(PLOT_EDGES);
  });

  it('sizes the gradient to the plot again after a resize', async () => {
    const before = await renderLines({ gradientMode: GraphGradientMode.Opacity }, 50);
    const after = await renderLines({ gradientMode: GraphGradientMode.Opacity }, 50, (chart) =>
      chart.resize({ width: chart.getWidth(), height: chart.getHeight() / 2 })
    );
    expect(after.edges).toEqual(PLOT_EDGES);
    expect(Number(after.gradients[0].y1)).toBeLessThan(Number(before.gradients[0].y1));
  });
});
