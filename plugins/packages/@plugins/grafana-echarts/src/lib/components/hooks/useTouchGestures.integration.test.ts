import { createTheme } from '@grafana/data';
import { renderHook } from '@testing-library/react';
import { init } from 'lib/echarts/echarts';
import { type EChartsTooltipController } from '../tooltip/types';
import { type TouchTime, useTouchGestures } from './useTouchGestures';

const range = { from: 1_700_000_000_000, to: 1_700_000_600_000 };
// One minute more than the range on each side.
const bounds = { from: range.from - 60_000, to: range.to + 60_000 };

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
    yAxis: { type: 'value' },
    series: [
      {
        type: 'line',
        data: [
          [range.from, 1],
          [range.to, 2],
        ],
      },
    ],
  });
  const tooltip = {
    state: { pinned: false },
    pinAt: jest.fn(),
    dismiss: jest.fn(),
  } as unknown as Pick<EChartsTooltipController, 'state' | 'pinAt' | 'dismiss'>;
  const theme = createTheme();
  const getPoints = () => undefined;
  const container = { current: dom };
  const initialProps: { time: TouchTime | null } = { time };
  const hook = renderHook((props) => useTouchGestures(chart, container, tooltip, props.time, theme, getPoints), {
    initialProps,
  });
  const shownFrom = () => (chart.getOption().xAxis as Array<{ min: number }>)[0].min;
  /** A long press on the x-axis labels, then a drag of `dx` px, then the release. */
  const panBy = (dx: number) => {
    touch(dom, 'touchstart', [[200, 280]]);
    jest.advanceTimersByTime(400);
    touch(dom, 'touchmove', [[200 + dx, 280]]);
    touch(dom, 'touchend', []);
  };
  return { chart, hook, panBy, shownFrom };
}

describe('useTouchGestures, pan of the time range', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const time = (host?: TouchTime['host']) => ({
    range,
    onChangeTimeRange: jest.fn(),
    timeZone: 'utc',
    plotWidth: 400,
    host,
  });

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
