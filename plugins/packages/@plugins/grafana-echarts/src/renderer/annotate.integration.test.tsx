// The Add annotation check of the viz contract (`delivery.14`): the test acts as the App, with the real pointer
// pipeline of ECharts (see `test/tooltipPointer.tsx`).
import { type AnnotateRequest, type RenderHandle, type RenderOptions } from '@grafana/viz-contract/renderer-api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { ANNOTATION_EDITOR_ATTR } from 'lib/components/annotations/AnnotationEditor';
import { ANNOTATION_SERIES_ID } from 'lib/echarts/options/annotations';
import { getChart } from 'test/canvas';
import { fixtureSpec } from 'test/rendererFixtures';
import { clickAt, dispatch, type Modifiers, tooltipText } from 'test/tooltipPointer';
import { render } from './index';
import { annotateMessage } from './messages';
import { ANNOTATE_TIMEOUT_MS } from './registry';

/** The handles of a test. Each one is destroyed before the DOM is cleared, so React unmounts its portals first. */
const handles: RenderHandle[] = [];

/** Draws `set` and waits for the first final state. */
async function draw(set: string, options: RenderOptions = {}) {
  const el = document.createElement('div');
  el.style.width = '600px';
  el.style.height = '300px';
  document.body.appendChild(el);
  const handle = render(el, fixtureSpec(set), options);
  handles.push(handle);
  await waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
  return { el, handle, chart: getChart(el).chart! };
}

/** Draws `prometheus-line` with `onAnnotate`, and gives the pixels of two times of the plot area. */
async function drawWithAnnotate(options: RenderOptions = {}) {
  const onAnnotate = jest.fn<void, [AnnotateRequest]>();
  const drawn = await draw('prometheus-line', { onAnnotate, ...options });
  const { from, to } = (fixtureSpec('prometheus-line').data as { range: { from: number; to: number } }).range;
  const pixel = (time: number) => Number(drawn.chart.convertToPixel({ xAxisIndex: 0 }, time));
  const x1 = pixel(from + (to - from) / 3);
  const x2 = pixel(from + (2 * (to - from)) / 3);
  /** The `id` of the last `AnnotateRequest`. */
  const lastId = () => onAnnotate.mock.calls.at(-1)![0].id;
  return { ...drawn, onAnnotate, x1, x2, y: 150, lastId };
}

const form = (): HTMLElement | null => document.querySelector<HTMLElement>(`[${ANNOTATION_EDITOR_ATTR}]`);
const textField = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Description' });
const setText = (text: string) => fireEvent.change(textField(), { target: { value: text } });
const clickSave = () => act(async () => fireEvent.click(within(form()!).getByRole('button', { name: /^Sav/ })));
const alertText = () => screen.queryByRole('alert')?.textContent ?? '';

/** The time at a canvas x, as the Renderer rounds it. */
const timeAt = (chart: EChartsType, x: number) => Math.round(Number(chart.convertFromPixel({ xAxisIndex: 0 }, x)));

/** The times of the annotation lines that the chart draws. */
function shownTimes(chart: EChartsType): number[] {
  const series = (
    chart.getOption().series as Array<{ id?: string; markLine?: { data: Array<{ xAxis: number }> } }>
  ).find((item) => item.id === ANNOTATION_SERIES_ID);
  return (series?.markLine?.data ?? []).map((line) => line.xAxis);
}

/** Press, move and release, as a brush drag. */
const drag = async (chart: EChartsType, fromX: number, toX: number, y: number, modifiers: Modifiers = {}) => {
  await dispatch(chart, 'mousemove', fromX, y, modifiers);
  await dispatch(chart, 'mousedown', fromX, y, modifiers);
  await dispatch(chart, 'mousemove', (fromX + toX) / 2, y, modifiers);
  await dispatch(chart, 'mousemove', toX, y, modifiers);
  await dispatch(chart, 'mouseup', toX, y, modifiers);
};

/** Pins the tooltip at a point of the plot area. */
const pin = async (chart: EChartsType, x: number, y: number) => {
  await dispatch(chart, 'mousemove', x, y);
  await clickAt(chart, x, y);
  expect(tooltipText()).not.toBe('');
};

/** Saves the form, and makes `annotateTimeoutMs` pass with the clock of the test. */
const saveAndTimeOut = async () => {
  jest.useFakeTimers();
  await clickSave();
  await act(async () => {
    jest.advanceTimersByTime(ANNOTATE_TIMEOUT_MS);
  });
  jest.useRealTimers();
};

let consoleError: jest.SpyInstance;
beforeEach(() => {
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  act(() => handles.splice(0).forEach((handle) => handle.destroy()));
  consoleError.mockRestore();
  document.body.innerHTML = '';
});

