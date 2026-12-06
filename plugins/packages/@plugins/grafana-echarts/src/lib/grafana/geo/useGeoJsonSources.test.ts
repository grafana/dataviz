import { renderHook, waitFor } from '@testing-library/react';
import { type PanelOptions } from 'types';
import { getGeoJsonSource, isGeoJsonSourceSettled } from './geojsonSource';
import { useGeoJsonSources } from './useGeoJsonSources';

const collection = { type: 'FeatureCollection', features: [] };
const okResponse = { ok: true, json: () => Promise.resolve(collection) };
const replaceVariables = (value: string) => value;

/** Panel options with one GeoJSON layer for each `src`. */
const getOptions = (...srcs: string[]) =>
  ({ layers: srcs.map((src) => ({ type: 'geojson', name: src, config: { src } })) }) as unknown as PanelOptions;

const mount = (options: PanelOptions) => renderHook(() => useGeoJsonSources(options, replaceVariables));

describe('useGeoJsonSources', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();
  const fetchesOf = (src: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(src)).length;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it.each([
    ['a server error', 'server-error', () => Promise.resolve({ ok: false, status: 502 })],
    ['a rejected fetch', 'rejected', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('fetches a file again on the next mount after %s', async (_, src, failedFetch) => {
    const options = getOptions(src);
    fetchMock.mockImplementationOnce(failedFetch).mockResolvedValueOnce(okResponse);

    const first = mount(options);
    const initial = first.result.current;
    await waitFor(() => expect(first.result.current).not.toBe(initial));
    first.rerender();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(isGeoJsonSourceSettled(src)).toBe(false);
    first.unmount();

    mount(options);
    await waitFor(() => expect(getGeoJsonSource(src)).toEqual(collection));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetches a failed file again on a refresh', async () => {
    const options = getOptions('refresh');
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(okResponse);

    const { result, rerender } = renderHook(
      ({ requestId }) => useGeoJsonSources(options, replaceVariables, requestId),
      { initialProps: { requestId: 'A' } }
    );
    const initial = result.current;
    await waitFor(() => expect(result.current).not.toBe(initial));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    rerender({ requestId: 'B' });
    await waitFor(() => expect(getGeoJsonSource('refresh')).toEqual(collection));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not fetch a file again after a response that is not found', async () => {
    const options = getOptions('not-found');
    fetchMock.mockResolvedValue({ ok: false, status: 404 });

    const first = mount(options);
    await waitFor(() => expect(isGeoJsonSourceSettled('not-found')).toBe(true));
    first.unmount();

    mount(options);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getGeoJsonSource('not-found')).toBeUndefined();
  });

  it('does not fetch a file again on a refresh after an ok response with a body that is not JSON', async () => {
    const options = getOptions('not-json');
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token \'<\', "<html>" is not valid JSON')),
    });

    const { rerender } = renderHook(({ requestId }) => useGeoJsonSources(options, replaceVariables, requestId), {
      initialProps: { requestId: 'A' },
    });
    await waitFor(() => expect(isGeoJsonSourceSettled('not-json')).toBe(true));

    rerender({ requestId: 'B' });
    rerender({ requestId: 'C' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getGeoJsonSource('not-json')).toBeUndefined();
  });

  it('fetches a file again on a refresh when reading an ok response fails for another reason', async () => {
    const options = getOptions('dropped');
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new TypeError('network error')),
    });

    const { rerender } = renderHook(({ requestId }) => useGeoJsonSources(options, replaceVariables, requestId), {
      initialProps: { requestId: 'A' },
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(isGeoJsonSourceSettled('dropped')).toBe(false));

    rerender({ requestId: 'B' });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it('fetches a file that always fails 2 times when another file loads', async () => {
    let loadGood = () => {};
    const good = new Promise<typeof okResponse>((resolve) => {
      loadGood = () => resolve(okResponse);
    });
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('pair-bad') ? Promise.reject(new TypeError('Failed to fetch')) : good
    );

    const { result } = mount(getOptions('pair-bad', 'pair-good'));
    const initial = result.current;
    await waitFor(() => expect(result.current).not.toBe(initial));
    expect(fetchesOf('pair-bad')).toBe(1);

    loadGood();
    await waitFor(() => expect(getGeoJsonSource('pair-good')).toEqual(collection));
    await waitFor(() => expect(fetchesOf('pair-bad')).toBe(2));
    // Wait for each pending fetch to settle, so a loop would show here.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchesOf('pair-bad')).toBe(2);
    expect(fetchesOf('pair-good')).toBe(1);
  });
});
