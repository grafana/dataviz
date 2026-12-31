import { type PanelOptionsEditorBuilder } from '@grafana/data';
import { t } from '@grafana/i18n';
import { gaugeCategoryName, gaugeNeutralPath } from 'editor/gauge';
import { type PanelOptions } from 'types';

/** The "Neutral value" number, as core Gauge. `getGaugeBarSeries` reads the value. */
export function addGaugeNeutralOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  builder.addNumberInput({
    path: gaugeNeutralPath,
    name: t('gauge.neutral.name', 'Neutral value'),
    description: t('gauge.neutral.description', 'Leave empty to use Min as neutral point'),
    category: [gaugeCategoryName],
    // Core sets `step: 1`. Here a step that is an integer gives the option an integer schema (`chartOptions.ts`), and
    // a decimal neutral value is valid. The default step of a number input is also 1.
    settings: { placeholder: t('gauge.neutral.placeholder', 'none') },
  });
}
