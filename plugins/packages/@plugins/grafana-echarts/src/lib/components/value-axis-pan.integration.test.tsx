import { type FieldConfig, FieldType, toDataFrame } from '@grafana/data';
import { act, render } from '@testing-library/react';
import { type EChartsType, getInstanceByDom } from 'lib/echarts/echarts';
import { defaultTimeRange, getComponent } from 'test/panel';
import { dragYAxis, yAxisLabelsPoint } from 'test/yAxisDrag';

// Issue #559: a drag of the y-axis labels moves the limits of that axis. Core has no y-axis pan.

const from = defaultTimeRange.from.valueOf();
const to = defaultTimeRange.to.valueOf();
const frameOf = (cpu: FieldConfig = {}, extra: Array<{ name: string; config: FieldConfig }> = []) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [0, 1, 2, 3].map((i) => from + (i * (to - from)) / 3) },
      { name: 'cpu', type: FieldType.number, values: [10, 40, 20, 50], config: { displayName: 'cpu', ...cpu } },
      ...extra.map((field) => ({ ...field, type: FieldType.number, values: [100, 400, 200, 500] })),
    ],
  });

type Axis = { min: number; max: number; axisLabel: { customValues?: number[] } };
const yAxes = (chart: EChartsType) => chart.getOption().yAxis as Axis[];
/** The limits and the ticks of an axis. The other keys have the state of ECharts, for example the axis pointer. */
const view = ({ min, max, axisLabel }: Axis) => ({ min, max, ticks: axisLabel.customValues });

const renderPanel = (frame = frameOf()) => {
  const onChangeTimeRange = jest.fn();
  const { container, unmount } = render(
    getComponent([frame], 'line', { animation: { enabled: false } }, undefined, { onChangeTimeRange })
  );
  const chart = getInstanceByDom(container.querySelector<HTMLElement>('[_echarts_instance_]')!)!;
  return { chart, onChangeTimeRange, unmount };
};

describe('value axis pan in the Grafana panel', () => {
  it('moves the y range by the value of the drag, keeps its height, and asks for no time range', () => {
    const { chart, onChangeTimeRange, unmount } = renderPanel();
    const [before] = yAxes(chart);
    const px = (value: number) => Number(chart.convertToPixel({ yAxisIndex: 0 }, value));
    const perPixel = (before.max - before.min) / (px(before.min) - px(before.max));

    dragYAxis(chart, 60);
    const [after] = yAxes(chart);
    unmount();

    // A drag down shows higher values.
    // To 1 px: the plot grid changes its height by a part of a px when a tick label goes off an end of the axis.
    expect(Math.abs(after.min - (before.min + 60 * perPixel))).toBeLessThan(perPixel);
    expect(after.max - after.min).toBeCloseTo(before.max - before.min, 6);
    // The ticks are the multiples of the same step in the new range.
    const ticks = after.axisLabel.customValues ?? [];
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks.every((tick) => tick >= after.min && tick <= after.max)).toBe(true);
    expect(onChangeTimeRange).not.toHaveBeenCalled();
  });

  it('does not change the y axis for a drag of less than 5 px', () => {
    const { chart, unmount } = renderPanel();
    const [before] = yAxes(chart);

    dragYAxis(chart, 4);
    const [after] = yAxes(chart);
    unmount();

    expect(view(after)).toEqual(view(before));
  });

  it('puts the y range back on a double click of the labels, also after two pans', () => {
    const { chart, unmount } = renderPanel();
    const [before] = yAxes(chart);

    dragYAxis(chart, 60);
    dragYAxis(chart, -200);
    act(() => {
      chart.getZr().handler.dispatch('dblclick', yAxisLabelsPoint(chart));
    });
    const [after] = yAxes(chart);
    unmount();

    expect(view(after)).toEqual(view(before));
  });

  it('moves only the axis of the dragged labels on a chart with a left and a right axis', () => {
    const right = { name: 'bytes', config: { unit: 'bytes', custom: { axisPlacement: 'right' } } };
    const { chart, unmount } = renderPanel(frameOf({}, [right]));
    const [left, rightBefore] = yAxes(chart);

    dragYAxis(chart, 60, 1);
    const [leftAfter, rightAfter] = yAxes(chart);
    unmount();

    expect(view(leftAfter)).toEqual(view(left));
    expect(rightAfter.min).toBeGreaterThan(rightBefore.min);
    expect(rightAfter.max - rightAfter.min).toBeCloseTo(rightBefore.max - rightBefore.min, 6);
  });

  it('moves a log axis in log space: the ratio of the limits stays', () => {
    const { chart, unmount } = renderPanel(frameOf({ custom: { scaleDistribution: { type: 'log', log: 10 } } }));
    const valueAt = (y: number) => Number(chart.convertFromPixel({ yAxisIndex: 0 }, y));
    const { zrY } = yAxisLabelsPoint(chart);
    const ratio = valueAt(zrY - 50) / valueAt(zrY + 50);
    const top = valueAt(zrY - 50);

    dragYAxis(chart, 60);
    const ratioAfter = valueAt(zrY - 50) / valueAt(zrY + 50);
    const topAfter = valueAt(zrY - 50);
    unmount();

    expect(topAfter).toBeGreaterThan(top);
    expect(ratioAfter).toBeCloseTo(ratio, 1);
  });
});