// contract-rule: delivery.14
describe('Add annotation', () => {
  // contract-rule: renderer.66
  it('opens the form at the time of the pinned tooltip with its Add annotation button', async () => {
    const { chart, onAnnotate, handle, x1, y, lastId } = await drawWithAnnotate();
    await pin(chart, x1, y);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add annotation' })));
    expect(form()).not.toBeNull();
    await waitFor(() => expect(tooltipText()).toBe(''));

    setText('Deploy');
    await clickSave();
    expect(onAnnotate.mock.calls).toEqual([
      [{ id: expect.any(String), time: timeAt(chart, x1), text: 'Deploy', tags: [] }],
    ]);
    // `renderer.56`: the form closes and the chart shows the annotation.
    await act(async () => handle.setAnnotated(lastId(), true));
    expect(form()).toBeNull();
    expect(shownTimes(chart)).toEqual([timeAt(chart, x1)]);
  });

  // The binned heatmap draws annotations, so `renderer.56` holds for it also.
  it('adds an annotation on a heatmap, and the heatmap shows it', async () => {
    const onAnnotate = jest.fn<void, [AnnotateRequest]>();
    const { chart, handle } = await draw('smoke-heatmap', { onAnnotate });
    const x = chart.getWidth() / 2;
    await clickAt(chart, x, 150, { ctrlKey: true });
    expect(form()).not.toBeNull();

    setText('Deploy');
    await clickSave();
    expect(onAnnotate.mock.calls).toEqual([
      [{ id: expect.any(String), time: timeAt(chart, x), text: 'Deploy', tags: [] }],
    ]);
    await act(async () => handle.setAnnotated(onAnnotate.mock.calls[0][0].id, true));
    expect(form()).toBeNull();
    expect(shownTimes(chart)).toEqual([timeAt(chart, x)]);
  });

  // contract-rule: renderer.49
  it.each<[string, string, boolean]>([
    ['with no onAnnotate', 'prometheus-line', false],
    ['on a chart with no time axis', 'smoke-histogram', true],
    // The Ctrl and Cmd gestures use the time brush of the chart, and the stream chart has none.
    ['on a streamgraph, which has a time axis but no time brush', 'smoke-streamgraph', true],
  ])('shows no Add annotation UI %s', async (_name, set, withAnnotate) => {
    const { chart } = await draw(set, withAnnotate ? { onAnnotate: jest.fn() } : {});
    await dispatch(chart, 'mousemove', 300, 150);
    await clickAt(chart, 300, 150);
    expect(screen.queryByRole('button', { name: 'Add annotation' })).toBeNull();
    await clickAt(chart, 300, 150, { ctrlKey: true });
    expect(form()).toBeNull();
  });

  // contract-rule: renderer.50
  // contract-rule: renderer.51
  it('opens the form with a Ctrl or Cmd click or drag only', async () => {
    const { chart, onAnnotate, x1, x2, y } = await drawWithAnnotate();
    await clickAt(chart, x1, y);
    expect(form()).toBeNull();
    await drag(chart, x1, x2, y);
    expect(form()).toBeNull();

    await clickAt(chart, x1, y, { ctrlKey: true });
    const opened = within(form()!);
    expect(textField()).toBeInTheDocument();
    expect(opened.getByPlaceholderText('Add tags')).toBeInTheDocument();
    expect(opened.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(opened.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    fireEvent.click(opened.getByRole('button', { name: 'Cancel' }));

    await drag(chart, x1, x2, y, { metaKey: true });
    setText('Incident');
    await clickSave();
    expect(onAnnotate.mock.calls).toEqual([
      [{ id: expect.any(String), time: timeAt(chart, x1), timeEnd: timeAt(chart, x2), text: 'Incident', tags: [] }],
    ]);
  });

  // contract-rule: renderer.52
  it('moves the open form to a new point with its text, but not while it is busy', async () => {
    const { chart, onAnnotate, x1, x2, y } = await drawWithAnnotate();
    await clickAt(chart, x1, y, { ctrlKey: true });
    setText('Deploy');
    await clickAt(chart, x2, y, { ctrlKey: true });
    expect(document.querySelectorAll(`[${ANNOTATION_EDITOR_ATTR}]`)).toHaveLength(1);
    expect(textField().value).toBe('Deploy');
    await clickSave();
    expect(onAnnotate.mock.calls[0][0].time).toBe(timeAt(chart, x2));

    const header = form()!.textContent;
    await clickAt(chart, x1, y, { ctrlKey: true });
    expect(form()!.textContent).toBe(header);
  });

  // contract-rule: renderer.53
  // contract-rule: renderer.55
  it('closes with Cancel or Escape and no save, and stays open while it is busy', async () => {
    const { chart, onAnnotate, x1, y } = await drawWithAnnotate();
    await clickAt(chart, x1, y, { ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(form()).toBeNull();
    await clickAt(chart, x1, y, { ctrlKey: true });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(form()).toBeNull();
    expect(onAnnotate).not.toHaveBeenCalled();

    await clickAt(chart, x1, y, { ctrlKey: true });
    // `renderer.54`: a text of white space only gives no save.
    setText('  \n ');
    await clickSave();
    expect(onAnnotate).not.toHaveBeenCalled();

    setText('Deploy');
    await clickSave();
    expect(within(form()!).getByRole('button', { name: 'Saving' })).toBeDisabled();
    fireEvent.click(within(form()!).getByRole('button', { name: 'Saving' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(textField().value).toBe('Deploy');
    expect(onAnnotate).toHaveBeenCalledTimes(1);
    // The chart stays.
    expect(chart.isDisposed()).not.toBe(true);
  });

  // contract-rule: renderer.56
  // contract-rule: renderer.60
  it('shows the message of each failed save in the form, and keeps the text', async () => {
    const { chart, handle, x1, y, lastId } = await drawWithAnnotate();
    await clickAt(chart, x1, y, { ctrlKey: true });
    setText('Deploy');

    await clickSave();
    await act(async () => handle.setAnnotated(lastId(), false, 'No permission'));
    expect(alertText()).toBe(annotateMessage('annotate-failed', { error: 'No permission' }));

    await clickSave();
    expect(alertText()).toBe('');
    await act(async () => handle.setAnnotated(lastId(), false));
    expect(alertText()).toBe(annotateMessage('annotate-failed-no-detail'));

    await saveAndTimeOut();
    expect(alertText()).toBe(annotateMessage('annotate-timeout'));
    expect(textField().value).toBe('Deploy');
    expect(within(form()!).getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(shownTimes(chart)).toEqual([]);
  });

  // contract-rule: renderer.58
  it('closes the form on a late save only if the user did not change it', async () => {
    const { chart, handle, x1, x2, y, lastId } = await drawWithAnnotate();
    await clickAt(chart, x1, y, { ctrlKey: true });
    setText('Deploy');
    await saveAndTimeOut();
    setText('Deploy 2');
    await act(async () => handle.setAnnotated(lastId(), true));
    expect(textField().value).toBe('Deploy 2');
    expect(alertText()).toBe('');
    expect(shownTimes(chart)).toEqual([timeAt(chart, x1)]);

    await clickAt(chart, x2, y, { ctrlKey: true });
    await saveAndTimeOut();
    await act(async () => handle.setAnnotated(lastId(), true));
    expect(form()).toBeNull();
    expect(shownTimes(chart)).toEqual([timeAt(chart, x1), timeAt(chart, x2)]);
  });

  // contract-rule: renderer.57
  it('keeps the form of a second save when the first save completes late', async () => {
    const { chart, handle, x1, y, lastId } = await drawWithAnnotate();
    await clickAt(chart, x1, y, { ctrlKey: true });
    setText('Deploy');
    await saveAndTimeOut();
    const firstId = lastId();
    await clickSave();
    await act(async () => handle.setAnnotated(firstId, true));
    expect(within(form()!).getByRole('button', { name: 'Saving' })).toBeDisabled();
    expect(textField().value).toBe('Deploy');
    expect(shownTimes(chart)).toEqual([timeAt(chart, x1)]);
  });

  // contract-rule: renderer.61
  // contract-rule: renderer.63
  it('keeps the saved annotations and the open form after an update', async () => {
    const { el, chart, handle, x1, x2, y, lastId } = await drawWithAnnotate();
    await clickAt(chart, x1, y, { ctrlKey: true });
    setText('Deploy');
    await clickSave();
    await act(async () => handle.setAnnotated(lastId(), true));
    await clickAt(chart, x2, y, { ctrlKey: true });
    setText('Open');

    await act(async () => handle.update(fixtureSpec('prometheus-line')));
    await waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
    expect(shownTimes(getChart(el).chart!)).toEqual([timeAt(chart, x1)]);
    expect(textField().value).toBe('Open');

    // A chart with no time axis closes the form.
    await act(async () => handle.update(fixtureSpec('smoke-histogram')));
    await waitFor(() => expect(form()).toBeNull());
  });

  // contract-rule: renderer.67
  it('opens and saves the form while the chart is busy with a refresh', async () => {
    const { el, chart, handle, onAnnotate, x1, x2, y, lastId } = await drawWithAnnotate({ onRefresh: jest.fn() });
    fireEvent.click(within(el).getByRole('button', { name: 'Refresh' }));
    expect(within(el).getByRole('button', { name: 'Refresh' })).toBeDisabled();

    await drag(chart, x1, x2, y, { ctrlKey: true });
    setText('Incident');
    await clickSave();
    expect(onAnnotate).toHaveBeenCalledTimes(1);
    // The busy form does not stop a refresh result.
    await act(async () => handle.setRefreshed('not-an-id', true));
    await act(async () => handle.setAnnotated(lastId(), true));
    expect(form()).toBeNull();
    expect(shownTimes(chart)).toEqual([timeAt(chart, x1), timeAt(chart, x2)]);
    expect(within(el).getByRole('button', { name: 'Refresh' })).toBeDisabled();
  });

  // contract-rule: renderer.62
  it('does nothing for setAnnotated after destroy', async () => {
    const { el, chart, handle, x1, y, lastId } = await drawWithAnnotate();
    await clickAt(chart, x1, y, { ctrlKey: true });
    setText('Deploy');
    await clickSave();
    act(() => handle.destroy());
    expect(() => handle.setAnnotated(lastId(), true)).not.toThrow();
    expect(el.childElementCount).toBe(0);
    expect(form()).toBeNull();
  });
});
