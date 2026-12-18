import {
  type AbsoluteTimeRange,
  type BusEvent,
  DataHoverClearEvent,
  DataHoverEvent,
  DataSelectEvent,
  type EventBus,
  EventBusSrv,
} from '@grafana/data';
import { DashboardCursorSync } from '@grafana/schema';
import { connectCursorSync } from './cursorSync';

const FRAME_MS = 16;
const CLEAR_REPEAT_MS = 60;

const setup = (initial = DashboardCursorSync.Tooltip) => {
  const root = new EventBusSrv();
  const panel = root.newScopedBus('panel', { onlyLocal: false });
  const other = root.newScopedBus('other', { onlyLocal: false });
  const third = root.newScopedBus('third', { onlyLocal: false });
  const seen: Array<{ type: string; time?: number | null; origin?: EventBus }> = [];
  root.subscribe(DataHoverEvent, (event) =>
    seen.push({ type: 'hover', time: event.payload.point.time, origin: event.origin })
  );
  root.subscribe(DataHoverClearEvent, (event) => seen.push({ type: 'clear', origin: event.origin }));
  const selections: Array<{ range: AbsoluteTimeRange | null; origin?: EventBus }> = [];
  root.subscribe(DataSelectEvent, ({ payload, origin }) => {
    const from = payload.down?.time;
    const to = payload.point.time;
    selections.push({ range: from != null && to != null ? { from, to } : null, origin });
  });
  const handlers = { hover: jest.fn(), clear: jest.fn(), select: jest.fn() };
  let mode = initial;
  const cursorSync = connectCursorSync(panel, () => mode, handlers);
  const published = () => seen.filter((event) => event.origin === panel).map(({ type, time }) => ({ type, time }));
  const selected = () => selections.filter((event) => event.origin === panel).map(({ range }) => range);
  return {
    cursorSync,
    handlers,
    other,
    third,
    published,
    selected,
    setMode: (next: DashboardCursorSync) => (mode = next),
  };
};

const hover = (time: number, tags: string[] = []) => new DataHoverEvent({ point: { time } }).setTags(tags);
const clear = (tags: string[] = []) => new DataHoverClearEvent().setTags(tags);
const select = (from: number, to: number) => new DataSelectEvent({ point: { time: to }, down: { time: from } });
const unselect = () => new DataSelectEvent({ point: { time: null } });

const hoverUplotPlot = () => {
  const plot = document.createElement('div');
  plot.className = 'u-over';
  document.body.append(plot);
  jest.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':hover' && this === plot;
  });
  return () => plot.remove();
};

// Core publishes the first hover of a move in the pointer event on its plot.
const moveOnPlot = (panel: EventBus, time: number) => {
  window.addEventListener('mousemove', () => panel.publish(hover(time, ['uplot'])), { once: true });
  window.dispatchEvent(new MouseEvent('mousemove'));
};

