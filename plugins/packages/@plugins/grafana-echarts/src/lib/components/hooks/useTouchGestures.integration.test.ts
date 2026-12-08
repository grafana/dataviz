import { createTheme } from '@grafana/data';
import { renderHook } from '@testing-library/react';
import { init } from 'lib/echarts/echarts';
import { zoomOutTimeRange } from 'lib/grafana/time/zoomOut';
import { type EChartsTooltipController } from '../tooltip/types';
import { type TouchTime, useTouchGestures } from './useTouchGestures';

const range = { from: 1_700_000_000_000, to: 1_700_000_600_000 };
// One minute more than the range on each side.
const bounds = { from: range.from - 60_000, to: range.to + 60_000 };
// The limits of the two y axes of the chart.
const yLimits = [
  { min: 0, max: 100 },
  { min: 0, max: 1000 },
];
const LEAVE = { type: 'updateAxisPointer', currTrigger: 'leave' };

/** A touch event with the touches that the hook reads. jsdom has no `Touch` constructor. */
function touch(dom: HTMLElement, type: string, points: Array<[number, number]>) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: points.map(([clientX, clientY]) => ({ clientX, clientY })) });
  dom.dispatchEvent(event);
}

function mount(time: TouchTime) {
  const dom = document.createElement('div');
  // The grid is from x 40 and from y 10 to y 270, so y 280 is on the x-axis labels.
  const chart = init(dom, null, { width: 400, height: 300 });
  chart.setOption({
    animation: false,
    grid: { left: 40, right: 10, top: 10, bottom: 30 },
    xAxis: { type: 'time', min: range.from, max: range.to },
    yAxis: yLimits.map((limits) => ({ type: 'value', ...limits })),
    series: yLimits.map(({ max }, yAxisIndex) => ({
      type: 'line',
      yAxisIndex,
      data: [
        [range.from, max / 4],
        [range.to, max / 2],
      ],
    })),
  });
  const pinAt = jest.fn();
  const dismiss = jest.fn();
  const theme = createTheme();
  const getPoints = () => undefined;
  const container = { current: dom };
  const initialProps: { time: TouchTime | null; pinned?: boolean } = { time };
  const hook = renderHook(
    (props) => {
      const tooltip = { state: { pinned: props.pinned === true }, pinAt, dismiss } as unknown as Pick<
        EChartsTooltipController,
        'state' | 'pinAt' | 'dismiss'
      >;
      return useTouchGestures(chart, container, tooltip, props.time, theme, getPoints);
    },
    { initialProps }
  );
  const shownFrom = () => (chart.getOption().xAxis as Array<{ min: number }>)[0].min;
  const shownY = () =>
    (chart.getOption().yAxis as Array<{ min: number; max: number }>).map(({ min, max }) => [min, max]);
  const tap = (x: number, y: number) => {
    touch(dom, 'touchstart', [[x, y]]);
    touch(dom, 'touchend', []);
  };
  /** A long press, then a drag to the second point, then the release. */
  const pressAndDrag = (from: [number, number], to: [number, number]) => {
    touch(dom, 'touchstart', [from]);
    jest.advanceTimersByTime(400);
    touch(dom, 'touchmove', [to]);
    touch(dom, 'touchend', []);
  };
  return {
    chart,
    hook,
    pinAt,
    shownFrom,
    shownY,
    tap,
    /** A pan: a long press on the x-axis labels, then a drag of `dx` px. */
    panBy: (dx: number) => pressAndDrag([200, 280], [200 + dx, 280]),
    /** A y select of the band from y 60 to y 150 of the plot. */
    selectY: () => pressAndDrag([200, 150], [200, 60]),
    doubleTap: () => {
      tap(200, 150);
      tap(200, 150);
    },
  };
}

