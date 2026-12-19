import { type BusEvent, DataHoverClearEvent, DataHoverEvent, type EventBus } from '@grafana/data';
import { DashboardCursorSync } from '@grafana/schema';
import { isSeriesClear, UPLOT_TAG } from './cursorSync';

export interface SeriesHoverHandlers {
  hover: (label: string) => void;
  clear: () => void;
}

const markHovers = new WeakSet<BusEvent>();

export function createSeriesHoverPublisher(eventBus: EventBus, getSync: () => DashboardCursorSync) {
  let published: string | null = null;

  return (label: string | null) => {
    const next = getSync() === DashboardCursorSync.Off ? null : label;
    if (next === published) {
      return;
    }
    const previous = published;
    published = next;
    if (next != null) {
      const event = new DataHoverEvent({ point: {}, dataId: next });
      markHovers.add(event);
      eventBus.publish(event);
    } else {
      eventBus.publish({
        type: DataHoverClearEvent.type,
        payload: { dataId: previous },
        tags: new Set([UPLOT_TAG]),
      });
    }
  };
}

export function subscribeToSeriesHover(
  eventBus: EventBus,
  getSync: () => DashboardCursorSync,
  handlers: SeriesHoverHandlers
): () => void {
  const timePanels = new WeakSet<EventBus>();
  let source: { origin: BusEvent['origin'] } | null = null;

  const hovers = eventBus.subscribe(DataHoverEvent, (event) => {
    const { origin, payload } = event;
    if (origin != null && payload?.point?.time != null) {
      timePanels.add(origin);
    }
    const isOwnMark = origin === eventBus && markHovers.has(event);
    const isOtherPanel = origin != null && origin !== eventBus;
    if (payload?.dataId == null || isOwnMark || (isOtherPanel && getSync() === DashboardCursorSync.Off)) {
      return;
    }
    source = { origin };
    handlers.hover(payload.dataId);
  });

  const clears = eventBus.subscribe(DataHoverClearEvent, (event) => {
    const { origin } = event;
    const isTimeClear = !isSeriesClear(event) && origin != null && timePanels.has(origin);
    if (source == null || source.origin !== origin || isTimeClear) {
      return;
    }
    source = null;
    handlers.clear();
  });

  return () => {
    hovers.unsubscribe();
    clears.unsubscribe();
  };
}
