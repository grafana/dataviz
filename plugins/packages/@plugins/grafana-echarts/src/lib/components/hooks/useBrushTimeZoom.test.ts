import { type AbsoluteTimeRange } from '@grafana/data';
import { renderHook } from '@testing-library/react';
import { type EChartsType } from 'lib/echarts/echarts';
import { type BrushSelection, CLEAR_TIME_BRUSH_ACTION } from 'lib/echarts/timeBrush';
import { useBrushTimeZoom } from './useBrushTimeZoom';

/** A `lineX` brush selection, as ECharts reports it on a time axis. */
const brushEnd = (from: number, to: number, range?: [number, number]) => ({
  areas: [{ coordRange: [from, to], range }],
});

function createFakeChart(xAxis: unknown = [{ type: 'time' }], { disposed = false } = {}) {
  const handlers: Record<string, Array<(arg: unknown) => void>> = {};
  const dispatched: unknown[] = [];
  const chart = {
    on: (event: string, handler: (arg: unknown) => void) => void (handlers[event] ??= []).push(handler),
    off: (event: string, handler: (arg: unknown) => void) => {
      handlers[event] = (handlers[event] ?? []).filter((h) => h !== handler);
    },
    getOption: () => ({ xAxis }),
    dispatchAction: (payload: unknown) => void dispatched.push(payload),
    isDisposed: () => disposed,
  };
  return {
    chart: chart as unknown as EChartsType,
    dispatched,
    handlerCount: (event: string) => (handlers[event] ?? []).length,
    emit: (event: string, arg?: unknown) => (handlers[event] ?? []).forEach((h) => h(arg)),
  };
}

