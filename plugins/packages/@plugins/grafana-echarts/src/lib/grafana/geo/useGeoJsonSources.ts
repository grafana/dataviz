import { type PanelProps } from '@grafana/data';
import { debug, LOG_LEVELS } from 'development';
import { type MapLayerOptions } from '@grafana/schema';
import { useEffect, useMemo, useState } from 'react';
import { type PanelOptions } from 'types';
import { type GeoJsonConfig, getGeoJsonSrcs, getLayerSrc, isGeoJsonLayer } from './geojson';
import { isGeoJsonSourceSettled, loadGeoJsonSource, resolveGeoJsonUrl } from './geojsonSource';

declare global {
  interface Window {
    /** The Grafana public path, with the CDN URL when Grafana has one. Grafana sets it. */
    __grafana_public_path__?: string;
  }
}

/**
 * The public path, as core `geojsonLayer`. With no value, `public/`: the `<base href>` of the Grafana page gives the
 * sub path. https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#root_url
 */
const publicPath = () => window.__grafana_public_path__ || 'public/';

/**
 * Fetch a GeoJSON file, as the OpenLayers vector source of core. A server error (5xx) rejects, so the file is fetched
 * again later. Another response that is not ok, or an ok response with a body that is not JSON (for example the HTML
 * of a login page), gives `null`, a file that does not load until the page loads again. Any other error of `json()`,
 * such as a dropped connection, rejects.
 * https://developer.mozilla.org/docs/Web/API/Fetch_API
 * https://developer.mozilla.org/docs/Web/API/Response/json#exceptions
 */
const fetchGeoJson = (src: string): Promise<unknown> =>
  fetch(resolveGeoJsonUrl(src, publicPath())).then((r) => {
    if (r.ok) {
      return r.json().catch((error: unknown) => {
        if (error instanceof SyntaxError) {
          debug('GeoJSON file is not JSON', LOG_LEVELS.warn, { src, error });
          return null;
        }
        return Promise.reject(error);
      });
    }
    return r.status >= 500 ? Promise.reject(new Error(`${r.status}`)) : null;
  });

/** The layers with the template variables of each GeoJSON `config.src` replaced, as core `getTemplateSrv().replace`. */
function interpolateSrcs(layers: MapLayerOptions[] | undefined, replace: PanelProps['replaceVariables']) {
  const withSrc = (layer: MapLayerOptions<GeoJsonConfig>): MapLayerOptions => ({
    ...layer,
    config: { ...layer.config, src: replace(getLayerSrc(layer)) },
  });
  return layers?.map((layer) => (isGeoJsonLayer(layer) ? withSrc(layer) : layer));
}

/**
 * The panel options for the geo render, and a fetch of each GeoJSON file of the layers. The options have the
 * interpolated `src` of each GeoJSON layer. When a file settles, the options are a new object, so the panel draws
 * again. `refreshKey` changes on each refresh of the panel (the request id), so a file that failed is fetched again.
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-support-for-variables
 */
export function useGeoJsonSources(
  options: PanelOptions,
  replaceVariables: PanelProps['replaceVariables'],
  refreshKey?: string
): PanelOptions {
  const [loaded, setLoaded] = useState(0);
  const layers = useMemo(() => interpolateSrcs(options.layers, replaceVariables), [options.layers, replaceVariables]);
  const srcs = getGeoJsonSrcs(layers).filter((src) => !isGeoJsonSourceSettled(src));
  const key = srcs.join('\n');
  useEffect(() => {
    let active = true;
    for (const src of key ? key.split('\n') : []) {
      loadGeoJsonSource(src, fetchGeoJson).then(() => active && setLoaded((n) => n + 1));
    }
    return () => {
      active = false;
    };
  }, [key, refreshKey]);
  // `loaded` gives a new object after each load.
  return useMemo(() => ({ ...options, layers }), [options, layers, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
}
