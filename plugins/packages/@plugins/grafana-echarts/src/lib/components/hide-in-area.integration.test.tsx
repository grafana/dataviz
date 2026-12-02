import { FieldType, toDataFrame } from '@grafana/data';
import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { screen } from '@testing-library/react';
import { defaultTimeRange } from 'test/panel';
import { dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

// "Hide in area" on a time series, as core Time series (#72): the Tooltip switch removes the
// tooltip row and the Legend switch removes the legend item. The series still draws. The pointer
// goes through zrender's real pipeline (see `test/tooltipPointer.tsx`).

const from = defaultTimeRange.from.valueOf();
const step = (defaultTimeRange.to.valueOf() - from) / 4;
const times = [from + step, from + 2 * step, from + 3 * step];

const renderPanel = (hideMem: object) =>
  renderTooltipPanel({
    frames: [
      toDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: times },
          { name: 'cpu', type: FieldType.number, values: [10, 20, 30] },
          {
            name: 'mem',
            type: FieldType.number,
            values: [30, 20, 10],
            config: { custom: { hideFrom: { viz: false, ...hideMem } } },
          },
        ],
      }),
    ],
    seriesType: 'line',
    family: 'cartesian',
    options: { animation: { enabled: false }, tooltip: { mode: TooltipDisplayMode.Multi, sort: SortOrder.None } },
  });

/** Hover the second data point, where both series have the value 20. */
const hover = async (hideMem: object) => {
  const chart = await renderPanel(hideMem);
  const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, [times[1], 20]);
  await dispatch(chart, 'mousemove', x, y);
  return chart;
};

describe('time series "Hide in area"', () => {
  it('lists each series in the All tooltip when no switch is set', async () => {
    await hover({});
    expect(tooltipText()).toContain('cpu');
    expect(tooltipText()).toContain('mem');
  });

  it('drops the tooltip row with the Tooltip switch, and still draws the series', async () => {
    const chart = await hover({ tooltip: true });
    expect(tooltipText()).toContain('cpu');
    expect(tooltipText()).not.toContain('mem');
    expect(chart.getOption().series).toHaveLength(2);
  });

  it('drops the legend item with the Legend switch, and still draws the series', async () => {
    const chart = await renderPanel({ legend: true });
    expect(screen.getByText('cpu')).toBeInTheDocument();
    expect(screen.queryByText('mem')).not.toBeInTheDocument();
    expect(chart.getOption().series).toHaveLength(2);
  });
});
