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
import { dragXAxis } from 'test/xAxisDrag';
import { dragYAxis, yAxisLabelsPoint } from 'test/yAxisDrag';
import { showAxisRange } from './hooks/useTimeAxisPan';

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

const previewSelector = 'canvas[_echarts_instance_]';
const manySeries = Array.from({ length: 199 }, (_, i) => ({ name: `series ${i}`, config: {} }));

type Axis = { min: number; max: number; axisLabel: { customValues?: number[] } };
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

  it('moves the labels during a drag of 200 series and draws the series once on release', () => {
    const { chart, onChangeTimeRange, unmount } = renderPanel(frameOf({}, manySeries));
    const { zrX, zrY } = yAxisLabelsPoint(chart);
    const [before] = yAxes(chart);
    const perPixel = (before.max - before.min) / readGridRect(chart)!.height;
    const dom = chart.getDom();
    const original = Array.from(dom.querySelectorAll('canvas'));
    const draw = jest.spyOn(chart, 'setOption');
    const move = (dy: number) => {
      act(() => {
        document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY + dy }));
      });
      return axisLabelYs(readCanvasLayer(dom, previewSelector)).filter(({ text }) => /^\d+$/.test(text));
    };

    act(() => chart.getZr().handler.dispatch('mousedown', { zrX, zrY }));
    const first = move(20);
    const second = move(60);
    expect(draw).not.toHaveBeenCalled();
    expect(first.length).toBeGreaterThan(1);
    expect(second).not.toEqual(first);
    act(() => {
      document.dispatchEvent(new MouseEvent('mouseup', { clientY: zrY + 60 }));
    });

    expect(draw).toHaveBeenCalledTimes(1);
    const [after] = yAxes(chart);
    expect(Math.abs(after.min - (before.min + 60 * perPixel))).toBeLessThan(perPixel);
    expect(after.max - after.min).toBeCloseTo(before.max - before.min, 6);
    const released = axisLabelYs(readCanvasLayer(dom, DEFAULT_LAYER_SELECTOR)).filter(({ text }) => /^\d+$/.test(text));
    expect(second).toEqual(released);
    expect(onChangeTimeRange).not.toHaveBeenCalled();
    expect(Array.from(dom.querySelectorAll('canvas'))).toEqual(original);
    expect(original.every((canvas) => !canvas.style.opacity)).toBe(true);
    draw.mockRestore();
    unmount();
  });

  it('keeps newly visible points and brings back clipped points on a reverse drag', () => {
    const { chart, unmount } = renderPanel(frameOf({ min: 0, max: 480 }, manySeries));
    const [before] = yAxes(chart);
    const picture = jest.spyOn(chart, 'renderToCanvas');
    const y = (value: number) => Number(chart.convertToPixel({ yAxisIndex: 0 }, value));
    const low = y(100);
    dragYAxis(chart, 120);
    const high = y(500);
    // The first pan reveals 500 and puts 100 below the plot.
    const [panned] = yAxes(chart);
    expect(before.max).toBeLessThan(500);
    expect(panned.max).toBeGreaterThan(500);
    expect(panned.min).toBeGreaterThan(100);
    const { zrX, zrY } = yAxisLabelsPoint(chart);
    act(() => {
      chart.getZr().handler.dispatch('mousedown', { zrX, zrY });
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY - 100 }));
    });
    const images = readCanvasLayer(chart.getDom(), previewSelector).filter((e) => e.type === 'drawImage');
    act(() => {
      document.dispatchEvent(new MouseEvent('mouseup', { clientY: zrY - 100 }));
    });
    // Each point is in only one of the two pictures. Both must match the chart on release.
    expect(images).toHaveLength(2);
    const previewY = (index: number, pixel: number) => {
      const image = images.find((event) => event.props?.img === picture.mock.results[index].value)!;
      return image.transform[5] + image.transform[3] * (Number(image.props?.dy) + pixel);
    };
    expect(previewY(0, low)).toBeCloseTo(y(100));
    expect(previewY(1, high)).toBeCloseTo(y(500));
    act(() => chart.getZr().handler.dispatch('dblclick', yAxisLabelsPoint(chart)));
    expect(view(yAxes(chart)[0])).toEqual(view(before));
    picture.mockRestore();
    unmount();
  });

  it('keeps a short y drag live when a pending x pan is restored during the drag', () => {
    const { chart, onChangeTimeRange, unmount } = renderPanel(frameOf({}, manySeries));
    const [before] = yAxes(chart);
    dragXAxis(chart, 60, height);
    const [time] = chart.getOption().xAxis as Axis[];
    expect(time.min).not.toBe(from);

    const { zrX, zrY } = yAxisLabelsPoint(chart);
    act(() => {
      chart.getZr().handler.dispatch('mousedown', { zrX, zrY });
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY + 2 }));
    });
    expect(chart.getDom().querySelector(previewSelector)).toBeNull();
    expect(chart.getOption().xAxis).toMatchObject([{ min: time.min, max: time.max }]);

    // A host that returns no data restores the previous time range before the release.
    act(() => {
      showAxisRange(chart, { from, to }, 'utc', chart.getWidth());
      document.dispatchEvent(new MouseEvent('mouseup', { clientY: zrY + 4 }));
    });
    expect(view(yAxes(chart)[0])).toEqual(view(before));
    expect(onChangeTimeRange).toHaveBeenCalledTimes(1);
    unmount();
  });

  it.each([false, true])('leaves a 4 px drag unchanged with many series (second axis: %s)', (second) => {
    const right = { name: 'bytes', config: { unit: 'bytes', custom: { axisPlacement: 'right' } } };
    const { chart, unmount } = renderPanel(frameOf({}, second ? [...manySeries, right] : manySeries));
    const before = yAxes(chart).map(view);
    const draw = jest.spyOn(chart, 'setOption');
    dragYAxis(chart, 4);
    expect(yAxes(chart).map(view)).toEqual(before);
    // With two axes the series of the other axis stay in place, so the chart draws each move.
    expect(draw.mock.calls.length > 0).toBe(second);
    draw.mockRestore();
    unmount();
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
  it.each([frameOf(), frameOf({}, manySeries)])('stops the drag on refresh (case %#)', (frame) => {
    const newData = toDataFrame({
      fields: [frameOf().fields[0], { name: 'cpu', type: FieldType.number, values: [1000, 4000, 2000, 5000] }],
    });
    const fresh = renderPanel(newData);
    const expected = view(yAxes(fresh.chart)[0]);
    fresh.unmount();
    const { chart, unmount, rerender } = renderPanel(frame);
    const { zrX, zrY } = yAxisLabelsPoint(chart);

    act(() => {
      chart.getZr().handler.dispatch('mousedown', { zrX, zrY });
      document.dispatchEvent(new MouseEvent('mousemove', { clientY: zrY + 30 }));
    });
    rerender(newData);
    expect(chart.getDom().querySelector(previewSelector)).toBeNull();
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
