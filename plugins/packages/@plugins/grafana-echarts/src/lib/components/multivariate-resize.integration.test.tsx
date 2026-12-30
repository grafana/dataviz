import { FieldType, toDataFrame } from '@grafana/data';
import { act, render, waitFor } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { type PanelOptions } from 'types';

const frame = () =>
  toDataFrame({
    fields: [
      { name: 'team', type: FieldType.string, values: ['Team A', 'Team B', 'Team C'] },
      { name: 'Speed', type: FieldType.number, values: [80, 60, 70] },
      { name: 'Power', type: FieldType.number, values: [70, 90, 50] },
      { name: 'Range', type: FieldType.number, values: [60, 50, 85] },
    ],
  });

const axisModel = (chart: EChartsType, index: number) =>
  (
    chart as unknown as {
      getModel: () => {
        getComponent: (mainType: string, index: number) => { getActiveState: (value: number) => string };
      };
    }
  )
    .getModel()
    .getComponent('parallelAxis', index);

// A panel resize rebuilds the option only for radar. Parallel uses ECharts' own
// resize layout, which keeps the range selected on an axis.
describe('multivariate panel resize', () => {
  it('keeps the selected range on a parallel axis', async () => {
    const data = [frame()];
    const options: Partial<PanelOptions> = { animation: { enabled: false } };
    const panel = (overrides = {}) => getComponent(data, 'parallel', options, undefined, overrides, 'multivariate');
    const start = panel({ width: 400, height: 300 });
    const { container, rerender } = render(start);
    const { chart } = getChart(container);
    await waitForFinished(chart);

    act(() => {
      chart!.dispatchAction({ type: 'axisAreaSelect', parallelAxisIndex: 0, intervals: [[65, 75]] });
    });
    expect(axisModel(chart!, 0).getActiveState(70)).toBe('active');
    expect(axisModel(chart!, 0).getActiveState(60)).toBe('inactive');

    const widthBefore = chart!.getWidth();
    rerender(panel({ ...(start.props.children.props as object), width: 300 }));
    await waitFor(() => expect(chart!.getWidth()).toBeLessThan(widthBefore));

    expect(axisModel(chart!, 0).getActiveState(70)).toBe('active');
    expect(axisModel(chart!, 0).getActiveState(60)).toBe('inactive');
  });
});
