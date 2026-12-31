import { type PanelOptionsEditorBuilder } from '@grafana/data';
import { t } from '@grafana/i18n';
import {
  GAUGE_ORIENTATION_DEFAULT,
  gaugeCategoryName,
  gaugeOrientationOptions,
  gaugeOrientationPath,
} from 'editor/gauge';
import { type PanelOptions } from 'types';

/** The "Orientation" radio (Auto / Horizontal / Vertical), as core Gauge. `layoutRepeaterCells` applies the value. */
export function addGaugeOrientationOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  builder.addRadio({
    path: gaugeOrientationPath,
    name: t('gauge.orientation.name', 'Orientation'),
    description: t('gauge.orientation.description', 'Layout orientation'),
    category: [gaugeCategoryName],
    defaultValue: GAUGE_ORIENTATION_DEFAULT,
    settings: { options: gaugeOrientationOptions },
  });
}
