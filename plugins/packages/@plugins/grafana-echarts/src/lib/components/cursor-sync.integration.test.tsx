import {
  type BusEvent,
  type DataFrame,
  DataHoverClearEvent,
  DataHoverEvent,
  dateTime,
  type EventBus,
  EventBusSrv,
  FieldType,
  type TimeRange,
  toDataFrame,
} from '@grafana/data';
import { DashboardCursorSync, SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { type PanelContext, PanelContextProvider } from '@grafana/ui';
import { act, render, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { readGridRect } from 'lib/echarts/touchNav';
import React from 'react';
import { getChart } from 'test/canvas';
import { leRowsFrame } from 'test/heatmapCanvas';
import { defaultTimeRange, getComponent, waitForFinished } from 'test/panel';
import { clickAt, dispatch, tooltipEl, tooltipText } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

const from = defaultTimeRange.from.valueOf();
const to = defaultTimeRange.to.valueOf();
const step = (to - from) / 4;
const times = [from + step, from + 2 * step, from + 3 * step];

const cpuAndMem = (cpu: number[], mem: number[]) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: times },
      { name: 'cpu', type: FieldType.number, values: cpu },
      { name: 'mem', type: FieldType.number, values: mem },
    ],
  });

const frame = cpuAndMem([10, 20, 30], [40, 50, 60]);

// A refresh of a relative time range moves the range, and so the time axis.
const movedRange: TimeRange = {
  from: dateTime(from + step / 2),
  to: dateTime(to + step / 2),
  raw: defaultTimeRange.raw,
};

const SETTLE_MS = 50;

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

const renderSynced = async (
  sync: DashboardCursorSync,
  panel: { frames: DataFrame[]; seriesType: SeriesType; family: ChartFamily } = {
    frames: [frame],
    seriesType: 'line',
    family: 'cartesian',
  },
  options: Partial<PanelOptions> = {}
) => {
  const root = new EventBusSrv();
  const eventBus = root.newScopedBus('panel', { onlyLocal: false });
  const other = root.newScopedBus('other', { onlyLocal: false });
  const published: Array<{ type: string; time?: number | null }> = [];
  root.subscribe(DataHoverEvent, (event) => {
    if (event.origin === eventBus) {
      published.push({ type: 'hover', time: event.payload.point.time });
    }
  });
  root.subscribe(DataHoverClearEvent, (event) => {
    if (event.origin === eventBus) {
      published.push({ type: 'clear' });
    }
  });
  const panelContext: Partial<PanelContext> = { eventsScope: 'test', eventBus, sync: () => sync };
  const ui = (frames: DataFrame[], timeRange: TimeRange, size?: { width: number; height: number }) => (
    <PanelContextProvider value={panelContext as PanelContext}>
      {getComponent(
        frames,
        panel.seriesType,
        { animation: { enabled: false }, ...options },
        { timeRange },
        { timeRange, ...size },
        panel.family
      )}
    </PanelContextProvider>
  );
  const { container, rerender } = render(ui(panel.frames, defaultTimeRange));
  const chart = getChart(container).chart!;
  await waitForFinished(chart);
  // New data or a new size, as a refresh or a resize of the dashboard gives it. `rerender` runs the effects at once,
  // and the wait after it lets the frame of the tooltip and of the publish come. In an async `act`, React renders
  // only after the callback.
  const refresh = async (frames: DataFrame[], timeRange: TimeRange, size?: { width: number; height: number }) => {
    rerender(ui(frames, timeRange, size));
    await act(settle);
  };
  return { chart, other, published, refresh };
};

const publish = async (bus: EventBus, event: BusEvent) => {
  await act(async () => {
    bus.publish(event);
    await settle();
  });
};

