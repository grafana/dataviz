// The handle of `render`: one React root in `el`, the state of each draw, the size of `el`, and the refresh
// (`renderer.2` to `renderer.5`, `renderer.10`, `renderer.34` to `renderer.37`, `state.1` to `state.13`,
// `refresh.1` to `refresh.7`, `refresh.13`, `refresh.15`).
// https://react.dev/reference/react-dom/client/createRoot
import { type AbsoluteTimeRange, type TimeRange } from '@grafana/data';
import {
  type ChartImage,
  type RenderError,
  type RenderHandle,
  type RenderOptions,
} from '@grafana/viz-contract/renderer-api';
import { type ChartReportSource } from 'lib/components/chartReportContext';
import { type EChartsType } from 'lib/echarts/echarts';
import { type LegendOverrides, mergeLegendOverrides } from 'lib/grafana/fields/seriesConfig';
import { zoomOutTimeRange } from 'lib/grafana/time/zoomOut';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AnnotateController } from './annotate';
import { computeState } from './computeState';
import { LOG_PREFIX } from './log';
import { errorMessage } from './messages';
import { type Prepared, prepare } from './prepare';
import { type RefreshCause, RefreshController } from './refresh';
import { DEFAULT_HEIGHT_PX } from './registry';
import { RendererView } from './RendererView';
import { StateReporter } from './stateReporter';
import { toAbsoluteTimeRange, toTimeRangeRequest } from './timeRangeRequest';
import { toImage } from './toImage';
import { chartReport } from './toReport';
import { toTimeRange } from './toPanelData';
import { type LegendHook } from './toPanelProps';

/** The signals of the draw of one viz spec. `update` starts new signals. */
interface DrawSignals {
  drawn: boolean;
  panelError: string | null;
  renderError: RenderError | null;
}

const newSignals = (): DrawSignals => ({ drawn: false, panelError: null, renderError: null });

/** The Renderer of each element, so a second `render` into the same element removes the first one. */
const renderers = new WeakMap<HTMLElement, Renderer>();

class Renderer {
  private readonly root: Root;
  private readonly reporter: StateReporter;
  private readonly refresh: RefreshController | undefined;
  /** The Add annotation saves and the saved annotations (`renderer.49`, `renderer.63`). They live until `destroy`. */
  private readonly annotate: AnnotateController | undefined;
  private readonly resizeObserver: ResizeObserver | undefined;
  /** The inline height before `renderer.10` set one, so `destroy` can put it back if the App did not change it. */
  private heightBefore: string | undefined;
  /** Set when `el` had a box once, and `setDefaultHeight` looked at its height. */
  private heightChecked = false;
  private prepared: Prepared | undefined;
  /** The last viz spec, so a legend change can draw it again. */
  private spec: unknown;
  /**
   * The legend changes of the user (`renderer.34` to `renderer.37`). They live here, in memory, until `destroy`:
   * `update` draws each new viz spec with them. They go to no other object, and a new `render` starts with none.
   */
  private legend: LegendOverrides | undefined;
  /** The `prepared` of the last view that React committed. Until it is `prepared`, the chart shows an earlier spec. */
  private committed: Prepared | undefined;
  private signals = newSignals();
  private size: { width: number; height: number };
  private destroyed = false;
  /** The count of `update` calls, so `toImage` can see an `update` that came before its promise settles. */
  private updates = 0;
  /** `toolbarStart`, if it is an element (`renderer.85`). */
  private readonly toolbarStart: HTMLElement | undefined;
  /** `toolbarEnd`, if it is an element and not `toolbarStart`, in it, or around it (`renderer.114`, `renderer.115`). */
  private readonly toolbarEnd: HTMLElement | undefined;
  private localRange: TimeRange | undefined;
  /** What the chart report reads from the last draw (`renderer.102`). */
  private reportSource: ChartReportSource | undefined;

