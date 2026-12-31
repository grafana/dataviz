import { createTheme, dateTime, FieldType, getDefaultTimeRange, toDataFrame } from '@grafana/data';
import { prepareTimeline } from 'lib/grafana/timeline/prepareTimeline';
import { timelineChartModule } from './timeline';
import { type ChartContext } from './types';

jest.mock('lib/grafana/timeline/prepareTimeline', () => {
  const actual = jest.requireActual('lib/grafana/timeline/prepareTimeline');
  return { ...actual, prepareTimeline: jest.fn(actual.prepareTimeline) };
});

const theme = createTheme();
const timeRange = getDefaultTimeRange();

// One panel: its own frames array, as each panel gets from its query.
const panelContext = (): ChartContext =>
  ({
    frames: [
      toDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: [1, 2] },
          { name: 'state', type: FieldType.string, values: ['a', 'b'] },
        ],
      }),
    ],
    options: {},
    theme,
    timeRange,
  }) as unknown as ChartContext;

describe('timelineChartModule prepare cache', () => {
  beforeEach(() => jest.mocked(prepareTimeline).mockClear());

  it('keeps one entry per panel when two panels render in turn', () => {
    const first = panelContext();
    const second = panelContext();

    timelineChartModule.getDataIssue?.(first);
    timelineChartModule.getDataIssue?.(second);
    timelineChartModule.buildLegendItems(first, []);
    timelineChartModule.buildLegendItems(second, []);

    expect(prepareTimeline).toHaveBeenCalledTimes(2);
  });

  it('prepares the shared tooltip at the first hover, and once for all hovers', () => {
    const tooltip = timelineChartModule.getSyncedTooltip?.(panelContext());
    expect(prepareTimeline).not.toHaveBeenCalled();

    tooltip?.(1, Number);
    tooltip?.(2, Number);
    expect(prepareTimeline).toHaveBeenCalledTimes(1);
  });

  it('prepares again when the time range changes', () => {
    const ctx = panelContext();
    timelineChartModule.getDataIssue?.(ctx);
    timelineChartModule.getDataIssue?.({ ...ctx, timeRange: getDefaultTimeRange() });

    expect(prepareTimeline).toHaveBeenCalledTimes(2);
  });
});

describe('timelineChartModule status history axis bounds', () => {
  const buildStatusHistoryXAxis = (times: number[], values: Array<string | null>, from: number, to: number) => {
    const ctx = {
      frames: [
        toDataFrame({
          fields: [
            { name: 'time', type: FieldType.time, values: times },
            { name: 'state', type: FieldType.string, values },
          ],
        }),
      ],
      family: 'status-history',
      options: {},
      theme,
      timeZone: 'utc',
      timeRange: { from: dateTime(from), to: dateTime(to), raw: { from: 'now-1h', to: 'now' } },
    } as unknown as ChartContext;

    const option = timelineChartModule.buildOption(ctx, { isGrafanaLegend: true, plotWidth: 400, plotHeight: 200 });
    return option?.xAxis as { min?: number; max?: number };
  };

  it('keeps leading and trailing null samples inside the time axis bounds', () => {
    const step = 10;
    const times = [10, 20, 30, 40, 50];
    const values = [null, null, 'ok', null, null];
    const xAxis = buildStatusHistoryXAxis(times, values, 0, 60);

    expect(xAxis.min).toBe(times[0] - step / 2);
    expect(xAxis.max).toBe(times[times.length - 1] + step / 2);
  });

  it('pads the first and last sample by half an interval when all values are present', () => {
    const step = 10;
    const times = [10, 20, 30];
    const values = ['ok', 'warn', 'ok'];
    const xAxis = buildStatusHistoryXAxis(times, values, 0, 40);

    expect(xAxis.min).toBe(times[0] - step / 2);
    expect(xAxis.max).toBe(times[times.length - 1] + step / 2);
  });
});
