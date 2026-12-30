import { type DataFrame, type FieldConfig, FieldType, type PanelProps, toDataFrame } from '@grafana/data';
import { ScaleDistribution } from '@grafana/schema';
import { act, render, waitFor } from '@testing-library/react';
import { fromSymlog } from 'lib/echarts/axes/symlog';
import { getInstanceByDom } from 'lib/echarts/echarts';
import { getPlotRect } from 'lib/echarts/plotArea';
import { doubleClickPlot } from 'test/doubleClick';
import { getComponent } from 'test/panel';
import { dispatch } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

// A drag on the plot of a scatter with a number x axis zooms the x axis and the y axes to the dragged rectangle, as
// core XY chart (`drag: { setScale: true }`), and a double click resets them (#1068). The pointer goes through the
// real pipeline of zrender and the ECharts brush.
// https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/xychart/scatter.ts

const xyFrame = (x: FieldConfig = {}, y: FieldConfig = {}, values = [5, 8, 30, 20]) =>
  toDataFrame({
    fields: [
      { name: 'duration', type: FieldType.number, values: [1, 2, 10, 20], config: x },
      { name: 'size', type: FieldType.number, values, config: y },
      { name: 'load', type: FieldType.number, values: [100, 300, 200, 400], config: { unit: 'percent' } },
    ],
  });

const renderScatter = (frame: DataFrame = xyFrame(), options: Partial<PanelOptions> = {}) => {
  const onChangeTimeRange = jest.fn();
  const panel = (next: DataFrame, props: Partial<PanelProps<PanelOptions>>) =>
    getComponent([next], 'scatter', { animation: { enabled: false }, ...options }, undefined, props, 'cartesian');
  const first = panel(frame, { onChangeTimeRange });
  const { container, rerender } = render(first);
  const chart = getInstanceByDom(container.querySelector<HTMLElement>('[_echarts_instance_]')!)!;
  return {
    chart,
    onChangeTimeRange,
    refresh: (next: DataFrame) => act(() => rerender(panel(next, { onChangeTimeRange }))),
    // The same props with a new size: the panel gets no new data.
    resize: async (width: number, height: number) => {
      rerender(panel(frame, { ...first.props.children.props, width, height }));
      await waitFor(() => expect(chart.getWidth()).toBe(width));
    },
  };
};

type Chart = ReturnType<typeof renderScatter>['chart'];

/** The values between two parts of the plot, on the x axis and on the two y axes. The parts of y are from the top. */
const rangeOf = (chart: Chart, [x0, x1] = [0, 1], [y0, y1] = [0, 1]) => {
  const { x, y, width, height } = getPlotRect(chart)!;
  const at = (axis: { xAxisIndex: number } | { yAxisIndex: number }, px: number) =>
    Number(chart.convertFromPixel(axis, px));
  const values = (yAxisIndex: number) => [at({ yAxisIndex }, y + height * y1), at({ yAxisIndex }, y + height * y0)];
  return [at({ xAxisIndex: 0 }, x + width * x0), at({ xAxisIndex: 0 }, x + width * x1), ...values(0), ...values(1)];
};

/** Drags from one point of the plot to another. The points are parts of the width and of the height. */
const drag = async (chart: Chart, from: [number, number], to: [number, number]) => {
  const { x, y, width, height } = getPlotRect(chart)!;
  const target = chart as unknown as Parameters<typeof dispatch>[0];
  const at = ([left, top]: [number, number]): [number, number] => [x + width * left, y + height * top];
  await dispatch(target, 'mousemove', ...at(from));
  await dispatch(target, 'mousedown', ...at(from));
  await dispatch(target, 'mousemove', ...at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]));
  await dispatch(target, 'mousemove', ...at(to));
  await dispatch(target, 'mouseup', ...at(to));
};

const expectRange = (actual: number[], expected: number[]) =>
  expected.forEach((value, i) => expect(actual[i] / value).toBeCloseTo(1, 6));

/** The numbers of the axis labels that the chart draws with `unit`, from low to high. */
const drawnLabels = (chart: Chart, unit: string) =>
  chart
    .getZr()
    .storage.getDisplayList(true)
    .map((element) => String('text' in element.style ? element.style.text : ''))
    .filter((text) => text.endsWith(unit))
    .map(parseFloat)
    .sort((a, b) => a - b);

const scale = (type: ScaleDistribution): FieldConfig => ({
  custom: { scaleDistribution: { type, log: 10, linearThreshold: 1 } },
});

