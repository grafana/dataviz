import { type PanelContext } from '@grafana/ui';
import { act, fireEvent, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { ANNOTATION_EDITOR_ATTR } from 'lib/components/annotations/AnnotationEditor';
import { leRowsFrame } from 'test/heatmapCanvas';
import {
  clickAt,
  dispatch,
  type Modifiers,
  renderTooltipPanel,
  type TooltipPanelArgs,
  tooltipText,
} from 'test/tooltipPointer';

// Add an annotation from the binned heatmap, as core Heatmap (#598): the "Add annotation" button of
// a pinned cell tooltip, ctrl/cmd + click for a point, and ctrl/cmd + drag for a region. The cartesian
// suite is `annotation-create.integration.test.tsx`.

const renderPanel = (panelContext?: Partial<PanelContext>, panelProps?: TooltipPanelArgs['panelProps']) =>
  renderTooltipPanel({
    frames: [leRowsFrame],
    seriesType: 'heatmap',
    family: 'heatmap',
    options: { animation: { enabled: false } },
    panelContext,
    panelProps,
  });

/** A canvas pixel in the top rows at the second time, where each cell has a value. */
const cellPixel = (chart: EChartsType): [number, number] => [
  chart.convertToPixel({ xAxisIndex: 0 }, leRowsFrame.fields[0].values[1]),
  chart.getHeight() * 0.3,
];

const canAdd = (onAnnotationCreate = jest.fn()) => ({ canAddAnnotations: () => true, onAnnotationCreate });

describe('add an annotation from the heatmap', () => {
  it('shows "Add annotation" in a pinned cell tooltip when the user can add annotations', async () => {
    const chart = await renderPanel(canAdd());
    const [x, y] = cellPixel(chart);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);

    expect(screen.getByRole('button', { name: 'Add annotation' })).toBeInTheDocument();
  });

  it('does not show "Add annotation" when the user cannot add annotations', async () => {
    const chart = await renderPanel();
    const [x, y] = cellPixel(chart);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);

    expect(tooltipText()).not.toBe('');
    expect(screen.queryByRole('button', { name: 'Add annotation' })).toBeNull();
  });

  it('saves a point annotation at the time of a ctrl + click', async () => {
    const onAnnotationCreate = jest.fn();
    const chart = await renderPanel(canAdd(onAnnotationCreate));
    const [x, y] = cellPixel(chart);
    await clickAt(chart, x, y, { ctrlKey: true });

    expect(document.querySelector(`[${ANNOTATION_EDITOR_ATTR}]`)).not.toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), { target: { value: 'deploy' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    const time = Math.round(chart.convertFromPixel({ xAxisIndex: 0 }, x));
    expect(onAnnotationCreate).toHaveBeenCalledWith(expect.objectContaining({ from: time, to: time }));
  });

  /** Press, move and release, as a brush drag over the cells. */
  const drag = async (chart: EChartsType, fromX: number, toX: number, y: number, modifiers: Modifiers = {}) => {
    await dispatch(chart, 'mousemove', fromX, y, modifiers);
    await dispatch(chart, 'mousedown', fromX, y, modifiers);
    await dispatch(chart, 'mousemove', (fromX + toX) / 2, y, modifiers);
    await dispatch(chart, 'mousemove', toX, y, modifiers);
    await dispatch(chart, 'mouseup', toX, y, modifiers);
  };
  const timeAt = (chart: EChartsType, x: number) => Math.round(chart.convertFromPixel({ xAxisIndex: 0 }, x));

  it('saves a region annotation over the span of a ctrl + drag, and does not zoom', async () => {
    const onAnnotationCreate = jest.fn();
    const onChangeTimeRange = jest.fn();
    const chart = await renderPanel(canAdd(onAnnotationCreate), { onChangeTimeRange });
    const [x, y] = cellPixel(chart);
    await drag(chart, x, x + 60, y, { ctrlKey: true });

    expect(document.querySelector(`[${ANNOTATION_EDITOR_ATTR}]`)).not.toBeNull();
    expect(onChangeTimeRange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), { target: { value: 'incident' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });

    expect(onAnnotationCreate).toHaveBeenCalledWith(
      expect.objectContaining({ from: timeAt(chart, x), to: timeAt(chart, x + 60) })
    );
  });

  it('zooms on a plain drag, and opens no editor', async () => {
    const onChangeTimeRange = jest.fn();
    const chart = await renderPanel(canAdd(), { onChangeTimeRange });
    const [x, y] = cellPixel(chart);
    await drag(chart, x, x + 60, y);

    expect(document.querySelector(`[${ANNOTATION_EDITOR_ATTR}]`)).toBeNull();
    expect(onChangeTimeRange).toHaveBeenCalledWith({ from: timeAt(chart, x), to: timeAt(chart, x + 60) });
  });
});
