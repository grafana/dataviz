import { type PanelOptionsEditorBuilder } from '@grafana/data';
import { isRadarSelected, RADAR_TICK_LABELS_DEFAULT, radarTickLabelsPath } from 'editor/radar';
import { addAdvancedBooleanSwitch } from 'lib/grafana/editor/common/advanced-options';
import { type PanelOptions } from 'types';

/**
 * Register the Advanced radar "Tick labels" switch: the maximum of each axis, with
 * the unit of the field of that axis, as a second line of the axis name (ECharts
 * `radar.indicator.name`). Rendered by `getRadarComponent`.
 */
export function addRadarTickLabelsOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  addAdvancedBooleanSwitch(builder, {
    path: radarTickLabelsPath,
    name: 'Tick labels',
    description: 'Show the maximum of each axis, with the unit of its field.',
    defaultValue: RADAR_TICK_LABELS_DEFAULT,
    showIf: isRadarSelected,
  });
}