describe('connectCursorSync', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.replaceChildren();
  });

  describe('publish', () => {
    it('publishes the last hovered time once in each animation frame', () => {
      const { cursorSync, published } = setup();
      cursorSync.hover(1);
      cursorSync.hover(2);
      cursorSync.hover(3);
      expect(published()).toEqual([]);

      jest.advanceTimersByTime(FRAME_MS);
      expect(published()).toEqual([{ type: 'hover', time: 3 }]);
    });

    it('publishes one clear after a hover, and no hover after the clear', () => {
      const { cursorSync, published } = setup();
      cursorSync.hover(1);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.hover(2);
      cursorSync.clear();
      cursorSync.clear();
      jest.advanceTimersByTime(FRAME_MS);

      expect(published()).toEqual([{ type: 'hover', time: 1 }, { type: 'clear' }]);
    });

    it('publishes no clear when no hover was published', () => {
      const { cursorSync, published } = setup();
      cursorSync.hover(1);
      cursorSync.clear();
      jest.advanceTimersByTime(FRAME_MS);

      expect(published()).toEqual([]);
    });

    it('publishes nothing when the dashboard does not share the crosshair', () => {
      const { cursorSync, published } = setup(DashboardCursorSync.Off);
      cursorSync.hover(1);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.clear();

      expect(published()).toEqual([]);
    });

    it('publishes a clear and stops to listen when it is disposed', () => {
      const { cursorSync, handlers, other, published } = setup();
      cursorSync.hover(1);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.dispose();
      other.publish(hover(2));

      expect(published()).toEqual([{ type: 'hover', time: 1 }, { type: 'clear' }]);
      expect(handlers.hover).not.toHaveBeenCalled();
    });

    it('publishes the clear three times again, each after the clear window of core panels', () => {
      const { cursorSync, other, published } = setup();
      cursorSync.hover(1);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.clear();
      // A hover that ends before its frame publishes nothing, so it does not stop the repeats.
      cursorSync.hover(2);
      cursorSync.clear();
      other.publish(hover(5, ['uplot']));
      jest.advanceTimersByTime(CLEAR_REPEAT_MS);
      expect(published()).toEqual([{ type: 'hover', time: 1 }, { type: 'clear' }, { type: 'clear' }]);

      jest.advanceTimersByTime(10 * CLEAR_REPEAT_MS);
      expect(published()).toHaveLength(5);
    });

    it('does not publish the clear again while the pointer is on a core panel', () => {
      hoverUplotPlot();
      const { cursorSync, other, published } = setup();
      moveOnPlot(other, 5);
      cursorSync.hover(1);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.clear();
      jest.advanceTimersByTime(10 * CLEAR_REPEAT_MS);

      expect(published()).toEqual([{ type: 'hover', time: 1 }, { type: 'clear' }]);
    });

    it('does not publish the clear again when the panel or another panel shows a new time', () => {
      const { cursorSync, other, published } = setup();
      cursorSync.hover(1);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.clear();
      cursorSync.hover(2);
      jest.advanceTimersByTime(CLEAR_REPEAT_MS);
      cursorSync.clear();
      other.publish(hover(5));
      jest.advanceTimersByTime(CLEAR_REPEAT_MS);

      expect(published()).toEqual([
        { type: 'hover', time: 1 },
        { type: 'clear' },
        { type: 'hover', time: 2 },
        { type: 'clear' },
      ]);
    });
  });

  describe('receive', () => {
    it('gives the time of another panel with the dashboard setting', () => {
      const { handlers, other } = setup(DashboardCursorSync.Crosshair);
      other.publish(hover(5));

      expect(handlers.hover).toHaveBeenCalledWith(5, DashboardCursorSync.Crosshair);
    });

    it('ignores its own events', () => {
      const { cursorSync, handlers } = setup();
      cursorSync.hover(1);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.clear();

      expect(handlers.hover).not.toHaveBeenCalled();
      expect(handlers.clear).not.toHaveBeenCalled();
    });

    it('ignores a hover with no time, as the hover of a legend row', () => {
      const { handlers, other } = setup();
      const legendHover: BusEvent = { type: DataHoverEvent.type, payload: { dataId: 'cpu' } };
      other.publish(legendHover);

      expect(handlers.hover).not.toHaveBeenCalled();
    });

    it('ignores the hover of another panel when the dashboard does not share the crosshair', () => {
      const { handlers, other, setMode } = setup();
      setMode(DashboardCursorSync.Off);
      other.publish(hover(5));

      expect(handlers.hover).not.toHaveBeenCalled();
    });

    it('ends a hover only with a clear from the panel of the hover', () => {
      const { handlers, other, third } = setup();
      other.publish(hover(5));
      third.publish(clear());
      expect(handlers.clear).not.toHaveBeenCalled();

      other.publish(clear());
      expect(handlers.clear).toHaveBeenCalledTimes(1);
    });

    it('ignores a uPlot event when the pointer is not on a uPlot plot', () => {
      const { handlers, other, third } = setup();
      third.publish(hover(5));
      other.publish(hover(6, ['uplot']));
      other.publish(clear(['uplot']));

      expect(handlers.hover.mock.calls).toEqual([[5, DashboardCursorSync.Tooltip]]);
      expect(handlers.clear).not.toHaveBeenCalled();
    });

    it('follows a uPlot hover while the pointer is on a uPlot plot', () => {
      const remove = hoverUplotPlot();
      const { handlers, other, third } = setup();
      other.publish(hover(6, ['uplot']));
      // The late clear of the last core panel.
      third.publish(clear(['uplot']));
      expect(handlers.hover).toHaveBeenCalledWith(6, DashboardCursorSync.Tooltip);
      expect(handlers.clear).not.toHaveBeenCalled();

      remove();
      third.publish(clear(['uplot']));
      expect(handlers.clear).toHaveBeenCalledTimes(1);
    });

    it('ignores the late hover of a core panel when the pointer is on the uPlot plot of another panel', () => {
      const { handlers, other } = setup();
      hoverUplotPlot();
      moveOnPlot(other, 5);
      hoverUplotPlot();
      other.publish(hover(6, ['uplot']));

      expect(handlers.hover.mock.calls).toEqual([[5, DashboardCursorSync.Tooltip]]);
    });
  });

  describe('replay', () => {
    it('gives the last time of another panel again, with the dashboard setting of now', () => {
      const { cursorSync, handlers, other, setMode } = setup();
      other.publish(hover(5));
      other.publish(hover(6));
      setMode(DashboardCursorSync.Crosshair);
      cursorSync.replay();

      expect(handlers.hover.mock.calls).toEqual([
        [5, DashboardCursorSync.Tooltip],
        [6, DashboardCursorSync.Tooltip],
        [6, DashboardCursorSync.Crosshair],
      ]);
    });

    it('gives nothing after the clear of the other panel, or before a hover', () => {
      const { cursorSync, handlers, other } = setup();
      cursorSync.replay();
      other.publish(hover(5));
      other.publish(clear());
      cursorSync.replay();

      expect(handlers.hover).toHaveBeenCalledTimes(1);
      expect(handlers.clear).toHaveBeenCalledTimes(1);
    });

    it('removes the time when the dashboard does not share the crosshair now', () => {
      const { cursorSync, handlers, other, setMode } = setup();
      other.publish(hover(5));
      setMode(DashboardCursorSync.Off);
      cursorSync.replay();
      setMode(DashboardCursorSync.Tooltip);
      cursorSync.replay();

      expect(handlers.hover).toHaveBeenCalledTimes(1);
      expect(handlers.clear).toHaveBeenCalledTimes(1);
    });

    it('removes a uPlot time when the pointer is not on a uPlot plot now', () => {
      const remove = hoverUplotPlot();
      const { cursorSync, handlers, other } = setup();
      other.publish(hover(6, ['uplot']));
      cursorSync.replay();
      remove();
      cursorSync.replay();

      expect(handlers.hover.mock.calls).toEqual([
        [6, DashboardCursorSync.Tooltip],
        [6, DashboardCursorSync.Tooltip],
      ]);
      expect(handlers.clear).toHaveBeenCalledTimes(1);
    });
  });

  describe('drag selection', () => {
    it('publishes the last range once in each animation frame, and an empty selection at the end', () => {
      const { cursorSync, selected } = setup();
      cursorSync.select({ from: 1, to: 2 });
      cursorSync.select({ from: 1, to: 3 });
      expect(selected()).toEqual([]);

      jest.advanceTimersByTime(FRAME_MS);
      expect(selected()).toEqual([{ from: 1, to: 3 }]);

      cursorSync.select(null);
      cursorSync.select(null);
      expect(selected()).toEqual([{ from: 1, to: 3 }, null]);
    });

    it('publishes the range after the hover of the same frame, and each event only in a frame of its own move', () => {
      const { cursorSync, other, selected } = setup();
      const order: string[] = [];
      other.subscribe(DataHoverEvent, () => order.push('hover'));
      other.subscribe(DataSelectEvent, () => order.push('select'));
      cursorSync.select({ from: 1, to: 2 });
      cursorSync.hover(3);
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.select({ from: 1, to: 3 });
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.hover(4);
      jest.advanceTimersByTime(FRAME_MS);
      expect(order).toEqual(['hover', 'select', 'select', 'hover']);

      cursorSync.hover(5);
      cursorSync.select({ from: 1, to: 5 });
      cursorSync.clear();
      jest.advanceTimersByTime(FRAME_MS);
      expect(selected().at(-1)).toEqual({ from: 1, to: 5 });
    });

    it('publishes nothing for a range that ends before its frame, and a next range once', () => {
      const { cursorSync, selected } = setup();
      cursorSync.select({ from: 1, to: 2 });
      cursorSync.select(null);
      jest.advanceTimersByTime(FRAME_MS);
      expect(selected()).toEqual([]);

      cursorSync.select({ from: 1, to: 2 });
      cursorSync.select(null);
      cursorSync.select({ from: 1, to: 3 });
      jest.advanceTimersByTime(FRAME_MS);
      expect(selected()).toEqual([{ from: 1, to: 3 }]);
    });

    it('publishes no range when the dashboard does not share the crosshair, and ends a published range', () => {
      const { cursorSync, selected, setMode } = setup(DashboardCursorSync.Off);
      cursorSync.select({ from: 1, to: 2 });
      jest.advanceTimersByTime(FRAME_MS);
      expect(selected()).toEqual([]);

      setMode(DashboardCursorSync.Crosshair);
      cursorSync.select({ from: 1, to: 2 });
      jest.advanceTimersByTime(FRAME_MS);
      setMode(DashboardCursorSync.Off);
      cursorSync.select({ from: 1, to: 3 });
      jest.advanceTimersByTime(FRAME_MS);
      expect(selected()).toEqual([{ from: 1, to: 2 }, null]);
    });

    it('publishes an empty selection when it is disposed', () => {
      const { cursorSync, handlers, other, selected } = setup();
      cursorSync.select({ from: 1, to: 2 });
      jest.advanceTimersByTime(FRAME_MS);
      cursorSync.dispose();
      other.publish(select(5, 6));

      expect(selected()).toEqual([{ from: 1, to: 2 }, null]);
      expect(handlers.select).not.toHaveBeenCalled();
    });

    it('gives the range of another panel in time order, and ignores its own range', () => {
      const { cursorSync, handlers, other } = setup();
      cursorSync.select({ from: 1, to: 2 });
      jest.advanceTimersByTime(FRAME_MS);
      expect(handlers.select).not.toHaveBeenCalled();

      other.publish(select(6, 5));
      expect(handlers.select).toHaveBeenCalledWith({ from: 5, to: 6 });
    });

    it('ends the range only with an empty selection from the panel of the range, not with a clear of the hover', () => {
      const { handlers, other, third } = setup();
      other.publish(select(5, 6));
      third.publish(unselect());
      other.publish(clear());
      expect(handlers.select.mock.calls).toEqual([[{ from: 5, to: 6 }]]);

      other.publish(unselect());
      expect(handlers.select.mock.calls).toEqual([[{ from: 5, to: 6 }], [null]]);
    });

    it('ignores the range of another panel when the dashboard does not share the crosshair', () => {
      const { handlers, other } = setup(DashboardCursorSync.Off);
      other.publish(select(5, 6));

      expect(handlers.select).not.toHaveBeenCalled();
    });

    it('gives the last range again, and removes it when the dashboard does not share the crosshair now', () => {
      const { cursorSync, handlers, other, setMode } = setup();
      other.publish(select(5, 6));
      cursorSync.replay();
      setMode(DashboardCursorSync.Off);
      cursorSync.replay();
      cursorSync.replay();

      expect(handlers.select.mock.calls).toEqual([[{ from: 5, to: 6 }], [{ from: 5, to: 6 }], [null]]);
    });
  });
});
