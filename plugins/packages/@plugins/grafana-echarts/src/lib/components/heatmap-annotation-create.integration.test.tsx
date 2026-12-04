import { type PanelContext } from '@grafana/ui';
import { act, fireEvent, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { ANNOTATION_EDITOR_ATTR } from 'lib/components/annotations/AnnotationEditor';
import { leRowsFrame } from 'test/heatmapCanvas';
import { clickAt, dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

// Add an annotation from the binned heatmap, as core Heatmap (#598): the "Add annotation" button of
// a pinned cell tooltip, and ctrl/cmd + click. The cartesian suite is `annotation-create.integration.test.tsx`.

const renderPanel = (panelContext?: Partial<PanelContext>) =>
  renderTooltipPanel({
    frames: [leRowsFrame],
    seriesType: 'heatmap',
    family: 'heatmap',
    options: { animation: { enabled: false } },
    panelContext,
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
});