  constructor(
    private readonly el: HTMLElement,
    private readonly options: RenderOptions | undefined
  ) {
    this.reporter = new StateReporter(el, options?.onState);
    this.setDefaultHeight();
    this.size = this.measure();
    this.root = createRoot(el);
    this.refresh = options?.onRefresh ? new RefreshController(options.onRefresh, () => this.draw()) : undefined;
    this.annotate = options?.onAnnotate ? new AnnotateController(options.onAnnotate, () => this.draw()) : undefined;
    this.toolbarStart = toolbarElement(el, options?.toolbarStart, 'toolbarStart');
    this.toolbarEnd = toolbarEndElement(el, options?.toolbarEnd, this.toolbarStart);
    // `renderer.10`: the chart fills `el`, also after a size change.
    // https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver
    this.resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(this.onResize);
    this.resizeObserver?.observe(el);
  }

  /** `renderer.4`: draws a viz spec into the same root, with new signals. */
  update(spec: unknown): void {
    if (this.destroyed) {
      return;
    }
    this.reporter.rendering();
    this.updates++;
    this.signals = newSignals();
    this.spec = spec;
    this.localRange = undefined;
    this.prepared = prepare(spec, this.legendHook());
    this.refresh?.updated();
    this.draw();
  }

  private legendHook(): LegendHook {
    return { overrides: this.legend, onChange: this.onLegendChange };
  }

  setRefreshed(id: string, ok: boolean, error?: string): void {
    if (!this.destroyed) {
      this.refresh?.setRefreshed(id, ok, error);
    }
  }

  /**
   * `renderer.94`: the image of the chart in the state `ready`. The promise rejects in each other state, after
   * `destroy`, and when `update` or `destroy` comes before it settles. The checks are in the promise, so `toImage`
   * does not throw, and an `update` in the same task as `toImage` rejects.
   */
  toImage(): Promise<ChartImage> {
    const updates = this.updates;
    const view = this.el.firstElementChild;
    const check = () => {
      const ready = this.el.getAttribute('data-viz-state') === 'ready';
      if (this.destroyed || updates !== this.updates || !ready || !this.prepared || !(view instanceof HTMLElement)) {
        throw new Error('toImage: the chart is not in the state ready, or update or destroy came first');
      }
      return { view, theme: this.prepared.theme };
    };
    return Promise.resolve()
      .then(() => {
        const { view, theme } = check();
        return toImage(view, theme, this.refresh?.current.message);
      })
      .then((image) => {
        check();
        return image;
      });
  }

  /**
   * `renderer.110`: the chart report in the state `ready`. The promise rejects as the promise of `toImage` does. It
   * does not wait for a frame, so it settles also in a view that is hidden.
   */
  toReport(): Promise<string> {
    const updates = this.updates;
    return Promise.resolve().then(() => {
      const ready = this.el.getAttribute('data-viz-state') === 'ready';
      const prepared = this.prepared;
      const source = this.reportSource;
      if (this.destroyed || updates !== this.updates || !ready || prepared?.kind !== 'chart' || !source) {
        throw new Error('toReport: the chart is not in the state ready, or update or destroy came first');
      }
      const panel = isRecord(this.spec) && isRecord(this.spec.panel) ? this.spec.panel : {};
      const record = (value: unknown) => (isRecord(value) ? value : {});
      return chartReport({
        source,
        panelType: String(panel.type ?? ''),
        specOptions: record(panel.options),
        specFieldConfig: record(panel.fieldConfig),
        options: record(prepared.props.options),
        fieldDefaults: record(prepared.props.fieldConfig.defaults),
        theme: prepared.theme,
      });
    });
  }

  /** `renderer.62`: after `destroy`, a call does nothing. */
  setAnnotated(id: string, ok: boolean, error?: string): void {
    if (!this.destroyed) {
      this.annotate?.setAnnotated(id, ok, error);
    }
  }

