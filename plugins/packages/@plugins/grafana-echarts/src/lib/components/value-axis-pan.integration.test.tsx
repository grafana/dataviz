import { type DataFrame, DataFrameType, type FieldConfig, FieldType, toDataFrame } from '@grafana/data';
import { AXIS_OFFSET_STEP } from 'lib/echarts/axes/yAxes';
import { VizOrientation } from '@grafana/schema';
import { act, render, screen } from '@testing-library/react';
import { clickAt, dispatch, renderTooltipPanel, tooltipEl } from 'test/tooltipPointer';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { type EChartsType, getInstanceByDom } from 'lib/echarts/echarts';
import { AXIS_FONT_SIZE } from 'lib/echarts/options/base';
import { readGridRect } from 'lib/echarts/touchNav';
import { DEFAULT_LAYER_SELECTOR, readCanvasLayer } from 'test/canvas';
import { axisLabelYs } from 'test/heatmapCanvas';
import { defaultTimeRange, getComponent, height } from 'test/panel';
import { type SeriesType } from 'editor/types';
import { type PanelOptions } from 'types';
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

type Axis = {
  min: number;
  max: number;
  axisLabel: { customValues?: number[]; formatter?: (value: number) => string };
};
const yAxes = (chart: EChartsType) => chart.getOption().yAxis as Axis[];
/** The limits and the ticks of an axis. The other keys have the state of ECharts, for example the axis pointer. */
const view = ({ min, max, axisLabel }: Axis) => ({ min, max, ticks: axisLabel.customValues });

const renderPanel = (
  frame: DataFrame | DataFrame[] = frameOf(),
  { seriesType = 'line', options = {}, family = 'cartesian', panelHeight = height }: PanelSetup = {}
) => {
  const onChangeTimeRange = jest.fn();
  const panel = (frames: DataFrame[]) =>
    getComponent(
      frames,
      seriesType,
      { animation: { enabled: false }, ...options },
      undefined,
      { onChangeTimeRange, height: panelHeight },
      family
    );
  const { container, unmount, rerender } = render(panel([frame].flat()));
  const chart = getInstanceByDom(container.querySelector<HTMLElement>('[_echarts_instance_]')!)!;
  return { chart, onChangeTimeRange, unmount, rerender: (next: DataFrame) => rerender(panel([next])) };
};

interface PanelSetup {
  seriesType?: SeriesType;
  options?: Partial<PanelOptions>;
  family?: ChartFamily;
  panelHeight?: number;
}

/** A press on the canvas point `[zrX, zrY]`, then a drag down by `dragPixels` and a release. */
function dragFrom(chart: EChartsType, zrX: number, zrY: number, dragPixels: number, init: MouseEventInit = {}) {
  // zrender gives this object to the listeners as `event.event`, as it does with a native event.
  const press = Object.assign(new MouseEvent('mousedown', { clientY: zrY, ...init }), { zrX, zrY });
  act(() => {
    chart.getZr().handler.dispatch('mousedown', press);
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY + dragPixels }));
    document.dispatchEvent(new MouseEvent('mouseup', { clientY: zrY + dragPixels }));
  });
}