const time = (host?: TouchTime['host']) => ({
  range,
  onChangeTimeRange: jest.fn(),
  timeZone: 'utc',
  plotWidth: 400,
  host,
});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('useTouchGestures, pan of the time range', () => {
  it('pans past the range in the Grafana panel, which has no host', () => {
    const t = time();
    const { chart, panBy } = mount(t);
    panBy(300);
    expect(t.onChangeTimeRange).toHaveBeenCalledTimes(1);
    const next = t.onChangeTimeRange.mock.calls[0][0];
    expect(next.from).toBeLessThan(bounds.from);
    expect(next.to - next.from).toBe(range.to - range.from);
    chart.dispose();
  });

  it('shows the moved range on a picture during the drag, and does not draw the chart again', () => {
    const t = time();
    const { chart } = mount(t);
    const dom = chart.getDom();
    const setOption = jest.spyOn(chart, 'setOption');
    touch(dom, 'touchstart', [[200, 280]]);
    jest.advanceTimersByTime(400);
    touch(dom, 'touchmove', [[235, 280]]);

    expect(setOption).not.toHaveBeenCalled();
    const [still, plot, strip] = Array.from(dom.querySelectorAll('canvas')).slice(-3);
    expect(plot.style.transform).toMatch(/^translateX\(35(\.\d+)?px\) scaleX\(1\)$/);
    expect(strip.style.transform).toBe(plot.style.transform);
    // The line of a y axis ("Show border") is 1 px wide on a side of the grid: from 0.5 px out of it to 0.5 px in it,
    // and to the next device px at most. No part that moves has those px, and the picture that does not move
    // keeps them.
    const edges = [range.from, range.to].map((time) => Number(chart.convertToPixel({ xAxisIndex: 0 }, time)));
    const bottom = 270;
    const hasAxisLine = ([x, y, width, height]: number[]) =>
      y < bottom + 1 && y + height > 0 && edges.some((edge) => x < edge + 1 && x + width > edge - 1);
    const areaOf = (canvas: HTMLCanvasElement) => {
      const { left, top, width, height } = canvas.parentElement!.style;
      return [left, top, width, height].map(parseFloat);
    };
    expect(hasAxisLine(areaOf(plot))).toBe(false);
    expect(hasAxisLine(areaOf(strip))).toBe(false);
    const erased = (still.getContext('2d')!.clearRect as jest.Mock).mock.calls;
    expect(erased).toHaveLength(3);
    expect(erased.filter(hasAxisLine)).toEqual([]);
    // The part with the series is the plot without 2 px at each side. The strip under the plot is 5 px wider than
    // the plot on each side, for the annotation markers on the edges.
    expect(areaOf(plot).filter((_, i) => i % 2 === 0)).toEqual([42, 315]);
    expect(areaOf(strip).filter((_, i) => i % 2 === 0)).toEqual([35, 329]);
    // The labels of 22:12:20 to 22:22:20.
    expect(still.parentElement?.textContent).toBe('22:1522:20');

    touch(dom, 'touchend', []);
    expect(still.isConnected).toBe(false);
    expect(dom.querySelector('canvas')?.style.opacity).toBe('');
    expect(setOption).toHaveBeenCalledTimes(1);
    expect(t.onChangeTimeRange).toHaveBeenCalledTimes(1);
    chart.dispose();
  });

  it('stops at the end of the bounds of a host, with the same width', () => {
    const t = time({ bounds });
    const { chart, panBy, shownFrom } = mount(t);
    panBy(300);
    expect(t.onChangeTimeRange).toHaveBeenCalledWith({ from: bounds.from, to: range.to - 60_000 });
    expect(shownFrom()).toBe(bounds.from);
    chart.dispose();
  });

  it('shows the range again when a host with no bounds draws no new range', () => {
    const t = time({});
    const { chart, hook, panBy, shownFrom } = mount(t);
    panBy(100);
    expect(t.onChangeTimeRange).toHaveBeenCalledTimes(1);
    expect(shownFrom()).toBeLessThan(range.from);
    // The host is busy, then it gives the same range.
    hook.rerender({ time: null });
    expect(shownFrom()).toBeLessThan(range.from);
    hook.rerender({ time: t });
    expect(shownFrom()).toBe(range.from);
    chart.dispose();
  });
});

describe('useTouchGestures, y range select', () => {
  it('zooms each y axis to the band, and a double tap gives the limits back', () => {
    const t = time();
    const { chart, selectY, doubleTap, shownY } = mount(t);
    // The band is from 46 % to 81 % of the plot height, on the scale of each axis.
    const band = [chart.convertFromPixel({ yAxisIndex: 0 }, 150), chart.convertFromPixel({ yAxisIndex: 0 }, 60)];
    expect(band[0]).toBeGreaterThan(40);
    expect(band[1]).toBeLessThan(90);

    selectY();
    const [first, second] = shownY();
    expect(first[0]).toBeCloseTo(band[0], 6);
    expect(first[1]).toBeCloseTo(band[1], 6);
    expect(second[0]).toBeCloseTo(band[0] * 10, 6);
    expect(second[1]).toBeCloseTo(band[1] * 10, 6);

    doubleTap();
    expect(shownY()).toEqual([
      [0, 100],
      [0, 1000],
    ]);
    expect(t.onChangeTimeRange).not.toHaveBeenCalled();
    chart.dispose();
  });

  it('does not put the old limits on the y axes after an option rebuild, and zooms the time range out', () => {
    const t = time();
    const { chart, selectY, doubleTap, shownY } = mount(t);
    selectY();
    // A refresh builds the option again: the y axes get the limits of the new data.
    chart.setOption({
      yAxis: [
        { min: -300, max: 300 },
        { min: 0, max: 5000 },
      ],
    });

    doubleTap();
    expect(shownY()).toEqual([
      [-300, 300],
      [0, 5000],
    ]);
    expect(t.onChangeTimeRange).toHaveBeenCalledWith(zoomOutTimeRange(range));
    chart.dispose();
  });
});

describe('useTouchGestures, crosshair of a pin', () => {
  it('hides the crosshair when the pin of a tap goes', () => {
    const t = time();
    const { chart, hook, pinAt, tap } = mount(t);
    const dispatchAction = jest.spyOn(chart, 'dispatchAction');
    tap(200, 150);
    expect(pinAt).toHaveBeenCalledTimes(1);
    hook.rerender({ time: t, pinned: true });
    expect(dispatchAction).not.toHaveBeenCalledWith(LEAVE);
    // A touch outside the chart dismisses the pin.
    hook.rerender({ time: t, pinned: false });
    expect(dispatchAction).toHaveBeenCalledWith(LEAVE);
    chart.dispose();
  });

  it('keeps the crosshair when a pin of the mouse goes', () => {
    const t = time();
    const { chart, hook } = mount(t);
    const dispatchAction = jest.spyOn(chart, 'dispatchAction');
    hook.rerender({ time: t, pinned: true });
    hook.rerender({ time: t, pinned: false });
    expect(dispatchAction).not.toHaveBeenCalledWith(LEAVE);
    chart.dispose();
  });
});
