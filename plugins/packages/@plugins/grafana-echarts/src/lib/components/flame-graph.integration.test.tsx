import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type EChartsType } from 'echarts';
import { getChart } from 'test/canvas';
import { cloneElement } from 'react';
import { getComponent, getSeriesCanvasEvents, waitForFinished } from 'test/panel';
import { clickAt, dispatch, tooltipText } from 'test/tooltipPointer';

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
  isGroup?: boolean;
  childAt: (index: number) => DrawnElement;
}

const drawnFrames = (chart: EChartsType) => {
  const internals = chart as unknown as {
    getModel: () => { getSeriesByIndex: (index: number) => { getData: () => SeriesData } };
  };
  const data = internals.getModel().getSeriesByIndex(0).getData();
  return Array.from({ length: data.count() }, (_, index) => {
    const drawn = data.getItemGraphicEl(index);
    const { x, y, width } = (drawn.isGroup ? drawn.childAt(0) : drawn).shape;
    return { name: data.getName(index), x, y, width };
  });
};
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
    const levels = Array.from({ length: 40 }, (_, level) => level);
    const { chart, refresh } = await renderPanel(
      frameWith(
        levels,
        levels.map(() => 1),
        levels.map(() => 'recurse')
      )
    );
    const box = chart.getDom().parentElement!;
    expect([chart.getHeight(), box.style.overflow]).toEqual([880, 'hidden auto']);

    await refresh(profile());
    expect([chart.getHeight(), box.style.overflow]).toEqual([parseInt(box.style.height, 10), '']);
  });
});