/** The limits of each y axis as the chart draws them, for an axis that fits the data. */
const drawnLimits = (chart: EChartsType) => {
  const grid = readGridRect(chart)!;
  return yAxes(chart).map((_axis, yAxisIndex) => ({
    min: Number(chart.convertFromPixel({ yAxisIndex }, grid.y + grid.height)),
    max: Number(chart.convertFromPixel({ yAxisIndex }, grid.y)),
  }));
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

  // Issue #1006: a drag with 200 series must not lay out and draw every series again on each mouse move.
  it('does not set the option on each move of a drag on a chart with 200 series', () => {
    const many = frameOf(
      {},
      Array.from({ length: 199 }, (_, i) => ({ name: `series${i}`, config: {} }))
    );
    const { chart, unmount } = renderPanel(many);
    const setOption = jest.spyOn(chart, 'setOption');
    const { zrX, zrY } = yAxisLabelsPoint(chart);

    act(() => {
      chart.getZr().handler.dispatch('mousedown', { zrX, zrY });
      for (const dy of [20, 40, 60]) {
        document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY + dy }));
      }
    });
    expect(setOption).not.toHaveBeenCalled();
    act(() => void document.dispatchEvent(new MouseEvent('mouseup', { clientY: zrY + 60 })));
    expect(setOption).toHaveBeenCalledTimes(1);
    setOption.mockRestore();
    unmount();
  });

  it('shows the moved y labels during the drag, and removes the picture on release', () => {
    const { chart, unmount } = renderPanel();
    const dom = chart.getDom();
    const own = Array.from(dom.querySelectorAll('canvas'));
    const [before] = yAxes(chart);
    const format = before.axisLabel.formatter ?? ((value: number) => String(value));
    const oldLabels = (before.axisLabel.customValues ?? []).map(format);
    const point = yAxisLabelsPoint(chart);
    const drawImage = jest.spyOn(CanvasRenderingContext2D.prototype, 'drawImage');

    act(() => {
      chart.getZr().handler.dispatch('mousedown', point);
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: point.zrY + 60 }));
    });
    const shown = Array.from(dom.querySelectorAll('span')).map((span) => span.textContent);
    expect(shown.length).toBeGreaterThan(1);
    expect(shown).not.toEqual(oldLabels);
    expect(drawImage).toHaveBeenCalled();
    drawImage.mockRestore();

    act(() => void document.dispatchEvent(new MouseEvent('mouseup', { clientY: point.zrY + 60 })));
    const [after] = yAxes(chart);
    const movedLabels = (after.axisLabel.customValues ?? []).map(format);
    const left = dom.querySelectorAll('span').length;
    const afterCanvases = Array.from(dom.querySelectorAll('canvas'));
    const opacities = own.map((canvas) => canvas.style.opacity);
    unmount();

    expect(shown).toEqual(movedLabels);
    expect(left).toBe(0);
    expect(afterCanvases).toEqual(own);
    expect(opacities).toEqual(own.map(() => ''));
  });

  // Review of #1006: the picture moves every series, so it is only for a chart with one y axis.
  it('sets the axis on each move and shows no picture on a chart with two y axes', () => {
    const right = { name: 'bytes', config: { unit: 'bytes', custom: { axisPlacement: 'right' } } };
    const { chart, unmount } = renderPanel(frameOf({}, [right]));
    const [leftBefore, rightBefore] = yAxes(chart).map(view);
    const point = yAxisLabelsPoint(chart);
    const setOption = jest.spyOn(chart, 'setOption');
    const drawImage = jest.spyOn(CanvasRenderingContext2D.prototype, 'drawImage');

    act(() => {
      chart.getZr().handler.dispatch('mousedown', point);
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: point.zrY + 30 }));
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: point.zrY + 60 }));
    });
    const spans = chart.getDom().querySelectorAll('span').length;
    const during = yAxes(chart).map(view);
    const updates = setOption.mock.calls.length;
    const previewDraws = drawImage.mock.calls.length;
    setOption.mockRestore();
    drawImage.mockRestore();
    act(() => void document.dispatchEvent(new MouseEvent('mouseup', { clientY: point.zrY + 60 })));
    const after = yAxes(chart).map(view);
    unmount();

    expect(spans).toBe(0);
    expect(previewDraws).toBe(0);
    expect(updates).toBe(2);
    expect(during[0].min).toBeGreaterThan(leftBefore.min);
    expect(during[1]).toEqual(rightBefore);
    expect(after[1]).toEqual(rightBefore);
  });

  // Review of #1006: clear only the width of the old labels, so the axis name stays in the picture.
  it('keeps the axis name in the picture during a drag', () => {
    const { chart, unmount } = renderPanel(frameOf({ custom: { axisLabel: 'My axis' } }));
    const dom = chart.getDom();
    const nameEvent = readCanvasLayer(dom, DEFAULT_LAYER_SELECTOR).find(
      (event) => event.type === 'fillText' && event.props?.text === 'My axis'
    );
    expect(nameEvent).toBeDefined();
    const grid = readGridRect(chart)!;
    const point = yAxisLabelsPoint(chart);
    const clearRect = jest.spyOn(CanvasRenderingContext2D.prototype, 'clearRect');

    act(() => {
      chart.getZr().handler.dispatch('mousedown', point);
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: point.zrY + 60 }));
    });
    const clears = clearRect.mock.calls.map((call) => call.slice(0, 4));
    clearRect.mockRestore();
    unmount();

    // The picture clears the plot and the old labels; the clear of the labels starts after the axis name.
    expect(clears).toHaveLength(2);
    const [, labelClear] = clears;
    expect(labelClear[0]).toBeGreaterThan((nameEvent!.transform?.[4] ?? 0) + AXIS_FONT_SIZE);
    expect(labelClear[0] + labelClear[2]).toBeLessThanOrEqual(grid.x);
  });

  // Review of #1006: the labels of the picture are where ECharts draws them on the right side too.
  it('draws the picture labels where ECharts draws the labels of a right axis', () => {
    const { chart, unmount } = renderPanel(frameOf({ custom: { axisPlacement: 'right' } }));
    const dom = chart.getDom();
    const point = yAxisLabelsPoint(chart);
    act(() => {
      chart.getZr().handler.dispatch('mousedown', point);
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: point.zrY + 60 }));
    });
    const shown = Array.from(dom.querySelectorAll('span')).map((span) => ({
      text: span.textContent,
      left: parseFloat(span.style.left),
    }));
    act(() => void document.dispatchEvent(new MouseEvent('mouseup', { clientY: point.zrY + 60 })));
    const grid = readGridRect(chart)!;
    const events = readCanvasLayer(dom, DEFAULT_LAYER_SELECTOR);
    const lastClear = events.map((event) => event.type).lastIndexOf('clearRect');
    const drawn = events
      .slice(lastClear === -1 ? 0 : lastClear)
      .filter((event) => event.type === 'fillText' && (event.transform?.[4] ?? 0) > grid.x + grid.width)
      .map((event) => ({ text: String(event.props?.text), x: event.transform?.[4] ?? 0 }));
    unmount();

    expect(shown.length).toBeGreaterThan(1);
    for (const span of shown) {
      const label = drawn.find((candidate) => candidate.text === span.text);
      expect(label).toBeDefined();
      expect(Math.abs(span.left - label!.x)).toBeLessThan(0.05);
    }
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
    const [before] = drawnLimits(chart);

    dragYAxis(chart, 60);
    const [after] = yAxes(chart);
    unmount();

    expect(after.max).toBeGreaterThan(before.max);
    // To 5%: the limits before the pan are from the px of the grid edges.
    expect(after.max / after.min / (before.max / before.min)).toBeCloseTo(1, 1);
  });

  // Review of #994, finding 2: with no tick list, ECharts draws a label at each limit, on the adjacent label.
  it('draws no label on another label after a pan of a bar axis', () => {
    const { chart, unmount } = renderPanel(frameOf({ unit: 'bytes' }), { seriesType: 'bar' });
    dragYAxis(chart, -50);
    const grid = readGridRect(chart)!;
    // The labels of the y axis are the text to the left of the plot grid. zrender puts the position of a text in
    // the transform.
    const labelYs = axisLabelYs(
      readCanvasLayer(chart.getDom(), DEFAULT_LAYER_SELECTOR).filter((event) => event.transform[4] < grid.x)
    ).map(({ y }) => y);
    unmount();

    expect(labelYs.length).toBeGreaterThan(2);
    const gaps = labelYs.slice(1).map((y, i) => y - labelYs[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(AXIS_FONT_SIZE);
    // A label of a limit is not at the tick step from the adjacent label.
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(2);
  });

  // Finding 3: a label can be wider than the step between two axes.
  it('pans from the edge of the chart, on the outer axis of a side', () => {
    const { chart, unmount } = renderPanel(frameOf({ unit: 'ms', decimals: 4 }));
    const [before] = yAxes(chart);
    // The labels are wider than the step, so the edge of the chart is more than one step from the grid.
    expect(readGridRect(chart)!.x).toBeGreaterThan(AXIS_OFFSET_STEP + 1);

    dragFrom(chart, 1, yAxisLabelsPoint(chart).zrY, 60);
    const [after] = yAxes(chart);
    unmount();

    expect(after.min).toBeGreaterThan(before.min);
  });

  // Finding 5: the offset of a second axis on the same side.
  it('moves only the axis of the dragged labels on a chart with two left axes', () => {
    const second = { name: 'bytes', config: { unit: 'bytes', custom: { axisPlacement: 'left' } } };
    const { chart, unmount } = renderPanel(frameOf({ custom: { axisPlacement: 'left' } }, [second]));
    const before = yAxes(chart).map(view);

    dragYAxis(chart, 60, 1);
    const outer = yAxes(chart).map(view);
    dragYAxis(chart, 60, 0);
    const inner = yAxes(chart).map(view);
    unmount();

    expect(outer[0]).toEqual(before[0]);
    expect(outer[1].min).toBeGreaterThan(before[1].min);
    expect(inner[1]).toEqual(outer[1]);
    expect(inner[0].min).toBeGreaterThan(before[0].min);
  });

  // Finding 5: an axis with no labels has no pan. The hidden axis is the first axis of the option.
  it('moves the visible axis, and not a hidden axis at the same position', () => {
    const visible = { name: 'bytes', config: { unit: 'bytes' } };
    const { chart, unmount } = renderPanel(frameOf({ custom: { axisPlacement: 'hidden' } }, [visible]));
    const before = yAxes(chart).map(view);

    dragFrom(chart, 1, readGridRect(chart)!.y + 50, 60);
    const after = yAxes(chart).map(view);
    unmount();

    expect(after[0]).toEqual(before[0]);
    expect(after[1].min).toBeGreaterThan(before[1].min);
  });

  // Finding 5: only a value axis on the left or the right has a pan, and only a cartesian chart.
  const categoryFrame = toDataFrame({
    fields: [
      { name: 'host', type: FieldType.string, values: ['a', 'b', 'c', 'd'] },
      { name: 'cpu', type: FieldType.number, values: [10, 40, 20, 50] },
    ],
  });
  // A heatmap with a line on a value axis at the right. Without the family gate, that axis has a pan.
  const heatmapFrames = [
    toDataFrame({
      meta: { type: DataFrameType.HeatmapRows },
      fields: [
        frameOf().fields[0],
        { name: 'low', type: FieldType.number, values: [5, 6, 7, 8] },
        { name: 'high', type: FieldType.number, values: [9, 10, 11, 12] },
      ],
    }),
    frameOf({ unit: 'bytes', custom: { seriesType: 'line' } }),
  ];
  it.each<[string, DataFrame | DataFrame[], PanelSetup]>([
    ['horizontal bars', categoryFrame, { seriesType: 'bar', options: { orientation: VizOrientation.Horizontal } }],
    ['a heatmap', heatmapFrames, { seriesType: 'heatmap', family: 'heatmap' }],
    ['a preview', frameOf(), { options: { isPreview: true } }],
  ])('does not pan %s', (_name, frame, setup) => {
    const { chart, unmount } = renderPanel(frame, setup);
    type Limits = Array<{ min?: unknown; max?: unknown }> | undefined;
    const limits = (list: Limits) => (list ?? []).map(({ min, max }) => [typeof min, min, typeof max, max]);
    const axes = () => [limits(chart.getOption().xAxis as Limits), limits(chart.getOption().yAxis as Limits)];
    const before = axes();
    // The test is only for a chart with an axis.
    expect(before.flat().length).toBeGreaterThan(0);
    const grid = readGridRect(chart);

    const cursor = jest.spyOn(chart.getZr(), 'setCursorStyle');
    for (const x of [1, 20, 40, chart.getWidth() - 1]) {
      const y = grid ? grid.y + grid.height / 2 : height / 2;
      const move = Object.assign(new MouseEvent('mousemove'), { zrX: x, zrY: y });
      act(() => chart.getZr().handler.dispatch('mousemove', move));
      dragFrom(chart, x, y, 60);
    }
    const after = axes();
    unmount();

    expect(after).toEqual(before);
    // The labels show no grab cursor.
    expect(cursor).not.toHaveBeenCalledWith('grab');
  });

  // Finding 5: a moved range can have one tick, which gives no step.
  it('keeps the ticks in the range after many pans of a short axis', () => {
    // The axis of this panel has two ticks, and one tick after some of the pans.
    const { chart, unmount } = renderPanel(frameOf(), { panelHeight: 100 });
    const outOfRange: number[][] = [];

    for (let pan = 0; pan < 30; pan++) {
      dragYAxis(chart, 5);
      const [{ min, max, axisLabel }] = yAxes(chart);
      const ticks = axisLabel.customValues ?? [];
      if (ticks.length === 0 || ticks.some((tick) => tick < min || tick > max)) {
        outOfRange.push(ticks);
      }
    }
    unmount();

    expect(outOfRange).toEqual([]);
  });

  // Finding 7.
  it('does not pan with the right mouse button', () => {
    const { chart, unmount } = renderPanel();
    const [before] = yAxes(chart);
    const { zrX, zrY } = yAxisLabelsPoint(chart);

    dragFrom(chart, zrX, zrY, 60, { button: 2 });
    const [after] = yAxes(chart);
    unmount();

    expect(view(after)).toEqual(view(before));
  });

  // Finding 8: the limits of the drag are for the old data.
  it('stops the drag when new data comes, and shows the range of the new data', () => {
    const newData = toDataFrame({
      fields: [frameOf().fields[0], { name: 'cpu', type: FieldType.number, values: [1000, 4000, 2000, 5000] }],
    });
    const fresh = renderPanel(newData);
    const expected = view(yAxes(fresh.chart)[0]);
    fresh.unmount();
    const { chart, unmount, rerender } = renderPanel();
    const { zrX, zrY } = yAxisLabelsPoint(chart);

    act(() => {
      chart.getZr().handler.dispatch('mousedown', { zrX, zrY });
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY + 30 }));
    });
    rerender(newData);
    act(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY + 60 }));
      document.dispatchEvent(new MouseEvent('mouseup', { clientY: zrY + 60 }));
    });
    const afterDrag = view(yAxes(chart)[0]);
    act(() => {
      chart.getZr().handler.dispatch('dblclick', yAxisLabelsPoint(chart));
    });
    const afterReset = view(yAxes(chart)[0]);
    unmount();

    expect(afterDrag).toEqual(expected);
    expect(afterReset).toEqual(expected);
  });
});

