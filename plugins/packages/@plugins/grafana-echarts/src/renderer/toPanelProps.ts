// The props of `Panel` for a viz spec, made as Grafana makes them for a panel JSON (`spec.10`).
import {
  applyFieldOverrides,
  getThemeById,
  EventBusSrv,
  getPanelOptionsWithDefaults,
  type GrafanaTheme2,
} from '@grafana/data';
import { editorModePath, seriesTypePath } from 'editor/constants';
import { resolveSeriesType } from 'lib/echarts/charts/autoSeriesType';
import { isMultiValueSeriesType } from 'lib/echarts/charts/narrowing';
import { type PanelComponentProps } from 'lib/components/types';
import { applyLegendOverrides, type LegendOverrides, readLegendChange } from 'lib/grafana/fields/seriesConfig';
import { type PanelOptions } from 'types';
import { withoutCallOuts } from './callOuts';
import { migrateHistogramOption } from './histogramOption';
import { isObject } from './parseSpec';
import { type PanelEntry } from './panels';
import { MAX_SERIES } from './registry';
import { toSpecData } from './toPanelData';
import { TEXT_FIELD_FAMILIES, TRUNCATED_FAMILIES, truncateSeries } from './truncateSeries';
import { type VizSpec } from './vizSpec';

const themes = new Map<VizSpec['theme'], GrafanaTheme2>();

/**
 * The Grafana theme of `spec.theme` (`renderer.11`).
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/themes/createTheme.ts
 */
export function themeOf(mode: VizSpec['theme']): GrafanaTheme2 {
  let theme = themes.get(mode);
  if (!theme) {
    const base = getThemeById(`visual_refresh_${mode}`);
    theme = { ...base, flags: { ...base.flags, visualDesignRefresh: true } };
    themes.set(mode, theme);
  }
  return theme;
}

/**
 * Narrows the output of `getPanelOptionsWithDefaults` to the panel options type. The option builders of the plugin
 * make the object, and Grafana gives the same object to the panel with no other check. Not every panel has each
 * option of `PanelOptions` (the geo panel has no legend), as in Grafana.
 */
const isPanelOptions = (options: unknown): options is PanelOptions => isObject(options);

const identity = (value: string) => value;
const noop = () => {};

/**
 * The legend changes of the user: the state to draw with, and where one new change goes (`renderer.34`,
 * `renderer.35`). The owner of the hook merges the change into the state.
 */
export interface LegendHook {
  overrides?: LegendOverrides;
  onChange: (change: LegendOverrides) => void;
}

/** `Panel` props with no size. The size comes from `el` when the Renderer draws. */
export type SpecPanelProps = Omit<PanelComponentProps, 'width' | 'height'>;

/**
 * The options and field config get the defaults of the plugin, as in Grafana (`getPanelOptionsWithDefaults`).
 * Then the field overrides are applied to the frames, as `VizPanel.applyFieldConfig` does in Grafana.
 * The panel gets no ad-hoc filter handler. `toSpecData` removes links and actions from the spec and frames. Only the
 * Renderer can add Ask in chat (`renderer.12`).
 * The Renderer supplies the handler for time range changes when it draws the panel (`renderer.74`).
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/panel/getPanelOptionsWithDefaults.ts
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/field/fieldOverrides.ts
 */
export const toPanelProps = (spec: VizSpec, entry: PanelEntry): SpecPanelProps => preparePanel(spec, entry).props;

/**
 * `toPanelProps`, and the number of series that the `series-truncated` cut leaves out (`state.19`). The cut runs
 * before the field overrides, only for the families of `TRUNCATED_FAMILIES`. A candlestick is not cut: it
 * draws one series from several number fields of the first frame, as `PanelContent` resolves the series type. A
 * boxplot draws one series for each frame, so its cut keeps the first frames.
 */
export function preparePanel(
  spec: VizSpec,
  entry: PanelEntry,
  legend?: LegendHook
): { props: SpecPanelProps; omittedSeries: number } {
  const theme = themeOf(spec.theme);
  const { options: specOptions, fieldConfig: specFieldConfig } = getPanelOptionsWithDefaults({
    plugin: entry.plugin,
    // The `histogram` chart row of the contract has the `histogram` switch. It becomes the series type here.
    currentOptions: migrateHistogramOption(spec.panel.options),
    currentFieldConfig: withoutCallOuts(spec.panel.fieldConfig),
    isAfterPluginChange: false,
  });
  // `renderer.35`: the legend changes of the user win over the overrides of the viz spec.
  const fieldConfig = legend?.overrides ? applyLegendOverrides(specFieldConfig, legend.overrides) : specFieldConfig;
  if (!isPanelOptions(specOptions)) {
    throw new Error(`The options of ${spec.panel.type} are not an object`);
  }
  // `renderer.68`: the Renderer has no panel editor, so the editor mode of the viz spec has no effect. In the
  // Default mode, the panel draws each `advanced` option with its default (`applyEditorModeDefaults`).
  const options: PanelOptions = { ...specOptions, [editorModePath]: 'advanced' };
  const data = toSpecData(spec, entry);
  if (data.classicHistogramMetric) {
    options.filterValues = { le: 0, ...options.filterValues };
    const unit = data.classicHistogramMetric.endsWith('_seconds_bucket')
      ? 's'
      : data.classicHistogramMetric.endsWith('_bytes_bucket')
        ? 'bytes'
        : undefined;
    if (unit && !options.yAxis?.unit) {
      options.yAxis = { ...options.yAxis, unit };
    }
  }
  const seriesType = resolveSeriesType(options[seriesTypePath], data.series, entry.family);
  let cut = { series: data.series, omitted: 0 };
  if (seriesType === 'boxplot') {
    // shortcut: this counts each frame as one series, also a frame that the boxplot does not draw. Upgrade when
    // a viz spec mixes boxplot frames with other frames.
    cut = { series: data.series.slice(0, MAX_SERIES), omitted: Math.max(0, data.series.length - MAX_SERIES) };
  } else if (TRUNCATED_FAMILIES.has(entry.family) && !isMultiValueSeriesType(seriesType)) {
    cut = truncateSeries(data.series, MAX_SERIES, {
      keepFramesWithNoNumberField: TEXT_FIELD_FAMILIES.has(entry.family),
    });
  }
  const series = applyFieldOverrides({
    data: cut.series,
    fieldConfig,
    fieldConfigRegistry: entry.plugin.fieldConfigRegistry,
    replaceVariables: identity,
    theme,
    timeZone: spec.timeZone,
  });
  const props: SpecPanelProps = {
    id: 1,
    title: '',
    family: entry.family,
    data: { ...data, series },
    timeRange: data.timeRange,
    timeZone: spec.timeZone,
    options,
    fieldConfig,
    transparent: false,
    renderCounter: 0,
    eventBus: new EventBusSrv(),
    replaceVariables: identity,
    onOptionsChange: noop,
    // `renderer.34`: a legend action gives the new field config. The viz spec does not change.
    onFieldConfigChange: (next) => {
      const change = readLegendChange(next, fieldConfig);
      // A write that is not a legend change (the positions of a relations drag) does not draw again. A new draw sets
      // the positions of the viz spec, and the dragged node goes back.
      if (change.hide !== undefined || change.colors.size > 0) {
        legend?.onChange(change);
      }
    },
    onChangeTimeRange: noop,
  };
  return { props, omittedSeries: cut.omitted };
}
