import { type DataFrame, FieldType, type PanelProps, toDataFrame } from '@grafana/data';
import { render, waitFor } from '@testing-library/react';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { AXIS_ZLEVEL, getChart, SERIES_ZLEVEL } from 'test/canvas';
import { leRowsFrame, matrixFrame } from 'test/heatmapCanvas';
import { defaultTimeRange, getAxisCanvasEvents, getCanvasEvents, getComponent } from 'test/panel';
import { logVolumeFrame } from 'test/streamCanvas';
import { stringsFrame } from 'test/timelineCanvas';
import { type PanelOptions } from 'types';

// Regression #1148: after a panel resize with no new data, the axis labels are the labels of a panel that opens at the new size.

const SMALL = { width: 300, height: 120 };
const LARGE = { width: 1200, height: 600 };

const from = defaultTimeRange.from.valueOf();
const lineFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: [0, 1, 2, 3].map((hour) => from + hour * 3_600_000) },
    { name: 'cpu', type: FieldType.number, values: [3, 41, 78, 97] },
  ],
});
const samplesFrame = toDataFrame({
  fields: [{ name: 'latency', type: FieldType.number, values: Array.from({ length: 60 }, (_, i) => i) }],
});

type Case = [
  name: string,
  frame: DataFrame,
  seriesType: SeriesType,
  family: ChartFamily,
  extra?: Partial<PanelOptions>,
];
const cases: Case[] = [
  ['line', lineFrame, 'line', 'cartesian'],
  ['log heatmap', leRowsFrame, 'heatmap', 'heatmap', { rowsFrame: { yBucketScale: { type: 'log', log: 2 } } }],
  ['matrix heatmap', matrixFrame, 'heatmap', 'heatmap', { heatmapLayout: 'matrix' }],
  ['histogram', samplesFrame, 'bar', 'cartesian', { seriesType: 'histogram', bucketSize: 1 }],
  ['stream', logVolumeFrame, 'themeRiver', 'stream'],
  ['stream bubble', logVolumeFrame, 'themeRiver', 'stream', { streamChartType: 'bubble' }],
  ['state timeline', stringsFrame(), 'custom', 'timeline'],
  ['status history', stringsFrame(), 'custom', 'status-history'],
];

/** The text and the position of each axis label. */
const readLabels = async (container: HTMLElement) => {
  const { axisEvents, defaultEvents } = await getAxisCanvasEvents(container);
  return [...axisEvents, ...defaultEvents]
    .filter(({ type }) => type === 'fillText')
    .map(({ props, transform }) => ({ text: props.text, x: transform[4], y: transform[5] }));
};

describe.each(cases)('%s', (_name, frame, seriesType, family, extra) => {
  const options: Partial<PanelOptions> = {
    zLevel: { series: SERIES_ZLEVEL, axis: AXIS_ZLEVEL },
    animation: { enabled: false },
    editorMode: 'advanced',
    ...extra,
  };
  const panel = (size: Partial<PanelProps<PanelOptions>>) =>
    getComponent([frame], seriesType, options, undefined, size, family);

  it.each([
    ['larger', SMALL, LARGE],
    ['smaller', LARGE, SMALL],
  ])('draws the axis labels of the new size after a resize to a %s panel', async (_direction, start, end) => {
    const opened = await readLabels(render(panel(end)).container);

    const first = panel(start);
    const { container, rerender } = render(first);
    const { chart } = getChart(container);
    const before = await readLabels(container);
    // The same props with a new size: the panel gets no new data.
    rerender(panel({ ...first.props.children.props, ...end }));
    await waitFor(() => expect(chart!.getWidth()).toBe(end.width));

    expect(before).not.toHaveLength(opened.length);
    expect(await readLabels(container)).toEqual(opened);
  });
});

// Regression #1262: the size of a value label comes from the bar thickness, so it changes with the plot width.
describe('value labels of bars', () => {
  const start = defaultTimeRange.from.valueOf();
  const xs = Array.from({ length: 24 }, (_, i) => i);
  const field = (type: FieldType, values: number[]) =>
    toDataFrame({
      fields: [
        { name: 'x', type, values },
        {
          name: 'cpu',
          type: FieldType.number,
          values: xs.map((x) => 100_000 + x),
          config: { custom: { seriesType: 'bar' } },
        },
      ],
    });
  const bars: Array<[name: string, frame: DataFrame, seriesType: SeriesType]> = [
    [
      'a time axis',
      field(
        FieldType.time,
        xs.map((x) => start + x * 900_000)
      ),
      'bar',
    ],
    ['a number x axis', field(FieldType.number, xs), 'scatter'],
  ];

  /** The text, the font and the position of each value label. */
  const readValues = async (container: HTMLElement) => {
    const { seriesEvents } = await getCanvasEvents(container);
    let font: unknown;
    return seriesEvents.flatMap(({ type, props, transform }) => {
      font = type === 'font' ? props.value : font;
      return type === 'fillText' ? [{ text: props.text, font, x: transform[4], y: transform[5] }] : [];
    });
  };

  describe.each(bars)('on %s', (_name, frame, seriesType) => {
    const options: Partial<PanelOptions> = {
      zLevel: { series: SERIES_ZLEVEL, axis: AXIS_ZLEVEL },
      animation: { enabled: false },
      editorMode: 'advanced',
      showValues: 'auto',
    };
    const panel = (size: Partial<PanelProps<PanelOptions>>) =>
      getComponent([frame], seriesType, options, undefined, size, 'cartesian');

    it.each([
      ['larger', SMALL, LARGE],
      ['smaller', LARGE, SMALL],
    ])('draws the value labels of the new size after a resize to a %s panel', async (_direction, begin, end) => {
      const opened = await readValues(render(panel(end)).container);

      const first = panel(begin);
      const { container, rerender } = render(first);
      const { chart } = getChart(container);
      const before = await readValues(container);
      rerender(panel({ ...first.props.children.props, ...end }));
      await waitFor(() => expect(chart!.getWidth()).toBe(end.width));

      expect(before).not.toEqual(opened);
      expect(await readValues(container)).toEqual(opened);
    });
  });
});
