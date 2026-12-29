import { DataHoverClearEvent, DataHoverEvent, EventBusSrv, FieldType, toDataFrame } from '@grafana/data';
import { act, render } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { getChart } from 'test/canvas';
import { getComponent, waitForFinished } from 'test/panel';
import { clickAt, dispatch, tooltipEl } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

const frame = (teams = ['Team A', 'Team B', 'Team C']) =>
  toDataFrame({
    fields: [
      { name: 'team', type: FieldType.string, values: teams },
      { name: 'Speed', type: FieldType.number, values: [80, 60, 70] },
      { name: 'Power', type: FieldType.number, values: [70, 90, 50] },
      { name: 'Range', type: FieldType.number, values: [60, 50, 85] },
    ],
  });

// ZRender internals that are not in the public typings: the hover state and the position of an element.
interface StateEl {
  hoverState?: number;
  x?: number;
  y?: number;
  traverse?(cb: (el: StateEl) => void): void;
}

const rowEl = (chart: EChartsType, dataIndex: number) =>
  (
    chart as unknown as {
      getModel(): { getSeriesByIndex(i: number): { getData(): { getItemGraphicEl(i: number): StateEl } } };
    }
  )
    .getModel()
    .getSeriesByIndex(0)
    .getData()
    .getItemGraphicEl(dataIndex);

/** The hover state of each row: 0 normal, 1 blur (dimmed), 2 emphasis. */
const rowStates = (chart: EChartsType) =>
  [0, 1, 2].map((dataIndex) => {
    const el = rowEl(chart, dataIndex);
    let state = el.hoverState ?? 0;
    // A radar row is a group. Its polygon, line and symbols hold the state.
    el.traverse?.((child) => {
      state = Math.max(state, child.hoverState ?? 0);
    });
    return state;
  });

const renderPanel = async (seriesType: 'radar' | 'parallel', teams?: string[]) => {
  const eventBus = new EventBusSrv();
  const options: Partial<PanelOptions> = { animation: { enabled: false } };
  const { container } = render(
    getComponent([frame(teams)], seriesType, options, undefined, { eventBus }, 'multivariate')
  );
  const { chart } = getChart(container);
  await waitForFinished(chart);
  return { chart: chart!, eventBus };
};

describe('multivariate row highlight', () => {
  it.each(['radar', 'parallel'] as const)(
    'highlights one %s row and dims the other rows on a legend hover',
    async (seriesType) => {
      const { chart, eventBus } = await renderPanel(seriesType);
      expect(rowStates(chart)).toEqual([0, 0, 0]);

      await act(async () => {
        eventBus.publish(new DataHoverEvent({ point: {}, dataId: 'Team B' }));
      });
      expect(rowStates(chart)).toEqual([1, 2, 1]);

      await act(async () => {
        eventBus.publish(new DataHoverClearEvent());
      });
      expect(rowStates(chart)).toEqual([0, 0, 0]);
    }
  );

  // The legend hover gives only the name, so each row with the name is highlighted.
  it.each(['radar', 'parallel'] as const)(
    'highlights each %s row that has the name of the legend row',
    async (seriesType) => {
      const { chart, eventBus } = await renderPanel(seriesType, ['Team A', 'Team B', 'Team A']);

      await act(async () => {
        eventBus.publish(new DataHoverEvent({ point: {}, dataId: 'Team A' }));
      });
      expect(rowStates(chart)).toEqual([2, 1, 2]);

      await act(async () => {
        eventBus.publish(new DataHoverClearEvent());
      });
      expect(rowStates(chart)).toEqual([0, 0, 0]);
    }
  );

  it('keeps the highlight on the row of a pinned radar tooltip', async () => {
    const { chart } = await renderPanel('radar');
    // The first symbol of a row is a point on its polygon.
    const symbolOf = (dataIndex: number) => {
      const symbols: StateEl[] = [];
      rowEl(chart, dataIndex).traverse?.((child) => {
        if (child.x != null && child.y != null && (child.x !== 0 || child.y !== 0)) {
          symbols.push(child);
        }
      });
      return [symbols[0].x!, symbols[0].y!] as const;
    };
    const [x, y] = symbolOf(0);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);
    expect(tooltipEl()).not.toBeNull();
    expect(rowStates(chart)).toEqual([2, 1, 1]);

    // The cursor moves to an empty area, then to a different row.
    await dispatch(chart, 'mousemove', 1, 1);
    expect(rowStates(chart)).toEqual([2, 1, 1]);
    const [otherX, otherY] = symbolOf(1);
    await dispatch(chart, 'mousemove', otherX, otherY);
    expect(rowStates(chart)).toEqual([2, 1, 1]);
  });
});
