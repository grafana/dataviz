import { FieldType, toDataFrame, type DataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { getChart } from 'test/canvas';
import { heatmapCanvasOptions, leRowsFrame } from 'test/heatmapCanvas';
import { defaultTimeRange, getComponent, height, width } from 'test/panel';
import { statusGridFrame, stringsFrame, timelineCanvasOptions } from 'test/timelineCanvas';
import { hoverAndPin } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

// The brush of ECharts calls `preventDefault` on each `touchstart`, so the page does not scroll. Each chart with
// a brush gets the touch hook, and its container lets the browser scroll the page on a vertical swipe.
// https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action

const from = defaultTimeRange.from.valueOf();
const to = defaultTimeRange.to.valueOf();
const times = [0, 1, 2, 3].map((i) => from + (i * (to - from)) / 3);
const animationOff = { animation: { enabled: false } };

const lineFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: times },
    { name: 'cpu', type: FieldType.number, values: [10, 40, 20, 50] },
  ],
});
const ohlcFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: times },
    { name: 'open', type: FieldType.number, values: [10, 18, 22, 15] },
    { name: 'high', type: FieldType.number, values: [20, 25, 28, 24] },
    { name: 'low', type: FieldType.number, values: [5, 12, 18, 11] },
    { name: 'close', type: FieldType.number, values: [18, 22, 15, 21] },
  ],
});
const numbersFrame = toDataFrame({
  fields: ['a', 'b', 'c'].map((name, i) => ({ name, type: FieldType.number, values: [1 + i, 5 - i, 3] })),
});

type Case = [string, DataFrame[], SeriesType, Partial<PanelOptions>, ChartFamily];
const brushCharts: Case[] = [
  ['heatmap', [leRowsFrame], 'heatmap', heatmapCanvasOptions(), 'heatmap'],
  ['state timeline', [stringsFrame()], 'custom', timelineCanvasOptions(), 'timeline'],
  ['status history', [statusGridFrame()], 'custom', timelineCanvasOptions(), 'status-history'],
  ['parallel', [numbersFrame], 'parallel', animationOff, 'multivariate'],
  ['candlestick', [ohlcFrame], 'candlestick', animationOff, 'cartesian'],
];

const renderPanel = ([, frames, seriesType, options, family]: Case) => {
  const { container, unmount } = render(getComponent(frames, seriesType, options, undefined, undefined, family));
  const { chartInstanceDom: host, chart } = getChart(container);
  return { host, chart: chart!, unmount };
};

/** Points of a grid across the plot, for `hoverAndPin`. */
const plotPoints = (): Array<[number, number]> =>
  [0.3, 0.5, 0.7].flatMap((fx) => [0.3, 0.5, 0.7].map((fy): [number, number] => [width * fx, height * fy]));

describe('page scroll on a touch swipe', () => {
  it.each(brushCharts)('%s: the browser scrolls the page on a vertical swipe', (...chartCase) => {
    const { host, unmount } = renderPanel(chartCase);
    expect(host.style.touchAction).toBe('pan-y');
    unmount();
  });

  it('a chart with no brush keeps its own touch gestures', () => {
    const { host, unmount } = renderPanel(['radar', [numbersFrame], 'radar', animationOff, 'multivariate']);
    expect(host.style.touchAction).toBe('');
    unmount();
  });

  it('a pinned heatmap scrolls: it has no pin navigation', async () => {
    const { host, chart, unmount } = renderPanel(brushCharts[0]);
    await hoverAndPin(chart, plotPoints());
    expect(host.style.touchAction).toBe('pan-y');
    unmount();
  });

  it('a pinned line chart takes each drag for the pin navigation', async () => {
    const { host, chart, unmount } = renderPanel(['line', [lineFrame], 'line', animationOff, 'cartesian']);
    await hoverAndPin(chart, plotPoints());
    expect(host.style.touchAction).toBe('none');
    unmount();
  });
});
