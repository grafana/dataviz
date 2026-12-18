import { type PanelOptionsEditorBuilder } from '@grafana/data';
import { cartesianGraphStylesCategoryName } from 'editor/cartesian';
import { seriesTypePath } from 'editor/constants';
import { type PanelOptions } from 'types';

/**
 * Register the "Show mean" switch of a boxplot. Rendered by `buildBoxplots`. Boxplot is a panel series type
 * only (no field override sets it), so the `showIf` reads the panel option and no editor context.
 * https://grafana.com/developers/plugin-tools/reference/panel-options
 */
export function addCartesianBoxplotOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  builder.addBooleanSwitch({
    category: [cartesianGraphStylesCategoryName],
    path: 'boxplotShowMean',
    name: 'Show mean',
    description: 'Draw the mean of each box as a marker. Only a box that is calculated from raw values has a mean.',
    defaultValue: false,
    showIf: (options) => options[seriesTypePath] === 'boxplot',
  });
}
