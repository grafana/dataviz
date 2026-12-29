import { type DataFrame, dateTimeFormat } from '@grafana/data';
import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { render, waitFor } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { type CanvasRenderingContext2DEvent } from 'jest-canvas-mock';
import { getChart, readLayeredCanvasEvents } from 'test/canvas';
import { defaultTimeRange, getComponent, waitForFinished } from 'test/panel';
import { singleLaneFrame, stringsFrame, statusGridFrame, timelineCanvasOptions } from 'test/timelineCanvas';
import { clickAt, dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { CROSSHAIR_COLOR } from 'lib/echarts/tooltip/option';

// The timeline tooltip modes, driven through zrender's real pointer pipeline (see
// `test/tooltipPointer.tsx`). The All tooltip lists each lane at the hovered time,
// as core's `StateTimelineTooltip` in Multi mode.

const renderPanel = (mode: TooltipDisplayMode, family: ChartFamily = 'timeline', frame = stringsFrame()) =>
  renderTooltipPanel({
    frames: [frame],
    seriesType: 'custom',
    family,
    options: timelineCanvasOptions({ tooltip: { mode, sort: SortOrder.None } }),
  });

/** Hover lane A, 10 minutes after the first row: lane A is OK, lane B is ERROR there. */
const hoverFirstRow = async (chart: EChartsType) => {
  const time = defaultTimeRange.from.valueOf() + 10 * 60 * 1000;
  const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [time, 0.2]);
  await dispatch(chart, 'mousemove', x, y);
};

const from = defaultTimeRange.from.valueOf();
const MINUTE = 60 * 1000;
const LANE_A = 0.2;
const LANE_B = 0.8;
const BETWEEN_LANES = 0.5;

const timeAt = (minutes: number) => dateTimeFormat(from + minutes * MINUTE, { timeZone: 'utc' });

const pixelAt = (chart: EChartsType, minutes: number, lane: number) =>
  chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [from + minutes * MINUTE, lane]);

const hover = async (chart: EChartsType, minutes: number, lane: number) => {
  const [x, y] = pixelAt(chart, minutes, lane);
  await dispatch(chart, 'mousemove', x, y);
  return tooltipText();
};

const crosshairXs = (chart: EChartsType): number[] => {
  chart.getZr().flush();
  const xs: number[] = [];
  let crosshair = false;
  for (const event of readLayeredCanvasEvents(chart.getDom()).defaultEvents) {
    if (event.type === 'strokeStyle') {
      crosshair = event.props.value === CROSSHAIR_COLOR;
    } else if (event.type === 'stroke' && crosshair) {
      const [start, end] = (event.props.path as CanvasRenderingContext2DEvent[])
        .filter(({ type }) => type === 'moveTo' || type === 'lineTo')
        .map(({ props }) => props as { x: number; y: number });
      if (start && end && start.x === end.x) {
        xs.push(start.x);
      }
    }
  }
  return xs;
};

describe('state timeline tooltip', () => {
  it('lists the state of each lane at the hovered time in the All tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    await hoverFirstRow(chart);
    expect(tooltipText()).toContain('server A');
    expect(tooltipText()).toContain('OK');
    expect(tooltipText()).toContain('server B');
    expect(tooltipText()).toContain('ERROR');
  });

  it('lists only the hovered bar in the Single tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Single);
    await hoverFirstRow(chart);
    expect(tooltipText()).toContain('server A');
    expect(tooltipText()).not.toContain('server B');
  });

  it('shows the states at the pointer in the second half of a bar in the All tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    expect(await hover(chart, 75, LANE_A)).toBe(`${timeAt(40)}server AWARNserver BOK`);
  });

  it('changes the All tooltip where the pointer crosses the start of a state', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    expect(await hover(chart, 79, LANE_A)).toBe(`${timeAt(40)}server AWARNserver BOK`);
    expect(await hover(chart, 81, LANE_A)).toBe(`${timeAt(80)}server AERRORserver BOK`);
  });

  it('shows the start of the state of the hovered lane in the All tooltip header', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    expect(await hover(chart, 75, LANE_B)).toBe(`${timeAt(60)}server AWARNserver BOK`);
  });

  it('shows the start of the state of the first lane in the All tooltip header between the lanes', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    expect(await hover(chart, 75, BETWEEN_LANES)).toBe(`${timeAt(40)}server AWARNserver BOK`);
  });

  it('shows the start of the state of the first lane in the All tooltip header in a gap of the hovered lane', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    expect(await hover(chart, 55, LANE_B)).toBe(`${timeAt(40)}server AWARN`);
  });

  it('draws the All crosshair at the pointer, not at the start of the nearest bar', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    const [x, y] = pixelAt(chart, 75, LANE_A);
    await dispatch(chart, 'mousemove', x, y);
    const xs = crosshairXs(chart);
    expect(xs.length).toBeGreaterThan(0);
    expect(Math.abs(xs[xs.length - 1] - x)).toBeLessThanOrEqual(1);
  });

  it('pins the All tooltip with the states at the pointer', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    const [x, y] = pixelAt(chart, 75, LANE_B);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);
    expect(await hover(chart, 85, LANE_A)).toContain(`${timeAt(60)}server AWARNserver BOK`);
  });

  it('pins the All tooltip from a click between the lanes', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    const [x, y] = pixelAt(chart, 75, BETWEEN_LANES);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);
    expect(await hover(chart, 85, LANE_A)).toContain(`${timeAt(40)}server AWARNserver BOK`);
  });

  it('hides the All tooltip outside the plot', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    expect(await hover(chart, 75, LANE_A)).toBe(`${timeAt(40)}server AWARNserver BOK`);
    const [, y] = pixelAt(chart, 75, LANE_A);
    await dispatch(chart, 'mousemove', 1, y);
    expect(tooltipText()).toBe('');
  });

  it('shows the states at the pointer again when the data changes', async () => {
    const panel = (frame: DataFrame) =>
      getComponent(
        [frame],
        'custom',
        timelineCanvasOptions({ tooltip: { mode: TooltipDisplayMode.Multi, sort: SortOrder.None } }),
        undefined,
        undefined,
        'timeline'
      );
    const { container, rerender } = render(panel(stringsFrame()));
    const chart = getChart(container).chart!;
    await waitForFinished(chart);
    expect(await hover(chart, 75, LANE_A)).toBe(`${timeAt(40)}server AWARNserver BOK`);

    rerender(panel(singleLaneFrame()));

    await waitFor(() => expect(tooltipText()).toBe(`${timeAt(40)}server AWARN`));
  });
});

describe('status history tooltip', () => {
  it('lists the cell of each lane at the hovered time in the All tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi, 'status-history', statusGridFrame());
    await hover(chart, 20, LANE_A);
    for (const lane of ['api', 'db', 'cache']) {
      expect(tooltipText()).toContain(lane);
    }
  });

  it('shows the cells at the pointer and the sample time in the second half of a cell in the All tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi, 'status-history', statusGridFrame());
    expect(await hover(chart, 25, LANE_A)).toBe(`${timeAt(20)}api20db55cache5`);
  });

  it('hides the All tooltip between two cells', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi, 'status-history', statusGridFrame());
    expect(await hover(chart, 25, LANE_A)).toBe(`${timeAt(20)}api20db55cache5`);
    expect(await hover(chart, 30, LANE_A)).toBe('');
  });
});
