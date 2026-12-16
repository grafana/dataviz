import { type BusEvent, DataHoverClearEvent, DataHoverEvent, type EventBus } from '@grafana/data';
import { DashboardCursorSync } from '@grafana/schema';

// The shared crosshair and the shared tooltip of the dashboard (Graph tooltip). A panel publishes the time under the
// pointer as a `DataHoverEvent` on the panel event bus, and a `DataHoverClearEvent` when the pointer leaves. Core
// panels publish and receive the same events in `EventBusPlugin`, so the rules below follow what core sends.
// https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/modify-dashboard-settings/#modify-graph-tooltip-behavior
// https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/events/common.ts

export interface CursorSyncHandlers {
  /** Shows the time of another panel. */
  hover: (time: number, sync: DashboardCursorSync) => void;
  /** Removes the time of another panel. */
  clear: () => void;
}

export interface CursorSync {
  /** Publishes the time under the pointer. */
  hover: (time: number) => void;
  /** Publishes that the pointer left the plot. */
  clear: () => void;
  /** Gives the last time of another panel to `hover` of the handlers again, if no clear ended it. */
  replay: () => void;
  dispose: () => void;
}

// Core tags the events of its uPlot panels `uplot`. Its panels ignore these events, because uPlot syncs them.
// https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/plugins/EventBusPlugin.tsx
const UPLOT_TAG = 'uplot';
// `EventBusPlugin` receives a clear through `throttleTime(50)`, before it ignores the `uplot` events. A `uplot` clear
// just before the clear of this panel thus makes the core panels drop the clear of this panel. The second clear comes
// after that time.
const CLEAR_REPEAT_MS = 60;

// `u-over` is the uPlot element that gets the pointer events.
// https://github.com/leeoniya/uPlot/blob/1.6.32/src/uPlot.js
function isPointerOnUplot(): boolean {
  for (const plot of document.getElementsByClassName('u-over')) {
    if (plot.matches(':hover')) {
      return true;
    }
  }
  return false;
}

export function connectCursorSync(
  eventBus: EventBus,
  getSync: () => DashboardCursorSync,
  handlers: CursorSyncHandlers
): CursorSync {
  // The panel event bus sets `origin` (`ScopedEventBus`). The set also finds the events of the panel on a bus that
  // does not set it.
  const own = new WeakSet<BusEvent>();
  // The last hover of another panel, until a clear ends it.
  let source: { origin: BusEvent['origin']; uplot: boolean; time: number } | null = null;
  let frame = 0;
  let pending: number | null = null;
  let published = false;
  let repeat: ReturnType<typeof setTimeout> | undefined;

  const isOwn = (event: BusEvent) => own.has(event) || event.origin === eventBus;

  const publish = (event: BusEvent) => {
    own.add(event);
    eventBus.publish(event);
  };

  // One event in each animation frame, with the last time. The screen shows no time between two frames.
  const flush = () => {
    frame = 0;
    if (pending != null) {
      published = true;
      publish(new DataHoverEvent({ point: { time: pending } }));
    }
  };

  const clear = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    pending = null;
    if (published) {
      published = false;
      publish(new DataHoverClearEvent());
      repeat = setTimeout(() => publish(new DataHoverClearEvent()), CLEAR_REPEAT_MS);
    }
  };

  // A `uplot` hover is real only while the pointer is on a uPlot plot. uPlot keeps the last pointer event
  // (`cursor.event`), so a core panel that had a hover publishes again the time that it gets from the bus. Core also
  // publishes the last hover of a panel after its clear, because `EventBusPlugin` throttles the two apart.
  const isReal = (uplot: boolean) => !uplot || isPointerOnUplot();

  const hovers = eventBus.getStream(DataHoverEvent).subscribe((event) => {
    const time = event.payload?.point?.time;
    const uplot = event.tags?.has(UPLOT_TAG) === true;
    if (isOwn(event) || typeof time !== 'number' || !Number.isFinite(time) || !isReal(uplot)) {
      return;
    }
    // Another panel has the pointer, so the second clear of this panel must not remove its time in core panels.
    clearTimeout(repeat);
    const sync = getSync();
    if (sync !== DashboardCursorSync.Off) {
      source = { origin: event.origin, uplot, time };
      handlers.hover(time, sync);
    }
  });

  // A clear ends only the hover of its panel, because `EventBusPlugin` throttles the clear: the clear of the last panel
  // can come after the first hover of the next panel. The uPlot panels move together, so each `uplot` clear ends a
  // `uplot` hover.
  const clears = eventBus.getStream(DataHoverClearEvent).subscribe((event) => {
    if (isOwn(event) || source == null) {
      return;
    }
    if (event.origin === source.origin || (source.uplot && event.tags?.has(UPLOT_TAG) === true)) {
      source = null;
      handlers.clear();
    }
  });

  return {
    hover: (time) => {
      if (getSync() === DashboardCursorSync.Off) {
        return;
      }
      clearTimeout(repeat);
      pending = time;
      frame ||= requestAnimationFrame(flush);
    },
    clear,
    // The same rules as for a new hover: the dashboard setting can change, and the pointer can leave the uPlot plot.
    replay: () => {
      if (source == null) {
        return;
      }
      const sync = getSync();
      if (sync === DashboardCursorSync.Off || !isReal(source.uplot)) {
        source = null;
        handlers.clear();
        return;
      }
      handlers.hover(source.time, sync);
    },
    dispose: () => {
      clear();
      hovers.unsubscribe();
      clears.unsubscribe();
    },
  };
}
