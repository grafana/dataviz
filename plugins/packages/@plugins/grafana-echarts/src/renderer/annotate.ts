// The save of the Add annotation form (`renderer.54` to `renderer.59`, `renderer.62`, `renderer.63`).
import { type AnnotationEventUIModel, type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { type AnnotateRequest } from '@grafana/viz-contract/renderer-api';
import { type AnnotationFormHost } from 'lib/components/annotations/annotationFormHostContext';
import { LOG_PREFIX } from './log';
import { annotateMessage } from './messages';
import { ANNOTATE_TIMEOUT_MS } from './registry';

/** The number of `onAnnotate` calls of all handles. Each call gets the next number as its `id` (`renderer.54`). */
let requestCount = 0;

export class AnnotateController implements AnnotationFormHost {
  /** The requests with no result. A request leaves at its first result, so a second result does nothing. */
  private readonly requests = new Map<string, AnnotateRequest>();
  /** The last request while the form is busy with it (`renderer.55`). */
  private pending: { id: string; resolve: () => void; reject: (error: Error) => void } | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The `id` of the last `AnnotateRequest` of this controller. */
  private lastId: string | undefined;
  private readonly lateListeners = new Set<() => void>();
  private readonly saved: AnnotateRequest[] = [];
  /** The saved annotations as annotation frames (`renderer.63`). A new array after each save. */
  frames: DataFrame[] = [];

  constructor(
    private readonly onAnnotate: (request: AnnotateRequest) => void,
    private readonly onSaved: () => void
  ) {}

  readonly busy = (): boolean => this.pending !== undefined;

  readonly onLateSave = (listener: () => void) => {
    this.lateListeners.add(listener);
    return () => this.lateListeners.delete(listener);
  };

  /**
   * `PanelContext.onAnnotationCreate` of the Renderer. The promise resolves when the App saves the annotation, and
   * rejects with the message that the form shows (`renderer.56`). The form does not save an empty text.
   */
  readonly save = (event: AnnotationEventUIModel): Promise<void> => {
    const { from = 0, to = from } = event;
    requestCount++;
    const id = String(requestCount);
    const request: AnnotateRequest = {
      id,
      time: from,
      ...(to > from ? { timeEnd: to } : {}),
      text: (event.description ?? '').trim(),
      tags: (event.tags ?? []).map((tag) => tag.trim()).filter((tag) => tag !== ''),
    };
    this.requests.set(id, request);
    this.lastId = id;
    const result = new Promise<void>((resolve, reject) => {
      this.pending = { id, resolve, reject };
    });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.finish(new Error(annotateMessage('annotate-timeout'))), ANNOTATE_TIMEOUT_MS);
    try {
      this.onAnnotate(request);
    } catch (error) {
      // `renderer.59`: as `setAnnotated(<id>, false, <error message>)`.
      console.error(LOG_PREFIX, error);
      this.setAnnotated(id, false, error instanceof Error ? error.message : String(error));
    }
    return result;
  };

  /** `setAnnotated` of the handle (`renderer.56` to `renderer.58`). */
  setAnnotated(id: string, ok: boolean, error?: string): void {
    const request = this.requests.get(id);
    if (!request) {
      return;
    }
    this.requests.delete(id);
    if (ok) {
      this.saved.push(request);
      this.frames = [savedFrame(this.saved)];
      this.onSaved();
    }
    if (this.pending?.id === id) {
      this.finish(
        ok
          ? undefined
          : new Error(
              error ? annotateMessage('annotate-failed', { error }) : annotateMessage('annotate-failed-no-detail')
            )
      );
    } else if (ok && id === this.lastId) {
      // `renderer.58`: a late result of the last request. The form closes, or its timeout message goes away.
      this.lateListeners.forEach((listener) => listener());
    }
  }

  /** Stops the timer (`renderer.5`). */
  dispose(): void {
    clearTimeout(this.timer);
  }

  /** Ends the busy state. */
  private finish(error: Error | undefined): void {
    clearTimeout(this.timer);
    const pending = this.pending;
    this.pending = undefined;
    if (error) {
      pending?.reject(error);
    } else {
      pending?.resolve();
    }
  }
}

/**
 * One annotation frame with a row for each saved annotation, with the fields that Grafana gives an annotation event.
 * https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/annotate-visualizations/
 */
const savedFrame = (saved: AnnotateRequest[]): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: saved.map((item) => item.time) },
      { name: 'timeEnd', type: FieldType.time, values: saved.map((item) => item.timeEnd ?? item.time) },
      { name: 'isRegion', type: FieldType.boolean, values: saved.map((item) => item.timeEnd !== undefined) },
      { name: 'text', type: FieldType.string, values: saved.map((item) => item.text) },
      { name: 'tags', type: FieldType.other, values: saved.map((item) => item.tags) },
    ],
  });
