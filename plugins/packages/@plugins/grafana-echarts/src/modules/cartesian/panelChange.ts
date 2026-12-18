// The panel change handler of the cartesian panel: a switch from core Time series or core Histogram keeps its
// options and overrides.
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/migration-handler-for-panels
// The mapping is the Time series adapter in lib/grafana/panelChange.
import { type FieldConfigSource, type PanelModel } from '@grafana/data';
import { seriesTypePath } from 'editor/constants';
import { writeFieldConfig } from 'lib/grafana/panelChange/fieldConfigWrite';
import { isObject, pick } from 'lib/grafana/panelChange/objects';
import { timeseriesAdapter } from 'lib/grafana/panelChange/timeseries';

/**
 * The options after a change from `prevPluginId`. For core Time series and core Histogram, it also changes
 * `panel.fieldConfig`, because the type change clears the custom field config. A change from core Histogram sets
 * the `histogram` series type. For each other type, it changes nothing.
 * Scenes `VizPanel.changePluginType` reads no field config back from the handler, but `panel.fieldConfig` is its
 * state object. So the handler changes that object in place (`writeFieldConfig`), and the panel component applies
 * it on its next render.
 * https://github.com/grafana/scenes/blob/main/packages/scenes/src/components/VizPanel/VizPanel.tsx
 */
export function cartesianPanelChangeHandler(
  panel: PanelModel,
  prevPluginId: string,
  prevOptions: Record<string, unknown>,
  prevFieldConfig: FieldConfigSource
): Record<string, unknown> {
  if (prevPluginId === 'histogram') {
    // The `histogram` series type reads the core option paths and the core field config paths (`getHistogramFieldStyles`),
    // so the handler copies them with no change. Grafana skips an override of a property that is not registered.
    writeFieldConfig(panel, structuredClone(prevFieldConfig));
    return {
      // Scenes replaces the options with a result that is not empty. So the result starts from the options that
      // Grafana cached for this panel type: a change to core Histogram and back keeps the cartesian options.
      ...(isObject(panel.options) ? panel.options : {}),
      ...pick(prevOptions, ['bucketCount', 'bucketSize', 'bucketOffset', 'combine', 'legend', 'tooltip']),
      [seriesTypePath]: 'histogram',
    };
  }
  if (prevPluginId !== 'timeseries') {
    // Scenes keeps the options for an empty result.
    return {};
  }
  const imported = timeseriesAdapter.translate({
    type: prevPluginId,
    options: prevOptions,
    fieldConfig: { defaults: { ...prevFieldConfig.defaults }, overrides: prevFieldConfig.overrides },
  });
  writeFieldConfig(panel, imported.fieldConfig);
  // Scenes replaces the options with a result that is not empty, so keep the ones the panel already has,
  // such as the options of a suggestion or the ones Grafana cached for the cartesian panel.
  const existing = isObject(panel.options) ? panel.options : {};
  const panelSeriesType = existing[seriesTypePath];
  // The Time series mapping always writes `seriesType` from the core draw style. Suggestion cards set only
  // `seriesType`, so keep their non-default value over the mapped one; `Auto` and an unset value still map.
  const keepPanelSeriesType = typeof panelSeriesType === 'string' && panelSeriesType !== 'Auto';
  return {
    ...existing,
    ...imported.options,
    ...(keepPanelSeriesType ? { [seriesTypePath]: panelSeriesType } : {}),
  };
}
