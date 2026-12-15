import {
  type BusEvent,
  type DataFrame,
  DataHoverClearEvent,
  DataHoverEvent,
  type EventBus,
  EventBusSrv,
  FieldType,
  toDataFrame,
} from '@grafana/data';
import { DashboardCursorSync } from '@grafana/schema';
import { act } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { leRowsFrame } from 'test/heatmapCanvas';
import { defaultTimeRange } from 'test/panel';
import { clickAt, dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

const from = defaultTimeRange.from.valueOf();
const to = defaultTimeRange.to.valueOf();
const step = (to - from) / 4;
const times = [from + step, from + 2 * step, from + 3 * step];

const frame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: times },
    { name: 'cpu', type: FieldType.number, values: [10, 20, 30] },
    { name: 'mem', type: FieldType.number, values: [40, 50, 60] },
  ],
});

const SETTLE_MS = 50;

const renderSynced = async (
  sync: DashboardCursorSync,
  panel: { frames: DataFrame[]; seriesType: SeriesType; family: ChartFamily } = {
    frames: [frame],
    seriesType: 'line',
    family: 'cartesian',
  }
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
  const chart = await renderTooltipPanel({
    ...panel,
    options: { animation: { enabled: false } },
    panelContext: { eventsScope: 'test', eventBus, sync: () => sync },
  });
  return { chart, other, published };
};

const publish = async (bus: EventBus, event: BusEvent) => {
  await act(async () => {
    bus.publish(event);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  });
};

const hoverAt = (time: number) => new DataHoverEvent({ point: { time } });
const crosshair = (chart: EChartsType) => chart.getDom().nextElementSibling as HTMLElement;
const xOf = (chart: EChartsType, time: number) => chart.convertToPixel({ xAxisIndex: 0 }, time) as number;
const pointOf = (chart: EChartsType, time: number, value: number) =>
  chart.convertToPixel({ seriesIndex: 0 }, [time, value]) as [number, number];

describe('shared crosshair and shared tooltip between panels', () => {
  it('publishes the time under the pointer, and a clear when the pointer leaves the chart', async () => {
    const { chart, published } = await renderSynced(DashboardCursorSync.Crosshair);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    await dispatch(chart, 'mouseout', x, y);

    expect(published).toEqual([
      { type: 'hover', time: chart.convertFromPixel({ xAxisIndex: 0 }, x) },
      { type: 'clear' },
    ]);
  });

  it('draws the crosshair at the time of another panel, with no tooltip, in Shared crosshair mode', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Crosshair);
    await publish(other, hoverAt(times[1]));

    expect(crosshair(chart).style.display).toBe('block');
    expect(crosshair(chart).style.transform).toContain(`translate(${Math.round(xOf(chart, times[1]))}px`);
    expect(tooltipText()).toBe('');
  });

  it('shows each series at the time of another panel in Shared tooltip mode, also in a Single tooltip panel', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(times[1] + 1000));

    expect(crosshair(chart).style.display).toBe('block');
    expect(tooltipText()).toContain('cpu');
    expect(tooltipText()).toContain('20');
    expect(tooltipText()).toContain('mem');
    expect(tooltipText()).toContain('50');
  });

  it('hides the crosshair and the tooltip when the other panel publishes a clear', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(times[1]));
    await publish(other, new DataHoverClearEvent());

    expect(crosshair(chart).style.display).toBe('none');
    expect(tooltipText()).toBe('');
  });

  it('shows no time out of the time axis', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Tooltip);
    await publish(other, hoverAt(to + step));

    expect(crosshair(chart).style.display).toBe('none');
    expect(tooltipText()).toBe('');
  });

  it('neither publishes nor shows a time when the dashboard does not share the crosshair', async () => {
    const { chart, other, published } = await renderSynced(DashboardCursorSync.Off);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    await dispatch(chart, 'mouseout', x, y);
    await publish(other, hoverAt(times[2]));

    expect(published).toEqual([]);
    expect(crosshair(chart).style.display).toBe('none');
    expect(tooltipText()).toBe('');
  });

  it('keeps its own hover while the pointer is on the chart', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Tooltip);
    const [x, y] = pointOf(chart, times[1], 20);
    await dispatch(chart, 'mousemove', x, y);
    await publish(other, hoverAt(times[2]));

    expect(crosshair(chart).style.display).toBe('none');
    expect(tooltipText()).toContain('20');
    expect(tooltipText()).not.toContain('60');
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
    expect(crosshair(chart).style.display).toBe('none');
    expect(published.map(({ type }) => type)).toEqual(['hover']);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    });
    expect(published.map(({ type }) => type)).toEqual(['hover', 'clear']);
  });

  it('shows the buckets of the heatmap column at the time of another panel', async () => {
    const { chart, other } = await renderSynced(DashboardCursorSync.Tooltip, {
      frames: [leRowsFrame],
      seriesType: 'heatmap',
      family: 'heatmap',
    });
    const columnStart = leRowsFrame.fields[0].values[1];
    await publish(other, hoverAt(columnStart + 60_000));

    expect(crosshair(chart).style.display).toBe('block');
    expect(tooltipText()).toMatch(/Bucket 0\.0-1\s*4\s*Bucket 4-16\s*9\s*Bucket 16-\+Inf\s*2$/);
  });
});
