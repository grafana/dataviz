import { type PanelContext, PanelContextProvider } from '@grafana/ui';
import { renderHook } from '@testing-library/react';
import { type ChartNotice } from 'lib/echarts/charts/types';
import React from 'react';
import { type PanelNotice, type PanelNotices, toPanelNotices, usePanelNotices } from './usePanelNotices';

const warning: ChartNotice = { severity: 'warning', text: '1 link hidden to remove cycles' };

const createNoticesApi = () => {
  const source = { set: jest.fn<void, [readonly PanelNotice[]]>(), dispose: jest.fn() };
  const notices: PanelNotices = { createSource: jest.fn(() => source) };
  return { source, notices };
};

const wrapperWith = (context: unknown) => {
  const value = context as PanelContext;
  function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(PanelContextProvider, { value }, children);
  }
  return Wrapper;
};

describe('usePanelNotices', () => {
  it('sends notices with stable ids to one source and disposes it on unmount', () => {
    const { source, notices } = createNoticesApi();
    const { result, rerender, unmount } = renderHook(({ chartNotices }) => usePanelNotices(chartNotices), {
      initialProps: { chartNotices: [warning] },
      wrapper: wrapperWith({ notices }),
    });

    expect(result.current).toBe(notices);
    expect(notices.createSource).toHaveBeenCalledTimes(1);
    expect(source.set).toHaveBeenCalledWith([{ id: expect.any(String), severity: 'warning', text: warning.text }]);
    const id = source.set.mock.calls[0][0][0].id;

    rerender({ chartNotices: [{ ...warning }] });

    expect(notices.createSource).toHaveBeenCalledTimes(1);
    expect(source.set).toHaveBeenLastCalledWith([{ id, severity: 'warning', text: warning.text }]);

    rerender({ chartNotices: [] });

    expect(source.set).toHaveBeenLastCalledWith([]);

    unmount();

    expect(source.dispose).toHaveBeenCalledTimes(1);
  });

  it('gives different stable ids to identical notices', () => {
    const first = toPanelNotices([warning, { ...warning }]);
    const second = toPanelNotices([warning, { ...warning }]);

    expect(first.map((notice) => notice.id)).toEqual(second.map((notice) => notice.id));
    expect(first[0].id).not.toBe(first[1].id);
    expect(first).toEqual([
      { id: expect.any(String), severity: 'warning', text: warning.text },
      { id: expect.any(String), severity: 'warning', text: warning.text },
    ]);
  });

  it('returns undefined when PanelContext has no notices API', () => {
    const { result } = renderHook(() => usePanelNotices([warning]), {
      wrapper: wrapperWith({ eventsScope: 'test', eventBus: {} }),
    });

    expect(result.current).toBeUndefined();
  });

  it.each([{}, { createSource: 'not a function' }])(
    'returns undefined and does not throw when createSource is not a function',
    (notices) => {
      const { result } = renderHook(() => usePanelNotices([warning]), {
        wrapper: wrapperWith({ notices }),
      });

      expect(result.current).toBeUndefined();
    }
  );
});
