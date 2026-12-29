import { type DataFrame } from '@grafana/data';
import { type PanelContext, PanelContextProvider } from '@grafana/ui';
import { render } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { ANNOTATION_EDITOR_ATTR } from 'lib/components/annotations/AnnotationEditor';
import { TimeDragContext } from 'lib/components/TimeDragContext';
import React from 'react';
import { getChart } from 'test/canvas';
import { denseCellsFrame, leRowsFrame } from 'test/heatmapCanvas';
import { getComponent, waitForFinished } from 'test/panel';
import { dispatch, type Modifiers, renderTooltipPanel, type TooltipPanelArgs } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

type Point = [time: number, y: number];

const MINUTE = 60_000;
const [firstTime] = leRowsFrame.fields[0].values;
const from = firstTime + 10 * MINUTE;
const to = firstTime + 70 * MINUTE;

const renderPanel = (
  options: Partial<PanelOptions>,
  args: Pick<TooltipPanelArgs, 'panelContext' | 'panelProps'>,
  frame: DataFrame = leRowsFrame
) =>
  renderTooltipPanel({
    frames: [frame],
    seriesType: 'heatmap',
    family: 'heatmap',
    options: { animation: { enabled: false }, ...options },
    ...args,
  });

const drag = async (chart: EChartsType, start: Point, end: Point, modifiers: Modifiers = {}) => {
  const [x0, y0] = chart.convertToPixel('grid', start);
  const [x1, y1] = chart.convertToPixel('grid', end);
  await dispatch(chart, 'mousemove', x0, y0, modifiers);
  await dispatch(chart, 'mousedown', x0, y0, modifiers);
  await dispatch(chart, 'mousemove', (x0 + x1) / 2, (y0 + y1) / 2, modifiers);
  await dispatch(chart, 'mousemove', x1, y1, modifiers);
  await dispatch(chart, 'mouseup', x1, y1, modifiers);
};

const editor = () => document.querySelector(`[${ANNOTATION_EDITOR_ATTR}]`);
const near = (value: number) => expect.closeTo(value, 6);

describe('the selection mode of the heatmap', () => {
  describe('in a host that takes selections', () => {
    it.each<[PanelOptions['selectionMode'], object]>([
      [undefined, { x: { from, to } }],
      ['x', { x: { from, to } }],
      ['y', { y: { from: near(-0.5), to: near(1.75) } }],
      ['xy', { x: { from, to }, y: { from: near(-0.5), to: near(1.75) } }],
    ])('gives the selection of the mode %s to the host, and does not zoom', async (selectionMode, expected) => {
      const onSelectRange = jest.fn();
      const onChangeTimeRange = jest.fn();
      const chart = await renderPanel(
        { selectionMode },
        { panelContext: { onSelectRange }, panelProps: { onChangeTimeRange } }
      );

      await drag(chart, [from, 2.75], [to, 0.5]);

      expect(onSelectRange.mock.calls).toEqual([[[expected]]]);
      expect(onChangeTimeRange).not.toHaveBeenCalled();
    });

    it('gives the bottom edge first on a reversed axis', async () => {
      const onSelectRange = jest.fn();
      const chart = await renderPanel(
        { selectionMode: 'y', yAxis: { reverse: true } },
        { panelContext: { onSelectRange } }
      );

      await drag(chart, [from, 0.5], [to, 2.75]);

      expect(onSelectRange.mock.calls).toEqual([[[{ y: { from: near(1.75), to: near(-0.5) } }]]]);
    });

    it('gives the values of a numeric axis', async () => {
      const onSelectRange = jest.fn();
      const chart = await renderPanel({ selectionMode: 'y' }, { panelContext: { onSelectRange } }, denseCellsFrame(2));

      await drag(chart, [from, 3], [to, 6]);

      expect(onSelectRange.mock.calls).toEqual([[[{ y: { from: near(3), to: near(6) } }]]]);
    });

    it('does not take the ctrl drag of an annotation', async () => {
      const onSelectRange = jest.fn();
      const chart = await renderPanel(
        { selectionMode: 'xy' },
        { panelContext: { onSelectRange, canAddAnnotations: () => true } }
      );

      await drag(chart, [from, 2.75], [to, 0.5], { ctrlKey: true });

      expect(editor()).not.toBeNull();
      expect(onSelectRange).not.toHaveBeenCalled();
    });

    it('gives no selection while the host is busy', async () => {
      const onSelectRange = jest.fn();
      const onChangeTimeRange = jest.fn();
      const context: Partial<PanelContext> = { onSelectRange, canAddAnnotations: () => true };
      const { container } = render(
        <PanelContextProvider value={context as PanelContext}>
          <TimeDragContext.Provider value={null}>
            {getComponent([leRowsFrame], 'heatmap', { selectionMode: 'xy' }, {}, { onChangeTimeRange }, 'heatmap')}
          </TimeDragContext.Provider>
        </PanelContextProvider>
      );
      const chart = getChart(container).chart!;
      await waitForFinished(chart);
      const brushEnd = jest.fn();
      chart.on('brushEnd', brushEnd);

      await drag(chart, [from, 2.75], [to, 0.5]);

      expect(brushEnd).toHaveBeenCalledWith(expect.objectContaining({ areas: [expect.anything()] }));
      expect(onSelectRange).not.toHaveBeenCalled();
      expect(onChangeTimeRange).not.toHaveBeenCalled();
    });
  });

  describe('in a dashboard', () => {
    it('zooms to the time part of a rectangle', async () => {
      const onChangeTimeRange = jest.fn();
      const chart = await renderPanel({ selectionMode: 'xy' }, { panelProps: { onChangeTimeRange } });

      await drag(chart, [from, 2.75], [to, 0.5]);

      expect(onChangeTimeRange.mock.calls).toEqual([[{ from, to }]]);
    });

    it.each<[string, PanelOptions['selectionMode'], Point]>([
      ['a Y band', 'y', [to, 0.5]],
      ['a time band with almost no width', 'x', [from + MINUTE, 0.5]],
      ['a rectangle with almost no width', 'xy', [from + MINUTE, 0.5]],
    ])('keeps the time range for %s', async (_, selectionMode, end) => {
      const onChangeTimeRange = jest.fn();
      const chart = await renderPanel({ selectionMode }, { panelProps: { onChangeTimeRange } });
      const brushEnd = jest.fn();
      chart.on('brushEnd', brushEnd);

      await drag(chart, [from, 2.75], end);

      expect(brushEnd).toHaveBeenCalledWith(expect.objectContaining({ areas: [expect.anything()] }));
      expect(onChangeTimeRange).not.toHaveBeenCalled();
    });

    it('opens the annotation form for a ctrl drag with almost no width', async () => {
      const canAddAnnotations = () => true;
      const chart = await renderPanel({ selectionMode: 'xy' }, { panelContext: { canAddAnnotations } });

      await drag(chart, [from, 2.75], [from + MINUTE, 0.5], { ctrlKey: true });

      expect(editor()).not.toBeNull();
    });

    it('opens no annotation form for a ctrl drag over a Y range', async () => {
      const canAddAnnotations = () => true;
      const chart = await renderPanel({ selectionMode: 'y' }, { panelContext: { canAddAnnotations } });
      const brushEnd = jest.fn();
      chart.on('brushEnd', brushEnd);

      await drag(chart, [from, 2.75], [to, 0.5], { ctrlKey: true });

      expect(brushEnd).toHaveBeenCalledWith(expect.objectContaining({ areas: [expect.anything()] }));
      expect(editor()).toBeNull();
    });
  });
});
