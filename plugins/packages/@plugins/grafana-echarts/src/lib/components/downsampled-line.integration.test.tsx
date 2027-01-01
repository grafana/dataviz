import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { act, render } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { getSeries } from 'lib/echarts/liveMark';
import { getChart } from 'test/canvas';
import { defaultTimeRange, getComponent, waitForFinished } from 'test/panel';
import { clickAt, dispatch, DISPATCH_SETTLE_MS, tooltipText } from 'test/tooltipPointer';

const ROWS = 3000;
const from = defaultTimeRange.from.valueOf();
const step = (defaultTimeRange.to.valueOf() - from) / ROWS;
const valueAt = (row: number) => row * 10 + ((row * 7) % 10);

const line = ({ shift = 0, length = ROWS, max }: { shift?: number; length?: number; max?: number } = {}) => {
  const rows = Array.from({ length }, (_, row) => row);
  return [
    toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: rows.map((row) => from + row * step) },
        { name: 'line', type: FieldType.number, values: rows.map((row) => valueAt(row + shift)), config: { max } },
      ],
    }),
  ];
};

const renderLine = async ({ frames = line(), mode = TooltipDisplayMode.Single, downsampling = true } = {}) => {
  const ui = (data: DataFrame[]) =>
    getComponent(
      data,
      'line',
      {
        animation: { enabled: false },
        editorMode: 'advanced',
        performance: { downsampling },
        tooltip: { mode, sort: SortOrder.None },
      },
      undefined,
      undefined,
      'cartesian'
    );
  const { container, rerender } = render(ui(frames));
  const chart = getChart(container).chart!;
  await waitForFinished(chart);
  const refresh = async (data: DataFrame[]) => {
    rerender(ui(data));
    await act(() => new Promise((resolve) => setTimeout(resolve, DISPATCH_SETTLE_MS)));
  };
  return { chart, refresh };
};

const pointAt = (chart: EChartsType, row: number): [number, number] => {
  const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, [from + row * step, valueAt(row)]);
  return [x, y];
};

const shownRow = (shift = 0) => Math.floor(Number(/line(\d+)/.exec(tooltipText())?.[1]) / 10) - shift;

const markedRows = (chart: EChartsType) => {
  const data = getSeries(chart as unknown as Parameters<typeof getSeries>[0])[0].getData();
  const marked: number[] = [];
  data.eachItemGraphicEl((_, index) => marked.push(data.getRawIndex(index)));
  return marked;
};

const touch = (chart: EChartsType, type: string, clientX: number, clientY: number) =>
  act(async () => {
    const point = { clientX, clientY, identifier: 0 };
    const touches = type === 'touchend' ? [] : [point];
    const event = new Event(type, { bubbles: true, cancelable: true });
    chart.getDom().dispatchEvent(Object.assign(event, { touches, changedTouches: [point] }));
    await new Promise((resolve) => setTimeout(resolve, DISPATCH_SETTLE_MS));
  });

describe('tooltip of a line with more rows than pixels', () => {
  it.each([true, false])(
    'follows the pointer with its marker at each pixel (Downsampling: %s)',
    async (downsampling) => {
      const { chart } = await renderLine({ downsampling });
      const [x, y] = pointAt(chart, 1000);

      for (let px = x; px < x + 10; px++) {
        await dispatch(chart, 'mousemove', px, y);
        expect(Math.abs(pointAt(chart, shownRow())[0] - px)).toBeLessThanOrEqual(1.5);
        expect(markedRows(chart)).toEqual([shownRow()]);
      }
    }
  );

  it('marks no other row than the row of the All tooltip', async () => {
    const { chart } = await renderLine({ mode: TooltipDisplayMode.Multi });
    const [x, y] = pointAt(chart, 1000);

    for (let px = x; px < x + 10; px++) {
      await dispatch(chart, 'mousemove', px, y);
      expect(Math.abs(pointAt(chart, shownRow())[0] - px)).toBeLessThanOrEqual(0.5);
      expect(markedRows(chart).filter((row) => row !== shownRow())).toEqual([]);
    }
  });

  it('pins on a click during which the pointer moves to another row', async () => {
    const { chart } = await renderLine({ downsampling: false });
    const [x, y] = pointAt(chart, 1000);
    await dispatch(chart, 'mousemove', x, y);
    await dispatch(chart, 'mousedown', x, y);
    await dispatch(chart, 'mousemove', x + 1, y);
    await dispatch(chart, 'mouseup', x + 1, y);
    await dispatch(chart, 'click', x + 1, y);
    const pinned = shownRow();
    expect(pinned).toBeGreaterThan(1000);

    await dispatch(chart, 'mousemove', ...pointAt(chart, 1500));
    expect(shownRow()).toBe(pinned);
  });

  it('hides above the fixed max, where the chart draws no marker', async () => {
    const { chart } = await renderLine({ frames: line({ max: valueAt(1500) }), downsampling: false });
    await dispatch(chart, 'mousemove', ...pointAt(chart, 1400));
    expect(tooltipText()).not.toBe('');

    await dispatch(chart, 'mousemove', pointAt(chart, 1600)[0], pointAt(chart, 1500)[1] + 1);
    expect(tooltipText()).toBe('');
  });

  it('moves the marker to the nearest drawn row when a refresh drops its row, and a click pins that row', async () => {
    const { chart, refresh } = await renderLine();
    const point = pointAt(chart, 1000);
    await dispatch(chart, 'mousemove', ...point);
    const hovered = shownRow();

    await refresh(line({ shift: 5 }));
    const [moved] = markedRows(chart);
    expect(Math.abs(moved - hovered)).toBeGreaterThan(0);
    expect(Math.abs(moved - hovered)).toBeLessThan(5);

    await clickAt(chart, ...point);
    expect(shownRow(5)).toBe(moved);
    expect(markedRows(chart)).toEqual([moved]);
  });

  it('marks no row when the new data ends before the hovered row', async () => {
    const { chart, refresh } = await renderLine();
    await dispatch(chart, 'mousemove', ...pointAt(chart, 2000));
    expect(markedRows(chart)).toHaveLength(1);

    await refresh(line({ length: 1000 }));
    expect(markedRows(chart)).toEqual([]);
  });

  it('pins the point under the pointer, not the old pin, on a click after a refresh', async () => {
    const { chart, refresh } = await renderLine();
    await dispatch(chart, 'mousemove', ...pointAt(chart, 1000));
    await clickAt(chart, ...pointAt(chart, 1000));
    await dispatch(chart, 'mousemove', ...pointAt(chart, 1500));
    expect(shownRow()).toBeLessThan(1100);

    await refresh(line());
    await clickAt(chart, ...pointAt(chart, 1500));
    expect(shownRow()).toBeGreaterThan(1400);
  });

  it('follows a touch drag with one marker after a refresh drops the pinned row', async () => {
    const { chart, refresh } = await renderLine();
    const [x, y] = pointAt(chart, 1000);
    await touch(chart, 'touchstart', x, y);
    await touch(chart, 'touchend', x, y);
    const pinned = markedRows(chart);
    expect(pinned).toEqual([shownRow()]);
    await refresh(line({ shift: 5 }));
    expect(markedRows(chart)).not.toEqual(pinned);

    await touch(chart, 'touchstart', x, y);
    for (let moved = 20; moved < 30; moved += 2) {
      await touch(chart, 'touchmove', x + moved, y);
      expect(markedRows(chart)).toEqual([shownRow(5)]);
    }
    expect(shownRow(5)).toBeGreaterThan(pinned[0] + 50);
  });
});