// Review of #994, finding 1: the tooltip of the last point stays open when the pointer goes to the y-axis labels,
// and each click in the chart pins an open tooltip.
describe('the tooltip and the y-axis labels', () => {
  const hoverPoint = async () => {
    const frame = frameOf();
    const chart = await renderTooltipPanel({
      frames: [frame],
      seriesType: 'line',
      family: 'cartesian',
      options: { animation: { enabled: false } },
      panelContext: { canAddAnnotations: () => true, onAnnotationCreate: jest.fn() },
    });
    const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, [frame.fields[0].values[1], 40]);
    // The press comes directly after the hover, so the tooltip of the point is open at the press.
    await dispatch(chart, 'mousemove', x, y);
    // The pointer helpers have the chart type of the `echarts` package.
    const { zrX, zrY } = yAxisLabelsPoint(chart as unknown as EChartsType);
    expect(tooltipEl()).not.toBeNull();
    return { chart, zrX, zrY };
  };
  const release = () => act(() => void document.dispatchEvent(new MouseEvent('mouseup')));

  it('hides the open tooltip on a press of the labels', async () => {
    const { chart, zrX, zrY } = await hoverPoint();

    await dispatch(chart, 'mousedown', zrX, zrY);
    release();

    expect(tooltipEl()).toBeNull();
  });

  it('pins no tooltip on a click of the labels', async () => {
    const { chart, zrX, zrY } = await hoverPoint();

    await clickAt(chart, zrX, zrY);
    release();

    expect(tooltipEl()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add annotation' })).toBeNull();
  });
});