  /** `renderer.5`: removes the chart, the listeners, the timer and the attributes. */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.refresh?.dispose();
    this.annotate?.dispose();
    // First, so that a signal from the unmount does not report a state again.
    this.reporter.stop();
    this.root.unmount();
    if (this.heightBefore !== undefined && this.el.style.height === `${DEFAULT_HEIGHT_PX}px`) {
      this.el.style.height = this.heightBefore;
    }
    if (renderers.get(this.el) === this) {
      renderers.delete(this.el);
    }
  }

  /**
   * `renderer.10`: an element with no height gets `defaultHeightPx`. An element with no box (not in the document, or
   * hidden by `display: none`) has a `clientHeight` of 0 for each height, so the check waits for the first resize
   * after `el` has a box.
   * https://developer.mozilla.org/en-US/docs/Web/API/Element/getClientRects
   */
  private setDefaultHeight(): void {
    if (this.heightChecked || this.el.getClientRects().length === 0) {
      return;
    }
    this.heightChecked = true;
    if (this.el.clientHeight === 0) {
      this.heightBefore = this.el.style.height;
      this.el.style.height = `${DEFAULT_HEIGHT_PX}px`;
    }
  }

  private measure() {
    return { width: this.el.clientWidth, height: this.el.clientHeight || DEFAULT_HEIGHT_PX };
  }

  private readonly onResize = () => {
    this.setDefaultHeight();
    const size = this.measure();
    if (size.width !== this.size.width || size.height !== this.size.height) {
      this.size = size;
      this.draw();
    }
  };

  /** `state.5`: a render error replaces each other state, and a panel error replaces the state of the chart. */
  private report(): void {
    const prepared = this.prepared;
    if (this.destroyed || prepared?.kind !== 'chart') {
      return;
    }
    const { drawn, panelError, renderError } = this.signals;
    if (renderError) {
      this.reporter.report(computeState({ kind: 'error', error: renderError }));
    } else if (panelError !== null) {
      const error = { code: 'panel-error', message: errorMessage('panel-error', { 'panel message': panelError }) };
      this.reporter.report(computeState({ kind: 'panel-error', error, notices: prepared.notices }));
    } else if (drawn) {
      this.reporter.report(computeState({ kind: 'drawn', notices: prepared.notices }));
    }
  }

  // The callbacks below are stable: `ChartInitContext` makes a new chart instance for a new listener.

  private readonly onViewShown = () => {
    const prepared = this.prepared;
    if (this.destroyed || !prepared) {
      return;
    }
    if (prepared.kind === 'error') {
      this.reporter.report(computeState({ kind: 'error', error: prepared.error }));
    } else if (prepared.kind === 'no-data') {
      this.reporter.report(computeState({ kind: 'no-data', notices: prepared.notices }));
    }
  };

  /**
   * `renderer.34`: a legend action draws the same viz spec with the new legend changes. The state and the notices do
   * not change, so there is no new signal, and the reporter gives `onState` no call.
   */
  private readonly onLegendChange = (change: LegendOverrides) => {
    if (this.destroyed || this.spec === undefined) {
      return;
    }
    this.legend = mergeLegendOverrides(this.legend, change);
    this.prepared = prepare(this.spec, this.legendHook());
    this.draw();
  };

  private readonly onPanelError = (message: string | null) => {
    this.signals.panelError = message;
    this.report();
  };

  private readonly onRenderError = (error: Error) => {
    // `state.6`: the raw message goes to the console only.
    console.error(LOG_PREFIX, error);
    const prepared = this.prepared;
    if (prepared?.kind === 'chart') {
      const message = errorMessage('render-error', { panelName: prepared.panelName });
      this.signals.renderError = { code: 'render-error', message };
      this.report();
    }
  };

  private readonly onReportSource = (source: ChartReportSource) => {
    this.reportSource = source;
  };

  private readonly onCommit = (prepared: Prepared) => {
    this.committed = prepared;
  };

  /**
   * `state.1`: the first draw is complete at the first ECharts `finished` event. A later draw (a resize, an
   * `update`) reports again, and the reporter calls `onState` only for a change. A `finished` event before React
   * commits the view of the current spec comes from the draw of an earlier spec, so it does not count.
   * https://echarts.apache.org/en/api.html#events.finished
   */
  private readonly onChartInit = (chart: EChartsType) => {
    chart.on('finished', () => {
      if (this.committed !== this.prepared) {
        return;
      }
      this.signals.drawn = true;
      this.report();
    });
  };

  private readonly onRefreshRequest = (cause: RefreshCause) => {
    if (this.destroyed || !this.refresh || this.refresh.current.busy) {
      return;
    }
    this.refresh.request(cause);
  };

  private readonly onChangeTimeRange = (range: AbsoluteTimeRange, action?: 'zoomOut') => {
    const dataRange = this.prepared?.timeRange;
    if (this.destroyed || !dataRange || this.committed !== this.prepared) {
      return;
    }
    if (this.refresh) {
      this.onRefreshRequest(toTimeRangeRequest(range));
      return;
    }

    const bounds = toAbsoluteTimeRange(dataRange);
    let { from, to } = range;
    // A pan is in the bounds already (`RendererView`).
    if (action === 'zoomOut') {
      // Trim the same amount from each side to keep the center of the range.
      const excess = Math.max(0, bounds.from - from, to - bounds.to);
      from += excess;
      to -= excess;
    }
    from = Math.max(bounds.from, Math.round(from));
    to = Math.min(bounds.to, Math.round(to));
    if (from < to) {
      this.localRange = from === bounds.from && to === bounds.to ? undefined : toTimeRange({ from, to });
      this.draw();
    }
  };

  private readonly onZoomOut = () => {
    const range = this.localRange ?? this.prepared?.timeRange;
    if (range) {
      this.onChangeTimeRange(zoomOutTimeRange(toAbsoluteTimeRange(range)), 'zoomOut');
    }
  };

  private draw(): void {
    if (this.destroyed || !this.prepared) {
      return;
    }
    this.root.render(
      <RendererView
        prepared={this.prepared}
        onMessage={this.options?.onMessage}
        toolbarStart={this.toolbarStart}
        toolbarEnd={this.toolbarEnd}
        annotate={this.annotate}
        savedAnnotations={this.annotate?.frames}
        width={this.size.width}
        height={this.size.height}
        onViewShown={this.onViewShown}
        onCommit={this.onCommit}
        onPanelError={this.onPanelError}
        onRenderError={this.onRenderError}
        onChartInit={this.onChartInit}
        onReportSource={this.onReportSource}
        timeNavigation={{
          localRange: this.localRange,
          onChangeTimeRange: this.onChangeTimeRange,
          onZoomOut: this.onZoomOut,
        }}
        refresh={
          this.refresh
            ? {
                status: this.refresh.current,
                onRequest: this.onRefreshRequest,
                onPick: this.onRefreshRequest,
              }
            : undefined
        }
      />
    );
  }
}

