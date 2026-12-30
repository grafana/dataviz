import { act, renderHook, waitFor } from '@testing-library/react';

import { render } from '@grafana/viz-renderer/standalone';

import { viewUrl } from '../utils/links.ts';
import { usePreview } from './usePreview.ts';
import { useViewUrl } from './useViewUrl.ts';

jest.mock('@grafana/ui', () => ({ useTheme2: () => ({ colors: { mode: 'dark' } }) }));
jest.mock('@grafana/viz-renderer/standalone', () => ({ render: jest.fn() }), { virtual: true });
jest.mock('../utils/links.ts', () => ({ viewUrl: jest.fn() }));

const data = { range: { from: 1, to: 2 }, capturedAt: 2, results: {} };

test('an earlier URL failure cannot erase a newer link', async () => {
  let fail!: () => void;
  jest
    .mocked(viewUrl)
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        })
    )
    .mockResolvedValueOnce(new URL('/#latest', location.href));
  const { result, rerender } = renderHook((doc: string) => useViewUrl(0, doc, data, 'Shared snapshot', false), {
    initialProps: 'old',
  });
  rerender('new');
  await waitFor(() => expect(location.hash).toBe('#latest'));
  await act(async () => fail());
  expect(location.hash).toBe('#latest');
  expect(result.current).toBe('');
});

test('invalid edits preserve the renderer until unmount', () => {
  const update = jest.fn();
  const destroy = jest.fn();
  (render as jest.Mock).mockReturnValue({ update, destroy });
  const spec = { specVersion: 1, panel: { type: 'table' } };
  const { result, rerender, unmount } = renderHook((doc: string) => usePreview(doc, data), { initialProps: '' });
  result.current.chart.current = document.createElement('div');
  rerender(JSON.stringify(spec));
  expect(render).toHaveBeenCalledWith(
    result.current.chart.current,
    { ...spec, data, theme: 'dark' },
    expect.any(Object)
  );
  rerender('{}');
  expect(result.current.problem).toContain('specVersion');
  expect(update).not.toHaveBeenCalled();
  expect(destroy).not.toHaveBeenCalled();
  unmount();
  expect(destroy).toHaveBeenCalledTimes(1);
});

afterEach(() => {
  history.replaceState(null, '', '/');
});

test('a synchronous renderer failure clears on the next valid preview', () => {
  (render as jest.Mock)
    .mockImplementationOnce(() => {
      throw new Error('Unsupported panel');
    })
    .mockReturnValue({ update: jest.fn(), destroy: jest.fn() });
  const { result, rerender } = renderHook((doc: string) => usePreview(doc, data), { initialProps: '' });
  result.current.chart.current = document.createElement('div');
  rerender(JSON.stringify({ specVersion: 1, panel: { type: 'unknown' } }));
  expect(result.current.problem).toBe('Unsupported panel');
  rerender(JSON.stringify({ specVersion: 1, panel: { type: 'table', description: 'Orders' } }));
  expect(result.current.problem).toBeUndefined();
  expect(result.current.description).toBe('Orders');
});