const hoverAt = (time: number) => new DataHoverEvent({ point: { time } });
const crosshair = () => screen.getByTestId('cursor-sync-line');
const xOf = (chart: EChartsType, time: number) => chart.convertToPixel({ xAxisIndex: 0 }, time) as number;
const timeOf = (chart: EChartsType, x: number) => chart.convertFromPixel({ xAxisIndex: 0 }, x) as number;
const pointOf = (chart: EChartsType, time: number, value: number) =>
  chart.convertToPixel({ seriesIndex: 0 }, [time, value]) as [number, number];
// `readGridRect` takes the chart type of `lib/echarts/echarts`, the test has the one of `echarts`: the same instance.
const plotOf = (chart: EChartsType) => readGridRect(chart as unknown as Parameters<typeof readGridRect>[0])!;

describe('shared crosshair and shared tooltip between panels', () => {
  it('publishes the time under the pointer, and a clear when the pointer leaves the chart', async () => {
    const { chart, published } = await renderSynced(DashboardCursorSync.Crosshair);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    await dispatch(chart, 'mouseout', x, y);

    expect(published).toEqual([{ type: 'hover', time: timeOf(chart, x) }, { type: 'clear' }]);
  });

  it('draws the crosshair at the time of another panel, with no tooltip, in Shared crosshair mode', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Crosshair);
    await publish(other, hoverAt(times[1]));

    expect(crosshair().style.display).toBe('block');
    expect(crosshair().style.transform).toContain(`translate(${Math.round(xOf(chart, times[1]))}px`);
    expect(tooltipText()).toBe('');
  });

  it('shows each series at the time of another panel in Shared tooltip mode, also in a Single tooltip panel', async () => {
    const { other } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(times[1] + 1000));

    expect(crosshair().style.display).toBe('block');
    expect(tooltipText()).toContain('cpu20');
    expect(tooltipText()).toContain('mem50');
  });

  it('hides the crosshair and the tooltip when the other panel publishes a clear', async () => {
    const { other } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(times[1]));
    await publish(other, new DataHoverClearEvent());

    expect(crosshair().style.display).toBe('none');
    expect(tooltipText()).toBe('');
  });

  it('shows no time out of the time axis', async () => {
    const { other } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(to + step));

    expect(crosshair().style.display).toBe('none');
    expect(tooltipText()).toBe('');
  });

  it('neither publishes nor shows a time when the dashboard does not share the crosshair', async () => {
    const { chart, other, published } = await renderSynced(DashboardCursorSync.Off);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    await dispatch(chart, 'mouseout', x, y);
    await publish(other, hoverAt(times[2]));

    expect(published).toEqual([]);
    expect(crosshair().style.display).toBe('none');
    expect(tooltipText()).toBe('');
  });

  it('keeps its own hover while the pointer is on the chart', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Tooltip);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    await publish(other, hoverAt(times[2]));

    expect(crosshair().style.display).toBe('none');
    expect(tooltipText()).toContain('cpu20');
    expect(tooltipText()).not.toContain('mem60');
  });

  it('keeps a pinned tooltip and publishes no move while it is pinned, then publishes a clear when it is dismissed', async () => {
    const { chart, other, published } = await renderSynced(DashboardCursorSync.Tooltip);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);
    const pinned = tooltipText();
    const [x2, y2] = pointOf(chart, times[2], 30);
    await dispatch(chart, 'mousemove', x2, y2);
    await dispatch(chart, 'mouseout', x2, y2);
    await publish(other, hoverAt(times[0]));

    expect(tooltipText()).toBe(pinned);
    expect(crosshair().style.display).toBe('none');
    expect(published.map(({ type }) => type)).toEqual(['hover']);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
    });
    expect(published.map(({ type }) => type)).toEqual(['hover', 'clear']);
  });

  it('shows the buckets of the heatmap column at the time of another panel', async () => {
    const { other } = await renderSynced(DashboardCursorSync.Tooltip, {
      frames: [leRowsFrame],
      seriesType: 'heatmap',
      family: 'heatmap',
    });
    const columnStart = leRowsFrame.fields[0].values[1];
    await publish(other, hoverAt(columnStart + 60_000));

    expect(crosshair().style.display).toBe('block');
    expect(tooltipText()).toMatch(/Bucket 0\.0-1\s*4\s*Bucket 4-16\s*9\s*Bucket 16-\+Inf\s*2$/);
  });

  it('draws the time of another panel again after new data, on the new time axis, with the new values', async () => {
    const { chart, other, refresh } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(times[1]));
    const before = Math.round(xOf(chart, times[1]));
    await refresh([cpuAndMem([11, 21, 31], [41, 51, 61])], movedRange);
    const after = Math.round(xOf(chart, times[1]));

    expect(after).not.toBe(before);
    expect(crosshair().style.display).toBe('block');
    expect(crosshair().style.transform).toContain(`translate(${after}px`);
    expect(tooltipText()).toContain('cpu21');
    expect(tooltipText()).toContain('mem51');
  });

  it('draws the time of another panel again at a new panel size, on the new plot', async () => {
    const { chart, other, refresh } = await renderSynced(DashboardCursorSync.Crosshair);
    await publish(other, hoverAt(times[1]));
    const before = plotOf(chart).height;
    await refresh([frame], defaultTimeRange, { width: 300, height: 200 });
    const plot = plotOf(chart);

    expect(plot.height).not.toBe(before);
    expect(crosshair().style.height).toBe(`${plot.height}px`);
    expect(crosshair().style.transform).toBe(`translate(${Math.round(xOf(chart, times[1]))}px, ${plot.y}px)`);
  });

  it('publishes the time under the pointer again after new data, as core does', async () => {
    const { chart, published, refresh } = await renderSynced(DashboardCursorSync.Crosshair);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    const before = timeOf(chart, x);
    await refresh([frame], movedRange);
    const after = timeOf(chart, x);

    expect(after).not.toBe(before);
    expect(published).toEqual([
      { type: 'hover', time: before },
      { type: 'hover', time: after },
    ]);
  });

  // As core: the synced tooltip shows only when all of the plot is in the window, with 16 px for the scrollbars.
  it.each([
    ['above the window', (plot: { x: number; y: number; width: number }) => ({ left: 0, top: -plot.y - 1 })],
    [
      'under the scrollbar on the right',
      (plot: { x: number; y: number; width: number }) => ({
        left: window.innerWidth - 8 - plot.x - plot.width,
        top: 0,
      }),
    ],
  ])('draws the line but shows no tooltip when a part of the plot is %s', async (_, place) => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Tooltip);
    const { left, top } = place(plotOf(chart));
    jest
      .spyOn(chart.getDom(), 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(left, top, chart.getWidth(), chart.getHeight()));
    await publish(other, hoverAt(times[1]));

    expect(crosshair().style.display).toBe('block');
    expect(tooltipText()).toBe('');
  });

  it('hides the synced tooltip but not the line when a scroll moves the panel, and not for a scroll of another element', async () => {
    const { other } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(times[1]));
    const list = document.body.appendChild(document.createElement('div'));
    await act(async () => {
      list.dispatchEvent(new Event('scroll'));
      await settle();
    });
    list.remove();
    expect(tooltipText()).toContain('cpu20');

    await act(async () => {
      document.dispatchEvent(new Event('scroll'));
      await settle();
    });
    expect(tooltipText()).toBe('');
    expect(crosshair().style.display).toBe('block');
  });

  it('shows the synced tooltip as an All tooltip, which scrolls at the max height, also in a Single tooltip panel', async () => {
    const { other } = await renderSynced(DashboardCursorSync.Tooltip, undefined, {
      tooltip: { mode: TooltipDisplayMode.Single, sort: SortOrder.None, maxHeight: 40 },
    });
    await publish(other, hoverAt(times[1]));
    const content = [...(tooltipEl()?.querySelectorAll<HTMLElement>('div') ?? [])].find(
      (div) => div.style.overflowY === 'auto'
    );

    expect(content?.style.maxHeight).toBe('40px');
  });
});