/**
 * An element of the App for the toolbar, if the Renderer can use it (`renderer.85`, `renderer.114`). `null` and
 * `undefined` mean no element, with no error. An element that is `el` or contains it cannot go into the toolbar: the
 * DOM throws on that move.
 * https://developer.mozilla.org/en-US/docs/Web/API/Node/appendChild#exceptions
 */
function toolbarElement(
  el: HTMLElement,
  element: unknown,
  name: 'toolbarStart' | 'toolbarEnd'
): HTMLElement | undefined {
  if (element === undefined || element === null) {
    return undefined;
  }
  if (!(element instanceof HTMLElement)) {
    console.error(LOG_PREFIX, new TypeError(`${name} is not an HTMLElement`));
    return undefined;
  }
  if (element.contains(el)) {
    console.error(LOG_PREFIX, new TypeError(`${name} is el or contains el`));
    return undefined;
  }
  return element;
}

/**
 * `toolbarEnd`, if the Renderer can use it. An element can be in one place only, so `toolbarStart` keeps it
 * (`renderer.115`).
 */
function toolbarEndElement(el: HTMLElement, end: unknown, start: HTMLElement | undefined): HTMLElement | undefined {
  const element = toolbarElement(el, end, 'toolbarEnd');
  // `renderer.115`: the same element, or one inside the other. Node.contains is true for the node itself.
  if (element && start && (element.contains(start) || start.contains(element))) {
    console.error(LOG_PREFIX, new TypeError('toolbarEnd is toolbarStart, or contains it, or is in it'));
    return undefined;
  }
  return element;
}

/**
 * Draws `spec` into `el` and returns the handle at once (`renderer.2`). A second `render` into the same element
 * destroys the first one.
 */
export function createRenderer(el: HTMLElement, spec: unknown, options?: RenderOptions): RenderHandle {
  renderers.get(el)?.destroy();
  const renderer = new Renderer(el, options);
  renderers.set(el, renderer);
  renderer.update(spec);
  return {
    update: (next) => renderer.update(next),
    setRefreshed: (id, ok, error) => renderer.setRefreshed(id, ok, error),
    setAnnotated: (id, ok, error) => renderer.setAnnotated(id, ok, error),
    toImage: () => renderer.toImage(),
    toReport: () => renderer.toReport(),
    destroy: () => renderer.destroy(),
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
