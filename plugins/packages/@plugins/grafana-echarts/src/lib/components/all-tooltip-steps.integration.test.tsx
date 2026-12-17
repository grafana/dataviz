import { FieldType, toDataFrame } from '@grafana/data';
import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { type EChartsType } from 'echarts';
import { defaultTimeRange } from 'test/panel';
import { dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

const MINUTE = 60_000;
const from = defaultTimeRange.from.valueOf();

const denseTimes = [0, 10, 20, 30, 40, 50, 60].map((minute) => from + minute * MINUTE);
const denseValues = [20, 21, 23, 27, 31, 36, 42];
const sparseTimes = [from, from + 60 * MINUTE];
const sparseValues = [50, 60];

const frames = [
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: denseTimes },
      { name: 'dense', type: FieldType.number, values: denseValues },
    ],
  }),
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: sparseTimes },
      { name: 'sparse', type: FieldType.number, values: sparseValues },
    ],
  }),
];

const gapFrame = (minutes: number[]) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: minutes.map((minute) => from + minute * MINUTE) },
      { name: 'gap', type: FieldType.number, values: [10, null, 20] },
    ],
  });

const renderPanel = (args: { frames?: typeof frames; tooltip?: TooltipDisplayMode } = {}) =>
  renderTooltipPanel({
    frames: args.frames ?? frames,
    seriesType: 'line',
    family: 'cartesian',
    options: {
      animation: { enabled: false },
      tooltip: { mode: args.tooltip ?? TooltipDisplayMode.Multi, sort: SortOrder.None },
    },
  });

const hoverDense = async (chart: EChartsType, minute: number) => {
  const index = minute / 10;
  const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, [denseTimes[index], denseValues[index]]);
  await dispatch(chart, 'mousemove', minute === 0 ? x + 1 : x, y);
};

describe('All tooltip of series with different time steps', () => {
  it.each([
    [0, 20, 50],
    [10, 21, 50],
    [20, 23, 50],
    [30, 27, 50],
    [40, 31, 60],
    [50, 36, 60],
    [60, 42, 60],
  ])('lists both series at %i minutes with each nearest value', async (minute, denseValue, sparseValue) => {
    const chart = await renderPanel();

    await hoverDense(chart, minute);

    expect(tooltipText()).toContain(`dense${denseValue}`);
    expect(tooltipText()).toContain(`sparse${sparseValue}`);
  });

  it('uses the nearest dense time for both series between the dense points', async () => {
    const chart = await renderPanel();
    const x = chart.convertToPixel({ xAxisIndex: 0 }, from + 32 * MINUTE);
    const [, y] = chart.convertToPixel({ seriesIndex: 0 }, [denseTimes[3], denseValues[3]]);

    await dispatch(chart, 'mousemove', x, y);

    expect(tooltipText()).toContain('dense27');
    expect(tooltipText()).toContain('sparse50');
  });

  it('keeps the Single tooltip to the nearest series', async () => {
    const chart = await renderPanel({ tooltip: TooltipDisplayMode.Single });

    await hoverDense(chart, 10);

    expect(tooltipText()).toContain('dense21');
    expect(tooltipText()).not.toContain('sparse');
  });

  it('shows a real point within 15 px of a null gap', async () => {
    const chart = await renderPanel({ frames: [gapFrame([0, 5, 10])] });
    const hoverAtMinute = async (minute: number) => {
      const x = chart.convertToPixel({ xAxisIndex: 0 }, from + minute * MINUTE);
      const [, y] = chart.convertToPixel({ seriesIndex: 0 }, [from, 10]);
      await dispatch(chart, 'mousemove', x, y);
    };

    await hoverAtMinute(4.8);
    expect(tooltipText()).toContain('gap10');
    expect(tooltipText()).not.toContain('gap20');

    await hoverAtMinute(5.2);
    expect(tooltipText()).toContain('gap20');
    expect(tooltipText()).not.toContain('gap10');
  });

  it('leaves out a series whose only real points are beyond 15 px of a null gap', async () => {
    const chart = await renderPanel({ frames: [gapFrame([0, 50, 100])] });
    const x = chart.convertToPixel({ xAxisIndex: 0 }, from + 50 * MINUTE);
    const [, y] = chart.convertToPixel({ seriesIndex: 0 }, [from, 10]);

    await dispatch(chart, 'mousemove', x, y);

    expect(tooltipText()).toBe('');
  });
});
