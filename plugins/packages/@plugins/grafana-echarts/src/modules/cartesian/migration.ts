import { seriesTypePath } from 'editor/constants';

/**
 * Change the `histogram` switch of an older panel to the series type: `histogram: true` becomes
 * `seriesType: "histogram"`, and the `histogram` key is removed. Options with no `histogram` key do not change.
 * The migration handler of the cartesian module calls it, and the Renderer calls it for a saved viz spec.
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/migration-handler-for-panels
 */
export function migrateHistogramOption<T extends object>(options: T): T {
  if (!('histogram' in options)) {
    return options;
  }
  const result = { ...options, ...(options.histogram === true && { [seriesTypePath]: 'histogram' }) };
  delete result.histogram;
  return result;
}
