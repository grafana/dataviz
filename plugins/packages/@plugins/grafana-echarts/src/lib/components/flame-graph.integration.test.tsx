import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type EChartsType } from 'echarts';
import { getChart } from 'test/canvas';
import { cloneElement } from 'react';
import { getComponent, getSeriesCanvasEvents, waitForFinished, width } from 'test/panel';
import { clickAt, dispatch, DISPATCH_SETTLE_MS, tooltipText } from 'test/tooltipPointer';

const frameWith = (level: number[], value: number[], label: string[], self = value): DataFrame =>
  toDataFrame({
    meta: { preferredVisualisationType: 'flamegraph' },
    fields: [
      { name: 'level', type: FieldType.number, values: level },
      { name: 'value', type: FieldType.number, values: value, config: { unit: 'ms' } },
      { name: 'self', type: FieldType.number, values: self, config: { unit: 'ms' } },
      { name: 'label', type: FieldType.string, values: label },
    ],
  });

const LABELS = ['total', 'render', 'draw', 'paint', 'io'];
const profile = (value = [1000, 600, 400, 30, 300], label = LABELS) =>
  frameWith([0, 1, 2, 2, 1], value, label, [100, 170, 400, 30, 300]);
const chain = (levels: number) =>
  frameWith([...Array(levels).keys()], Array(levels).fill(1), Array(levels).fill('recurse'));

const panel = (frame: DataFrame) => getComponent([frame], 'flamegraph', {}, {}, {}, 'hierarchy');

const renderPanel = async (frame = profile()) => {
  let element = panel(frame);
  const { container, rerender } = render(element);
  const chart = getChart(container).chart!;
  const show = async (next: typeof element) => {
    element = next;
    await act(async () => rerender(element));
    await waitForFinished(chart);
  };
  const paintedLabels = async () =>
    (await getSeriesCanvasEvents(container)).defaultEvents
      .filter(({ type }) => type === 'fillText')
      .map(({ props }) => props.text)
      .sort();
  await waitForFinished(chart);
  return {
    chart,
    paintedLabels,
    refresh: (next: DataFrame) => show(panel(next)),
    resize: (width: number) => show(cloneElement(element, {}, cloneElement(element.props.children, { width }))),
  };
};

interface SeriesData {
  count: () => number;
  getName: (index: number) => string;
  getItemGraphicEl: (index: number) => DrawnElement;
}
interface DrawnElement {
  shape: { x: number; y: number; width: number };
  style: { fill: string };
  isGroup?: boolean;
  incremental?: number;
  childAt: (index: number) => DrawnElement;
}

const drawnRects = (chart: EChartsType) => {
  const internals = chart as unknown as {
    getModel: () => { getSeriesByIndex: (index: number) => { getData: () => SeriesData } };
  };
  const data = internals.getModel().getSeriesByIndex(0).getData();
  return Array.from({ length: data.count() }, (_, index) => {
    const drawn = data.getItemGraphicEl(index);
    return { name: data.getName(index), rect: drawn.isGroup ? drawn.childAt(0) : drawn };
  });
};
const drawnFrames = (chart: EChartsType) =>
  drawnRects(chart).map(({ name, rect: { shape } }) => ({ name, x: shape.x, y: shape.y, width: shape.width }));
const frameOf = (chart: EChartsType, name: string) => drawnFrames(chart).find((frame) => frame.name === name)!;

const click = async (chart: EChartsType, name: string) => {
  const { x, y, width } = frameOf(chart, name);
  await dispatch(chart, 'mousemove', x + width / 2, y + 10);
  await clickAt(chart, x + width / 2, y + 10);
  await waitForFinished(chart);
};

const resetButton = () => screen.queryByRole('button', { name: 'Reset zoom' });
const pinnedTooltip = () => screen.queryByRole('button', { name: 'Close' });

