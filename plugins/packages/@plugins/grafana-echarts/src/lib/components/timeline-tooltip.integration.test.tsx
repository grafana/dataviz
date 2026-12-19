import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { type EChartsType } from 'echarts';
import { defaultTimeRange } from 'test/panel';
import { stringsFrame, statusGridFrame, timelineCanvasOptions } from 'test/timelineCanvas';
import { dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';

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

/** Hover lane A, `minutes` after the first row. */
const hoverAt = async (chart: EChartsType, minutes: number) => {
  const time = defaultTimeRange.from.valueOf() + minutes * 60 * 1000;
  const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [time, 0.2]);
  await dispatch(chart, 'mousemove', x, y);
};

/** Hover lane A, 10 minutes after the first row: lane A is OK, lane B is ERROR there. */
const hoverFirstRow = (chart: EChartsType) => hoverAt(chart, 10);

describe('state timeline tooltip', () => {
  it('lists the state of each lane at the hovered time in the All tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    await hoverFirstRow(chart);
    expect(tooltipText()).toContain('server A');
    expect(tooltipText()).toContain('OK');
    expect(tooltipText()).toContain('server B');
    expect(tooltipText()).toContain('ERROR');
  });

  it('keeps the pointer time in the second half of a bar, and puts the state start in the header', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi);
    await hoverAt(chart, 15);
    const text = tooltipText();
    expect(text).toContain('2026-07-04 03:51:34');
    expect(text).toContain('server AOK');
    expect(text).toContain('server BERROR');
  });

  it('lists only the hovered bar in the Single tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Single);
    await hoverFirstRow(chart);
    expect(tooltipText()).toContain('server A');
    expect(tooltipText()).not.toContain('server B');
  });
});

describe('status history tooltip', () => {
  it('lists the cell of each lane at the hovered time in the All tooltip', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi, 'status-history', statusGridFrame());
    await hoverFirstRow(chart);
    for (const lane of ['api', 'db', 'cache']) {
      expect(tooltipText()).toContain(lane);
    }
  });

  it('uses the sample cell after its middle, with the sample time in the header', async () => {
    const chart = await renderPanel(TooltipDisplayMode.Multi, 'status-history', statusGridFrame());
    await hoverAt(chart, 5);
    const text = tooltipText();
    expect(text).toContain('2026-07-04 03:51:34');
    expect(text).toContain('api10');
    expect(text).toContain('db50');
    expect(text).toContain('cache5');
  });
});
