import { type BusEvent, DataHoverClearEvent, DataHoverEvent, type EventBus } from '@grafana/data';
import { DashboardCursorSync } from '@grafana/schema';

export interface CursorSyncHandlers {
  hover: (time: number, sync: DashboardCursorSync) => void;
  clear: () => void;
}

export interface CursorSync {
  hover: (time: number) => void;
  clear: () => void;
  dispose: () => void;
}

const UPLOT_TAG = 'uplot';
const CLEAR_REPEAT_MS = 60;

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
  const own = new WeakSet<BusEvent>();
  let source: { origin: BusEvent['origin']; uplot: boolean } | null = null;
  let frame = 0;
  let pending: number | null = null;
  let published = false;
  let repeat: ReturnType<typeof setTimeout> | undefined;

  const isOwn = (event: BusEvent) => own.has(event) || event.origin === eventBus;

  const publish = (event: BusEvent) => {
    own.add(event);
    eventBus.publish(event);
  };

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

  const hovers = eventBus.getStream(DataHoverEvent).subscribe((event) => {
    const time = event.payload?.point?.time;
    const uplot = event.tags?.has(UPLOT_TAG) === true;
    if (isOwn(event) || typeof time !== 'number' || !Number.isFinite(time) || (uplot && !isPointerOnUplot())) {
      return;
    }
    clearTimeout(repeat);
    const sync = getSync();
    if (sync !== DashboardCursorSync.Off) {
      source = { origin: event.origin, uplot };
      handlers.hover(time, sync);
    }
  });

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
    dispose: () => {
      clear();
      hovers.unsubscribe();
      clears.unsubscribe();
    },
  };
}
