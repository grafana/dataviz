import { type FieldConfigEditorBuilder, histogramFieldInfo, type PanelOptionsEditorBuilder } from '@grafana/data';
import { commonOptionsBuilder } from '@grafana/ui';
import { histogramCategoryName } from 'editor/cartesian';
import { seriesTypePath } from 'editor/constants';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { HISTOGRAM_COUNT_AXIS_OMITTED } from 'lib/grafana/fields/histogramStyle';
import { type PanelOptions } from 'types';

const isHistogram = (options: PanelOptions) => options[seriesTypePath] === 'histogram';

/**
 * Register the bucket options of the core Histogram panel: Bucket count, Bucket size, Bucket offset and Combine
 * series. They show when the series type is `histogram`. The names and descriptions are the core texts of
 * `histogramFieldInfo`. Rendered by `buildHistogramOption`.
 * https://grafana.com/developers/plugin-tools/reference/panel-options
 */
export function addCartesianHistogramOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  const category = [histogramCategoryName];
  builder
    .addNumberInput({
      path: 'bucketCount',
      name: histogramFieldInfo.bucketCount.name,
      category,
      description: histogramFieldInfo.bucketCount.description,
      settings: { placeholder: 'Default: 30', min: 0 },
      showIf: isHistogram,
    })
    .addNumberInput({
      path: 'bucketSize',
      name: histogramFieldInfo.bucketSize.name,
      category,
      // Grafana gives no description for the bucket size.
      description:
        histogramFieldInfo.bucketSize.description ?? 'The size of each bucket. Empty picks a size from the data.',
      settings: { placeholder: 'Auto', min: 0 },
      showIf: isHistogram,
    })
    .addNumberInput({
      path: 'bucketOffset',
      name: histogramFieldInfo.bucketOffset.name,
      category,
      description: histogramFieldInfo.bucketOffset.description,
      settings: { placeholder: 'Default: 0', min: 0 },
      showIf: isHistogram,
    })
    .addBooleanSwitch({
      path: 'combine',
      name: histogramFieldInfo.combine.name,
      category,
      description: histogramFieldInfo.combine.description,
      showIf: isHistogram,
    });
}

/** The IDs of the Axis options that histogram mode does not apply to the count axis: Scale, Centered zero and Soft min. */
export const AXIS_PATHS_HIDDEN_IN_HISTOGRAM: readonly string[] = Object.keys(HISTOGRAM_COUNT_AXIS_OMITTED);

/** True for the panel options of the histogram mode. The editor context gives the options as `unknown`. */
const isHistogramContext = (options: unknown) =>
  typeof options === 'object' &&
  options !== null &&
  seriesTypePath in options &&
  options[seriesTypePath] === 'histogram';

/**
 * Hide the Axis options that the histogram mode does not use. Call it after `addAxisConfig`.
 * Grafana 13.3 and later give the panel options to `showIf` and `showIfOverride`. Before 13.3 there is no
 * context, so the options stay in the editor.
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-support-for-field-config
 */
export function hideAxisConfigInHistogram(builder: FieldConfigEditorBuilder<EChartsGraphFieldConfig>) {
  for (const item of builder.getItems()) {
    if (!AXIS_PATHS_HIDDEN_IN_HISTOGRAM.includes(item.id)) {
      continue;
    }
    const showIf = item.showIf;
    item.showIf = (config, data, annotations, context) =>
      !isHistogramContext(context?.options) && (showIf ? showIf(config, data, annotations, context) : true);
    item.showIfOverride = (context) => !isHistogramContext(context.options);
  }
}

/**
 * Register the field settings of the core Histogram panel: Stacking (with a group in an override), Line width
 * and Fill opacity. The `histogram` series type reads them from each field (`getHistogramFieldStyles`). The
 * time series and category modes read Line width and Fill opacity per field (`resolveFieldStyleOptions`).
 * They have no default value. Thus a panel with no field setting keeps its panel options (`stacking`,
 * `barFillOpacity` and `lineWidth`). A histogram does not read the panel `lineWidth`. Gradient mode is registered by `addCartesianSeriesStyleFieldConfig`.
 * Core source: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/histogram/module.tsx
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-support-for-field-config
 */
export function addCartesianHistogramFieldConfig(builder: FieldConfigEditorBuilder<EChartsGraphFieldConfig>) {
  const category = [histogramCategoryName];
  const description = 'Empty uses the panel option.';
  commonOptionsBuilder.addStackingConfig(builder, undefined, category);
  builder
    .addSliderInput({
      path: 'lineWidth',
      name: 'Line width',
      category,
      description: 'Empty uses the panel option. For a histogram, empty is 1.',
      settings: { min: 0, max: 10, step: 1 },
    })
    .addSliderInput({
      path: 'fillOpacity',
      name: 'Fill opacity',
      category,
      description,
      settings: { min: 0, max: 100, step: 1 },
    });
}