describe('drag zoom of a chart with a number x axis', () => {
  it.each<[string, DataFrame]>([
    ['linear', xyFrame()],
    ['log', xyFrame(scale(ScaleDistribution.Log), scale(ScaleDistribution.Log))],
    ['symlog', xyFrame(scale(ScaleDistribution.Symlog), scale(ScaleDistribution.Symlog))],
  ])('shows the dragged rectangle on %s axes, and keeps the time range', async (_name, frame) => {
    const { chart, onChangeTimeRange } = renderScatter(frame);
    const dragged = rangeOf(chart, [0.25, 0.5], [0.2, 0.6]);

    await drag(chart, [0.25, 0.2], [0.5, 0.6]);

    expectRange(rangeOf(chart), dragged);
    expect(onChangeTimeRange).not.toHaveBeenCalled();
  });

  it('zooms with a drag to the left and up', async () => {
    const { chart } = renderScatter();
    const dragged = rangeOf(chart, [0.25, 0.5], [0.2, 0.6]);
    await drag(chart, [0.5, 0.6], [0.25, 0.2]);
    expectRange(rangeOf(chart), dragged);
  });

  it('keeps the y ranges on a level drag', async () => {
    const { chart } = renderScatter();
    const dragged = rangeOf(chart, [0.25, 0.75]);
    await drag(chart, [0.25, 0.5], [0.75, 0.5]);
    expectRange(rangeOf(chart), dragged);
  });

  it('gives a zoomed y axis the ticks of its new range', async () => {
    const { chart } = renderScatter();
    await drag(chart, [0.25, 0.4], [0.5, 0.5]);
    const [, , min, max] = rangeOf(chart);
    const [{ axisTick }] = chart.getOption().yAxis as Array<{ axisTick: { customValues: number[] } }>;
    expect(axisTick.customValues.length).toBeGreaterThan(2);
    axisTick.customValues.forEach((tick) => expect(tick >= min && tick <= max).toBe(true));
  });

  // The range between two powers of the base has no tick, so the axis shows the labels of its two ends.
  it.each([ScaleDistribution.Log, ScaleDistribution.Symlog])(
    'shows labels on the x axis and the y axis after a zoom between two powers of a %s scale',
    async (type) => {
      const { chart } = renderScatter(xyFrame({ ...scale(type), unit: 'ms' }, { ...scale(type), unit: 'watt' }));
      await drag(chart, [0.6, 0.1], [0.9, 0.4]);

      // A symlog axis has the range in symlog positions.
      const valueOf = (end: number) => (type === ScaleDistribution.Symlog ? fromSymlog(end, 1) : end);
      const [xMin, xMax, yMin, yMax] = rangeOf(chart).map(valueOf);
      const near = (values: number[]) => values.map((value) => expect.closeTo(value, 0));
      expect(drawnLabels(chart, ' ms')).toEqual(near([xMin, xMax]));
      expect(drawnLabels(chart, ' W')).toEqual(near([yMin, yMax]));
    }
  );

  it.each<[string, FieldConfig]>([
    ['the range that fits the data', {}],
    ['Min and Max', { min: 0.5, max: 40 }],
    ['Soft min and Soft max', { custom: { axisSoftMin: -20, axisSoftMax: 60 } }],
  ])('shows %s again on a double click after two zooms', async (_name, config) => {
    const { chart, onChangeTimeRange } = renderScatter(xyFrame(config, config));
    const before = rangeOf(chart);
    await drag(chart, [0.25, 0.25], [0.75, 0.75]);
    await drag(chart, [0.25, 0.25], [0.75, 0.75]);
    expect(rangeOf(chart)).not.toEqual(before);

    doubleClickPlot(chart);

    expect(rangeOf(chart)).toEqual(before);
    expect(onChangeTimeRange).not.toHaveBeenCalled();
  });

  it('keeps the zoom after a resize', async () => {
    const { chart, resize } = renderScatter();
    await drag(chart, [0.25, 0.25], [0.75, 0.75]);
    const zoomed = rangeOf(chart);

    await resize(900, 600);

    expectRange(rangeOf(chart), zoomed);
  });

  // The Manual mapping gives a number x axis also to a frame with a time field.
  it('zooms the axes and not the time range with a Manual series mapping', async () => {
    const { fields } = xyFrame();
    const time = { name: 'time', type: FieldType.time, values: [1, 2, 3, 4].map((i) => 1783140694497 + i) };
    const { chart, onChangeTimeRange } = renderScatter(toDataFrame({ fields: [time, ...fields] }), {
      mapping: 'manual',
      series: ['size', 'load'].map((y) => ({
        frame: { matcher: { id: 'byIndex', options: 0 } },
        x: { matcher: { id: 'byName', options: 'duration' } },
        y: { matcher: { id: 'byName', options: y } },
      })),
    });
    const dragged = rangeOf(chart, [0.25, 0.5], [0.2, 0.6]);

    await drag(chart, [0.25, 0.2], [0.5, 0.6]);

    expectRange(rangeOf(chart), dragged);
    expect(onChangeTimeRange).not.toHaveBeenCalled();
  });

  it('shows the full range of new data, as core', async () => {
    const next = xyFrame({}, {}, [6, 9, 40, 25]);
    const { chart, refresh } = renderScatter();
    await drag(chart, [0.25, 0.25], [0.75, 0.75]);

    refresh(next);

    const { xAxis, yAxis } = renderScatter(next).chart.getOption();
    const limits = (axes: unknown) => (axes as Array<{ min?: number; max?: number }>).map(({ min, max }) => [min, max]);
    expect(limits(chart.getOption().xAxis)).toEqual(limits(xAxis));
    expect(limits(chart.getOption().yAxis)).toEqual(limits(yAxis));
  });
});
