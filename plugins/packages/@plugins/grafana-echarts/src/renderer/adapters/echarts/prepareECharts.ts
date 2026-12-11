// The ECharts step of `preparePanel`: the legend changes of the user, the options that only these panels have, the
// `series-truncated` cut (`state.19`) and the geo notices (`state.11`).
import { type Notice } from '@grafana/viz-contract/renderer-api';
import { editorModePath, seriesTypePath } from 'editor/constants';
import { type ChartFamily, resolveSeriesType } from 'lib/echarts/charts/autoSeriesType';
import { isMultiValueSeriesType } from 'lib/echarts/charts/narrowing';
import {
  applyLegendOverrides,
  type LegendOverrides,
  mergeLegendOverrides,
  readLegendChange,
} from 'lib/grafana/fields/seriesConfig';
import { type PanelOptions } from 'types';
import { type PrepareInput, type PrepareOutput } from '../../adapter';
import { noticeMessage } from '../../messages';
import { isObject } from '../../parseSpec';
import { MAX_SERIES } from '../../registry';
import { geoNotices } from './geoNotices';
import { migrateHistogramOption } from './histogramOption';
import { TEXT_FIELD_FAMILIES, TRUNCATED_FAMILIES, truncateSeries } from './truncateSeries';

/**
 * The legend changes of the user for each `render` call (`renderer.34` to `renderer.37`). They live here, in memory,
 * until `destroy`: `update` draws each new viz spec with them. They go to no other object, and a new `render` starts
 * with none.
 */
const legends = new WeakMap<object, LegendOverrides>();

/**
 * Narrows the output of `getPanelOptionsWithDefaults` to the panel options type. The option builders of the plugin
 * make the object, and Grafana gives the same object to the panel with no other check. Not every panel has each
 * option of `PanelOptions` (the geo panel has no legend), as in Grafana.
 */
const isPanelOptions = (options: unknown): options is PanelOptions => isObject(options);

/**
 * The cut runs before the field overrides, only for the families of `TRUNCATED_FAMILIES`. A candlestick is not cut:
 * it draws one series from several number fields of the first frame, as `PanelContent` resolves the series type. A
 * boxplot draws one series for each frame, so its cut keeps the first frames.
 */
export function prepareECharts(
  { spec, options: specOptions, fieldConfig: specFieldConfig, series, session, redraw }: PrepareInput,
  family: ChartFamily
): PrepareOutput {
  // `renderer.35`: the legend changes of the user win over the overrides of the viz spec.
  const overrides = legends.get(session);
  const fieldConfig = overrides ? applyLegendOverrides(specFieldConfig, overrides) : specFieldConfig;
  // The `histogram` chart row of the contract has the `histogram` switch. It becomes the series type here.
  const migrated = migrateHistogramOption(specOptions);
  if (!isPanelOptions(migrated)) {
    throw new Error(`The options of ${spec.panel.type} are not an object`);
  }
  // `renderer.68`: the Renderer has no panel editor, so the editor mode of the viz spec has no effect. In the
  // Default mode, the panel draws each `advanced` option with its default (`applyEditorModeDefaults`).
  const options: PanelOptions = { ...migrated, [editorModePath]: 'advanced' };
  const seriesType = resolveSeriesType(options[seriesTypePath], series, family);
  let cut = { series, omitted: 0 };
  if (seriesType === 'boxplot') {
    // shortcut: this counts each frame as one series, also a frame that the boxplot does not draw. Upgrade when
    // a viz spec mixes boxplot frames with other frames.
    cut = { series: series.slice(0, MAX_SERIES), omitted: Math.max(0, series.length - MAX_SERIES) };
  } else if (TRUNCATED_FAMILIES.has(family) && !isMultiValueSeriesType(seriesType)) {
    cut = truncateSeries(series, MAX_SERIES, { keepFramesWithNoNumberField: TEXT_FIELD_FAMILIES.has(family) });
  }
  const notices: Notice[] = [];
  if (cut.omitted > 0) {
    notices.push({
      code: 'series-truncated',
      message: noticeMessage('series-truncated', { omitted: cut.omitted, maxSeries: MAX_SERIES }),
    });
  }
  // The options of the viz spec: the defaults of the plugin need no network, and give no notice.
  if (family === 'geo') {
    notices.push(...geoNotices(spec.panel.options));
  }
  return {
    options,
    fieldConfig,
    series: cut.series,
    notices,
    // `renderer.34`: a legend action draws the same viz spec with the new legend changes. The viz spec does not
    // change.
    onFieldConfigChange: (next) => {
      const change = readLegendChange(next, fieldConfig);
      // A write that is not a legend change (the positions of a relations drag) does not draw again. A new draw sets
      // the positions of the viz spec, and the dragged node goes back.
      if (change.hide !== undefined || change.colors.size > 0) {
        legends.set(session, mergeLegendOverrides(legends.get(session), change));
        redraw();
      }
    },
  };
}
