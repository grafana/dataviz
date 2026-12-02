import { type AnnotateRequest } from '@grafana/viz-contract/renderer-api';
import { AnnotateController } from './annotate';
import { annotateMessage } from './messages';
import { ANNOTATE_TIMEOUT_MS } from './registry';

function controller(onAnnotate = jest.fn<void, [AnnotateRequest]>()) {
  const onSaved = jest.fn();
  const annotate = new AnnotateController(onAnnotate, onSaved);
  /** The `id` of the last `AnnotateRequest`. */
  const lastId = () => onAnnotate.mock.calls.at(-1)![0].id;
  /** Saves, and gives the result of the save promise: `'saved'` or the message of the form. */
  const save = (event = { from: 1000, to: 1000, description: 'Deploy', tags: [] as string[] }) => {
    const outcome = { value: 'busy' };
    annotate.save(event).then(
      () => (outcome.value = 'saved'),
      (error: Error) => (outcome.value = error.message)
    );
    return outcome;
  };
  return { annotate, onAnnotate, onSaved, lastId, save };
}

/** Lets the handlers of a settled promise run. */
const settle = () => Promise.resolve();

/** The times of the saved annotations that the chart draws. */
const savedTimes = (annotate: AnnotateController) => annotate.frames.flatMap((frame) => frame.fields[0].values);

let consoleError: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  consoleError.mockRestore();
});

describe('AnnotateController', () => {
  // contract-rule: renderer.54
  it('calls onAnnotate with a new id, the times, the trimmed text and the tags that are not empty', () => {
    const { onAnnotate, save } = controller();
    save({ from: 1000, to: 1000, description: '  Deploy \n', tags: [' a ', '  ', 'b'] });
    save({ from: 1000, to: 5000, description: 'Incident', tags: [] });
    expect(onAnnotate.mock.calls).toEqual([
      [{ id: expect.any(String), time: 1000, text: 'Deploy', tags: ['a', 'b'] }],
      [{ id: expect.any(String), time: 1000, timeEnd: 5000, text: 'Incident', tags: [] }],
    ]);
    expect(onAnnotate.mock.calls[0][0].id).not.toBe(onAnnotate.mock.calls[1][0].id);
  });

  // contract-rule: renderer.55
  // contract-rule: renderer.56
  it('is busy until the App saves the annotation, and then keeps it for the chart', async () => {
    const { annotate, onSaved, lastId, save } = controller();
    const outcome = save();
    expect(annotate.busy()).toBe(true);
    annotate.setAnnotated(lastId(), true);
    await settle();
    expect(outcome.value).toBe('saved');
    expect(annotate.busy()).toBe(false);
    expect(savedTimes(annotate)).toEqual([1000]);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  // contract-rule: renderer.56
  // contract-rule: renderer.60
  it.each([
    ['an error text', 'No permission', annotateMessage('annotate-failed', { error: 'No permission' })],
    ['no error text', undefined, annotateMessage('annotate-failed-no-detail')],
  ])('gives the form the message of states.json for a failed save with %s', async (_name, error, message) => {
    const { annotate, lastId, save } = controller();
    const outcome = save();
    annotate.setAnnotated(lastId(), false, error);
    await settle();
    expect(outcome.value).toBe(message);
    expect(annotate.busy()).toBe(false);
    expect(annotate.frames).toEqual([]);
  });

  // contract-rule: renderer.56
  it('gives the form the timeout message after annotateTimeoutMs', async () => {
    const { annotate, save } = controller();
    const outcome = save();
    jest.advanceTimersByTime(ANNOTATE_TIMEOUT_MS - 1);
    expect(annotate.busy()).toBe(true);
    jest.advanceTimersByTime(1);
    await settle();
    expect(outcome.value).toBe(annotateMessage('annotate-timeout'));
    expect(annotate.busy()).toBe(false);
  });

  // contract-rule: renderer.57
  it('does nothing for an id that is not a request, and for a second result of a request', async () => {
    const { annotate, onSaved, lastId, save } = controller();
    annotate.setAnnotated('1', true);
    const outcome = save();
    annotate.setAnnotated('not-an-id', false, 'x');
    await settle();
    expect(outcome.value).toBe('busy');
    annotate.setAnnotated(lastId(), false, 'first');
    annotate.setAnnotated(lastId(), true);
    await settle();
    expect(outcome.value).toBe(annotateMessage('annotate-failed', { error: 'first' }));
    expect(onSaved).not.toHaveBeenCalled();
  });

  // contract-rule: renderer.57
  // contract-rule: renderer.58
  it('keeps the annotation of a late result of an earlier request, and does not change the form', async () => {
    const { annotate, lastId, save } = controller();
    const late = jest.fn();
    annotate.onLateSave(late);
    save({ from: 1000, to: 1000, description: 'First', tags: [] });
    const firstId = lastId();
    jest.advanceTimersByTime(ANNOTATE_TIMEOUT_MS);
    const second = save({ from: 2000, to: 2000, description: 'Second', tags: [] });
    annotate.setAnnotated(firstId, true);
    await settle();
    expect(savedTimes(annotate)).toEqual([1000]);
    expect(second.value).toBe('busy');
    expect(late).not.toHaveBeenCalled();
  });

  // contract-rule: renderer.58
  it('tells the form of a late save of the last request, and does nothing for a late failure', async () => {
    const { annotate, lastId, save } = controller();
    const late = jest.fn();
    const remove = annotate.onLateSave(late);
    const outcome = save();
    jest.advanceTimersByTime(ANNOTATE_TIMEOUT_MS);
    await settle();
    annotate.setAnnotated(lastId(), true);
    expect(late).toHaveBeenCalledTimes(1);
    expect(savedTimes(annotate)).toEqual([1000]);
    expect(outcome.value).toBe(annotateMessage('annotate-timeout'));

    save();
    jest.advanceTimersByTime(ANNOTATE_TIMEOUT_MS);
    remove();
    annotate.setAnnotated(lastId(), false, 'late');
    expect(late).toHaveBeenCalledTimes(1);
    expect(savedTimes(annotate)).toEqual([1000]);
  });

  // contract-rule: renderer.59
  it('logs an error of onAnnotate, and ends the busy state as a failed save', async () => {
    const error = new Error('App failure');
    const { annotate, save } = controller(
      jest.fn<void, [AnnotateRequest]>(() => {
        throw error;
      })
    );
    const outcome = save();
    await settle();
    expect(consoleError).toHaveBeenCalledWith('grafana-viz:', error);
    expect(outcome.value).toBe(annotateMessage('annotate-failed', { error: 'App failure' }));
    expect(annotate.busy()).toBe(false);
  });
});