describe('useBrushTimeZoom', () => {
  it('turns a completed selection into an absolute time range', () => {
    const { chart, emit } = createFakeChart();
    const onChangeTimeRange = jest.fn();

    renderHook(() => useBrushTimeZoom(chart, onChangeTimeRange));
    emit('brushEnd', brushEnd(1000, 5000));

    expect(onChangeTimeRange).toHaveBeenCalledWith<[AbsoluteTimeRange]>({ from: 1000, to: 5000 });
  });

  it('clears the selection highlight so it does not linger through the refetch', () => {
    const { chart, emit, dispatched } = createFakeChart();

    renderHook(() => useBrushTimeZoom(chart, jest.fn()));
    emit('brushEnd', brushEnd(1000, 5000));

    expect(dispatched).toEqual([CLEAR_TIME_BRUSH_ACTION]);
  });

  it('ignores a zero-width selection', () => {
    const { chart, emit, dispatched } = createFakeChart();
    const onChangeTimeRange = jest.fn();

    renderHook(() => useBrushTimeZoom(chart, onChangeTimeRange));
    emit('brushEnd', brushEnd(1000, 1000));

    expect(onChangeTimeRange).not.toHaveBeenCalled();
    // The highlight is still cleared — the drag happened, it just resolved to nothing.
    expect(dispatched).toEqual([CLEAR_TIME_BRUSH_ACTION]);
  });

  it('calls the latest setter without re-binding the listener', () => {
    const { chart, emit, handlerCount } = createFakeChart();
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = renderHook(({ onChange }) => useBrushTimeZoom(chart, onChange), {
      initialProps: { onChange: first },
    });

    rerender({ onChange: second });
    emit('brushEnd', brushEnd(1000, 5000));

    // The ref is what lets a new prop land without re-registering on the instance.
    expect(handlerCount('brushEnd')).toBe(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('throws on a chart with no usable x axis', () => {
    // `getOption` normally normalizes `xAxis` to an array; a radar/pie option has none.
    const { chart, emit } = createFakeChart(null);

    renderHook(() => useBrushTimeZoom(chart, jest.fn()));

    expect(() => emit('brushEnd', brushEnd(1000, 5000))).toThrow('Invalid xAxis!');
  });

  it('detaches the listener on unmount', () => {
    const { chart, handlerCount } = createFakeChart();
    const { unmount } = renderHook(() => useBrushTimeZoom(chart, jest.fn()));
    expect(handlerCount('brushEnd')).toBe(1);

    unmount();

    expect(handlerCount('brushEnd')).toBe(0);
  });

  it('leaves a disposed instance alone on unmount', () => {
    // EChart's layout-effect cleanup disposes before this passive cleanup runs.
    const { chart, handlerCount } = createFakeChart([{ type: 'time' }], { disposed: true });
    const { unmount } = renderHook(() => useBrushTimeZoom(chart, jest.fn()));

    expect(() => unmount()).not.toThrow();
    // `dispose` already dropped its own listeners, so `off` is skipped.
    expect(handlerCount('brushEnd')).toBe(1);
  });

  it('does not zoom on a ctrl/cmd drag, which adds an annotation, but still clears the highlight', () => {
    const { chart, emit, dispatched } = createFakeChart();
    const onChangeTimeRange = jest.fn();
    const annotationGestureRef = { current: true };

    renderHook(() => useBrushTimeZoom(chart, onChangeTimeRange, annotationGestureRef));
    emit('brushEnd', brushEnd(1000, 5000));
    expect(onChangeTimeRange).not.toHaveBeenCalled();
    expect(dispatched).toEqual([CLEAR_TIME_BRUSH_ACTION]);

    annotationGestureRef.current = false;
    emit('brushEnd', brushEnd(1000, 5000));
    expect(onChangeTimeRange).toHaveBeenCalledWith<[AbsoluteTimeRange]>({ from: 1000, to: 5000 });
  });

  describe('for a chart with a selection mode', () => {
    const selection: BrushSelection = { brushType: 'lineX', toYRange: ([from, to]) => ({ from, to }) };

    it('gives the selection to the host, and does not zoom', () => {
      const { chart, emit, dispatched } = createFakeChart();
      const onChangeTimeRange = jest.fn();
      const onSelectRange = jest.fn();

      renderHook(() => useBrushTimeZoom(chart, onChangeTimeRange, undefined, selection, onSelectRange));
      emit('brushEnd', brushEnd(1000, 5000));

      expect(onSelectRange.mock.calls).toEqual([[[{ x: { from: 1000, to: 5000 } }]]]);
      expect(onChangeTimeRange).not.toHaveBeenCalled();
      expect(dispatched).toEqual([CLEAR_TIME_BRUSH_ACTION]);
    });

    it('zooms when the host does not take selections', () => {
      const { chart, emit } = createFakeChart();
      const onChangeTimeRange = jest.fn();

      renderHook(() => useBrushTimeZoom(chart, onChangeTimeRange, undefined, selection));
      emit('brushEnd', brushEnd(1000, 5000));

      expect(onChangeTimeRange).toHaveBeenCalledWith<[AbsoluteTimeRange]>({ from: 1000, to: 5000 });
    });

    it('does not zoom to a selection narrower than 5 px, but gives it to the host', () => {
      const { chart, emit } = createFakeChart();
      const onChangeTimeRange = jest.fn();
      const onSelectRange = jest.fn();
      const { rerender } = renderHook(
        ({ host }) => useBrushTimeZoom(chart, onChangeTimeRange, undefined, selection, host),
        { initialProps: { host: undefined as typeof onSelectRange | undefined } }
      );

      emit('brushEnd', brushEnd(1000, 5000, [100, 104]));
      rerender({ host: onSelectRange });
      emit('brushEnd', brushEnd(1000, 5000, [100, 104]));

      expect(onChangeTimeRange).not.toHaveBeenCalled();
      expect(onSelectRange.mock.calls).toEqual([[[{ x: { from: 1000, to: 5000 } }]]]);
    });

    it('gives the host no selection for a drag with no size or a ctrl/cmd drag', () => {
      const { chart, emit } = createFakeChart();
      const onSelectRange = jest.fn();
      const annotationGestureRef = { current: false };

      renderHook(() => useBrushTimeZoom(chart, jest.fn(), annotationGestureRef, selection, onSelectRange));
      emit('brushEnd', brushEnd(1000, 1000));
      annotationGestureRef.current = true;
      emit('brushEnd', brushEnd(1000, 5000));
      expect(onSelectRange).not.toHaveBeenCalled();

      annotationGestureRef.current = false;
      emit('brushEnd', brushEnd(1000, 5000));
      expect(onSelectRange).toHaveBeenCalledTimes(1);
    });
  });

  it('zooms to a selection of any width for a chart with no selection mode, also when the host takes selections', () => {
    const { chart, emit } = createFakeChart();
    const onChangeTimeRange = jest.fn();
    const onSelectRange = jest.fn();

    renderHook(() => useBrushTimeZoom(chart, onChangeTimeRange, undefined, undefined, onSelectRange));
    emit('brushEnd', brushEnd(1000, 5000, [100, 104]));

    expect(onChangeTimeRange).toHaveBeenCalledWith<[AbsoluteTimeRange]>({ from: 1000, to: 5000 });
    expect(onSelectRange).not.toHaveBeenCalled();
  });

  it('does nothing before the instance exists', () => {
    expect(() => renderHook(() => useBrushTimeZoom(null, jest.fn()))).not.toThrow();
  });
});
