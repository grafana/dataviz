import { FieldType, type FieldConfigEditorBuilder, identityOverrideProcessor } from '@grafana/data';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { InsertNullsEditor } from 'lib/grafana/editor/timeline/InsertNullsEditor';
import { showIfLineFieldConfig } from './series-types';

/**
 * Register the core Time series "Disconnect values" field config (`custom.insertNulls`, default
 * `false`), with field overrides. The core registration: `getGraphFieldConfig` in
 * public/app/plugins/panel/timeseries/config.ts. Applied by `lib/grafana/insertNulls.ts`.
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/custom-panel-option-editors
 */
export function addCartesianInsertNullsFieldConfig(builder: FieldConfigEditorBuilder<EChartsGraphFieldConfig>) {
  builder.addCustomEditor<{}, boolean | number>({
    id: 'insertNulls',
    path: 'insertNulls',
    name: 'Disconnect values',
    description: 'Show a gap where the time between values is more than the threshold. Applies to line series.',
    category: ['Graph styles'],
    defaultValue: false,
    editor: InsertNullsEditor,
    override: InsertNullsEditor,
    shouldApply: (field) => field.type !== FieldType.time,
    // Core shows it only for the line draw style.
    showIf: showIfLineFieldConfig,
    process: identityOverrideProcessor,
  });
}
