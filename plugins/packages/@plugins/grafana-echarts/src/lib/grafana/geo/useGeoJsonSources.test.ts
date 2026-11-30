import { renderHook, waitFor } from '@testing-library/react';
import { type PanelOptions } from 'types';
import { getGeoJsonSource, isGeoJsonSourceSettled } from './geojsonSource';
import { useGeoJsonSources } from './useGeoJsonSources';

const collection = { type: 'FeatureCollection', features: [] };
const okResponse = { ok: true, json: () => Promise.resolve(collection) };
const replaceVariables = (value: string) => value;

/** Panel options with one GeoJSON layer. */
const getOptions = (src: string) =>
  ({ layers: [{ type: 'geojson', name: src, config: { src } }] }) as unknown as PanelOptions;

const mount = (options: PanelOptions) => renderHook(() => useGeoJsonSources(options, replaceVariables));

describe('useGeoJsonSources', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it.each([
    ['a response that is not ok', 'not-ok', () => Promise.resolve({ ok: false, status: 502 })],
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
});
