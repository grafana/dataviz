import { act, renderHook } from '@testing-library/react';
import { useDevicePixelRatio } from './useDevicePixelRatio';

describe('useDevicePixelRatio', () => {
  const original = window.devicePixelRatio;
  afterEach(() => {
    window.devicePixelRatio = original;
    jest.restoreAllMocks();
  });

  it('follows the ratio after a browser zoom, and listens on a query for the new ratio', () => {
    const listeners: Array<() => void> = [];
    const queries: string[] = [];
    jest.spyOn(window, 'matchMedia').mockImplementation((query) => {
      queries.push(query);
      return {
        addEventListener: (_: string, listener: () => void) => listeners.push(listener),
        removeEventListener: jest.fn(),
      } as unknown as MediaQueryList;
    });
    window.devicePixelRatio = 1;

    const { result } = renderHook(() => useDevicePixelRatio());
    expect(result.current).toBe(1);

    window.devicePixelRatio = 1.5;
    act(() => listeners[0]());

    expect(result.current).toBe(1.5);
    expect(queries).toEqual(['(resolution: 1dppx)', '(resolution: 1.5dppx)']);
  });
});
