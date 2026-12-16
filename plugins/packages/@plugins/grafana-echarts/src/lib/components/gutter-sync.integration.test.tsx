import { DashboardCursorSync, type DataFrame, EventBusSrv, FieldType, toDataFrame } from '@grafana/data';
import { type PanelContext, PanelContextProvider } from '@grafana/ui';
import { render, waitFor } from '@testing-library/react';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { getInstanceByDom } from 'lib/echarts/echarts';
import { getPlotSpan } from 'lib/echarts/plotArea';
import React from 'react';
import { getChart } from 'test/canvas';
import { heatmapCanvasOptions, leRowsFrame } from 'test/heatmapCanvas';
import { defaultTimeRange, getComponent, waitForFinished } from 'test/panel';
import { logVolumeFrame, streamCanvasOptions } from 'test/streamCanvas';
import { stringsFrame, timelineCanvasOptions } from 'test/timelineCanvas';
import { type PanelOptions } from 'types';

// The plots of the panels of a dashboard start and end at the same positions:
// - "Axis > Width" gives the y axis a fixed size, as core Time series.
// - With "Shared crosshair", the panels use the widest gutter of all (`useGutterSync`).

const from = defaultTimeRange.from.valueOf();
const to = defaultTimeRange.to.valueOf();

const lineFrame = (max: number, custom: object = {}) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [0, 1, 2, 3].map((i) => from + (i * (to - from)) / 3) },
      { name: 'cpu', type: FieldType.number, values: [0, max / 4, max / 2, max], config: { custom } },
    ],
  });

type PanelCase = [frames: DataFrame[], seriesType: SeriesType, options: Partial<PanelOptions>, family: ChartFamily];

const animationOff = { animation: { enabled: false } };
const line = (max: number, custom?: object): PanelCase => [[lineFrame(max, custom)], 'line', animationOff, 'cartesian'];

/** The left and the right edge of each plot in its chart area, with the padding of the chart area. */
const plotEdges = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('[_echarts_instance_]')].map((dom) => {
    const chart = getInstanceByDom(dom)!;
    const span = getPlotSpan(chart)!;
    const box = dom.parentElement!;
    return {
      left: Math.round(span.x) + parseFloat(box.style.paddingLeft),
      right: Math.round(chart.getWidth() - span.x - span.width) + parseFloat(box.style.paddingRight),
    };
  });

const renderPanels = async (cases: PanelCase[], sync?: DashboardCursorSync) => {
  const context: PanelContext = {
    eventsScope: 'test',
    eventBus: new EventBusSrv(),
    sync: sync === undefined ? undefined : () => sync,
  };
  const { container } = render(
    <PanelContextProvider value={context}>
      {cases.map(([frames, seriesType, options, family], index) => (
        <React.Fragment key={index}>
          {getComponent(frames, seriesType, options, undefined, { id: index }, family)}
        </React.Fragment>
      ))}
    </PanelContextProvider>
  );
  for (const dom of container.querySelectorAll<HTMLElement>('[_echarts_instance_]')) {
    await waitForFinished(getChart(dom.parentElement!).chart);
  }
  return container;
};

describe('"Axis > Width"', () => {
  it('starts the plot at the same position with short and long labels', async () => {
    const [short, long] = plotEdges(await renderPanels([line(1, { axisWidth: 60 }), line(1e9, { axisWidth: 60 })]));
    expect(short.left).toBe(long.left);
  });

  it('starts the plot after the longest label when the width is not set', async () => {
    const [short, long] = plotEdges(await renderPanels([line(1), line(1e9)]));
    expect(short.left).toBeLessThan(long.left);
  });
});

describe('plot alignment between panels', () => {
  const cases: PanelCase[] = [
    line(1),
    line(1e9),
    [[leRowsFrame], 'heatmap', heatmapCanvasOptions(), 'heatmap'],
    [[stringsFrame()], 'custom', timelineCanvasOptions(), 'timeline'],
    [[logVolumeFrame], 'themeRiver', streamCanvasOptions(), 'stream'],
  ];

  it.each([DashboardCursorSync.Crosshair, DashboardCursorSync.Tooltip])(
    'gives each plot the same left and right edge with cursor sync %s',
    async (sync) => {
      const container = await renderPanels(cases, sync);
      const natural = plotEdges(await renderPanels(cases));
      // Each plot is at the widest gutter of the panels with no alignment.
      const widest = {
        left: Math.max(...natural.map(({ left }) => left)),
        right: Math.max(...natural.map(({ right }) => right)),
      };
      await waitFor(() => expect(plotEdges(container)).toEqual(cases.map(() => widest)));
    }
  );

  it.each([undefined, DashboardCursorSync.Off])('keeps the plot of each panel with cursor sync %s', async (sync) => {
    const edges = plotEdges(await renderPanels(cases, sync));
    expect(new Set(edges.map(({ left }) => left)).size).toBeGreaterThan(1);
    expect(edges.every(({ left, right }) => Number.isFinite(left) && Number.isFinite(right))).toBe(true);
  });

  it('gives the space back when the panel with the widest gutter leaves', async () => {
    const context = { eventsScope: 'test', eventBus: new EventBusSrv(), sync: () => DashboardCursorSync.Crosshair };
    const panel = ([frames, seriesType, options, family]: PanelCase, id: number) => (
      <React.Fragment key={id}>{getComponent(frames, seriesType, options, undefined, { id }, family)}</React.Fragment>
    );
    const { container, rerender } = render(
      <PanelContextProvider value={context as PanelContext}>{[line(1), line(1e9)].map(panel)}</PanelContextProvider>
    );
    await waitFor(() => expect(parseFloat(plotBox(container).style.paddingLeft)).toBeGreaterThan(0));

    rerender(<PanelContextProvider value={context as PanelContext}>{[line(1)].map(panel)}</PanelContextProvider>);
    await waitFor(() => expect(parseFloat(plotBox(container).style.paddingLeft)).toBe(0));
  });
});

/** The chart area of the first panel. */
const plotBox = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[_echarts_instance_]')!.parentElement!;