describe('flame graph', () => {
  it('focuses a clicked frame, and pins the tooltip on a click of the focused frame', async () => {
    const { chart } = await renderPanel();
    expect(resetButton()).toBeNull();

    await click(chart, 'render');
    expect(frameOf(chart, 'render').width).toBe(399);
    expect(frameOf(chart, 'io')).toBeUndefined();
    expect(pinnedTooltip()).toBeNull();

    await click(chart, 'render');
    expect(pinnedTooltip()).toBeInTheDocument();
  });

  it('draws the start again after a reset and after a click on the root, with no label of the zoom', async () => {
    const { chart, paintedLabels } = await renderPanel();
    const start = drawnFrames(chart);

    await click(chart, 'paint');
    expect(await paintedLabels()).toEqual(['paint', 'render', 'total']);
    await userEvent.click(resetButton()!);
    await waitForFinished(chart);
    expect(drawnFrames(chart)).toEqual(start);
    expect(await paintedLabels()).toEqual(['draw', 'io', 'render', 'total']);

    await click(chart, 'draw');
    await click(chart, 'total');
    expect(drawnFrames(chart)).toEqual(start);
    expect(resetButton()).toBeNull();
  });

  it('keeps the focus on a refresh and a resize, and drops it when the data has no such frame', async () => {
    const { chart, refresh, resize } = await renderPanel();
    await click(chart, 'render');

    await refresh(profile([1100, 500, 450, 10, 600]));
    expect(frameOf(chart, 'render').width).toBe(399);
    await resize(700);
    expect(frameOf(chart, 'render').width).toBe(699);
    expect(resetButton()).toBeInTheDocument();

    await refresh(profile(undefined, ['total', 'other', 'draw', 'paint', 'io']));
    expect(drawnFrames(chart).map(({ name }) => name)).toEqual(['total', 'other', 'draw', 'paint', 'io']);
    expect(resetButton()).toBeNull();
  });

  it('shows the value, the self value and the shares, with the unit of the value field', async () => {
    const { chart } = await renderPanel();
    await dispatch(chart, 'mousemove', 5, 32);
    expect(tooltipText()).toBe('renderValue600 msSelf170 msOf total60%Of parent60%');
  });

  it('is as high as its levels in a box that scrolls, only when they do not fit in the panel', async () => {
    const { chart, refresh } = await renderPanel(chain(40));
    const box = chart.getDom().parentElement!;
    expect([chart.getHeight(), box.style.overflow]).toEqual([880, 'hidden auto']);
    expect(screen.queryByRole('note')).toBeNull();

    await refresh(profile());
    expect([chart.getHeight(), box.style.overflow]).toEqual([parseInt(box.style.height, 10), '']);
  });

  it('makes the plot narrower by a classic scrollbar, so the scrollbar covers no frame', async () => {
    // jsdom has no layout: the scroll box gets a scrollbar of 11 px, and each other element keeps its size.
    const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')!.get!;
    const isScrollBox = (element: HTMLElement) => element.style.overflow === 'hidden auto';
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return isScrollBox(this) ? width : 0;
    });
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return isScrollBox(this) ? width - 11 : clientWidth.call(this);
    });
    const { chart } = await renderPanel(chain(40));
    jest.restoreAllMocks();

    expect(chart.getWidth()).toBe(width - 11);
    expect(frameOf(chart, 'recurse').width).toBe(width - 12);
  });

  it('closes the tooltip of the hovered frame when the box scrolls, because the frame moves away', async () => {
    const { chart } = await renderPanel(chain(40));
    await dispatch(chart, 'mousemove', 5, 10);
    expect(tooltipText()).toContain('recurse');

    fireEvent.scroll(chart.getDom().parentElement!);
    await act(() => new Promise((resolve) => setTimeout(resolve, DISPATCH_SETTLE_MS)));
    expect(tooltipText()).toBe('');
  });

  it('tells the user when the browser cannot draw a canvas with each level', async () => {
    const { chart } = await renderPanel(chain(1500));

    expect(chart.getHeight()).toBe(1489 * 22);
    expect(drawnFrames(chart)).toHaveLength(1489);
    expect(screen.getByRole('note')).toHaveAccessibleName(
      'The chart shows 1489 of 1500 levels. A browser cannot draw a higher chart.'
    );
  });

  it('draws a profile of 3,000 frames or more in one step, not in the progressive steps of ECharts', async () => {
    // A root with 400 children of 1 px, each with a chain of 9 frames: 4,001 frames.
    const level = [0, ...Array.from({ length: 4000 }, (_, row) => 1 + (row % 10))];
    const value = [400, ...level.slice(1).map(() => 1)];
    const { chart } = await renderPanel(frameWith(level, value, level.map(String)));

    const rects = drawnRects(chart);
    expect(rects).toHaveLength(4001);
    expect(rects.filter(({ rect }) => rect.incremental)).toEqual([]);
  });

  it('colors a diff profile by the change of each frame, and shows both profiles and the change', async () => {
    const diff = toDataFrame({
      meta: { preferredVisualisationType: 'flamegraph' },
      fields: [
        { name: 'level', type: FieldType.number, values: [0, 1, 1] },
        { name: 'value', type: FieldType.number, values: [1000, 400, 200], config: { unit: 'ms' } },
        { name: 'self', type: FieldType.number, values: [400, 400, 200], config: { unit: 'ms' } },
        { name: 'label', type: FieldType.string, values: ['total', 'render', 'io'] },
        { name: 'valueRight', type: FieldType.number, values: [1000, 200, 600] },
        { name: 'selfRight', type: FieldType.number, values: [200, 200, 600] },
      ],
    });
    const { chart } = await renderPanel(diff);
    // Gray for no change, green for a share of 40% that is 20% now, red for a share of 20% that is 60% now.
    expect(drawnRects(chart).map(({ name, rect }) => [name, rect.style.fill])).toEqual([
      ['total', 'rgb(148, 142, 142)'],
      ['render', 'rgb(74, 156, 71)'],
      ['io', 'rgb(252, 0, 0)'],
    ]);

    await dispatch(chart, 'mousemove', 60, 32);
    expect(tooltipText()).toBe('renderBaseline400 ms (40%)Comparison200 ms (20%)Change-50%');
    await dispatch(chart, 'mousemove', 200, 32);
    expect(tooltipText()).toBe('ioBaseline200 ms (20%)Comparison600 ms (60%)Change+200%');
  });
});
