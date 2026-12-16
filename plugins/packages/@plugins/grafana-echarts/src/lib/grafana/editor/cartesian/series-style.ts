import { type FieldConfigEditorBuilder } from '@grafana/data';
import { getGraphFieldOptions } from '@grafana/ui';
import { cartesianGraphStylesCategoryName } from 'editor/cartesian';
import { type EChartsGraphFieldConfig } from 'editor/types';

/**
 * Register the Gradient mode, Point size, Show points, Bar width factor and Show values field settings of core Time
 * series. Gradient mode has no
 * panel option: line series (`getLineGradientColors`) and the `histogram` series type (`getHistogramFill`) read it from
 * each field. Point size, Show points, Bar width factor and Show values are for overrides only. The panel
 * options set the defaults. A field value wins over the panel option (`resolveFieldStyleOptions`). Line width and
 * Fill opacity are registered by `addCartesianHistogramFieldConfig`, and each mode reads them per field.
 * Core source: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/config.ts
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-support-for-field-config
 */
export function addCartesianSeriesStyleFieldConfig(builder: FieldConfigEditorBuilder<EChartsGraphFieldConfig>) {
  const category = [cartesianGraphStylesCategoryName];
  const description = 'Empty uses the panel option.';
  builder
    .addRadio({
      path: 'gradientMode',
      name: 'Gradient mode',
      category,
      description:
        'The gradient of line series and of histogram bars. Empty draws no gradient. Scheme is for lines only.',
      settings: { options: getGraphFieldOptions().fillGradient },
    })
    .addSliderInput({
      path: 'pointSize',
      name: 'Point size',
      category,
      description,
      settings: { min: 0, max: 40, step: 1 },
      hideFromDefaults: true,
    })
    .addRadio({
      path: 'showPoints',
      name: 'Show points',
      category,
      description,
      settings: { options: getGraphFieldOptions().showPoints },
      hideFromDefaults: true,
    })
    // Core "Bar width factor": the same path and limits. The panel "Bar width" (a percent) sets the default.
    .addSliderInput({
      path: 'barWidthFactor',
      name: 'Bar width factor',
      category,
      description: 'The bar width of a bar series, as a part of the band (1 is the full band). ' + description,
      settings: { min: 0.05, max: 1, step: 0.05 },
      hideFromDefaults: true,
    })
    .addBooleanSwitch({
      path: 'showValues',
      name: 'Show values',
      category,
      description: 'On labels each point or bar of the field. Off draws no labels. The panel option sets the default.',
      hideFromDefaults: true,
    });
}
