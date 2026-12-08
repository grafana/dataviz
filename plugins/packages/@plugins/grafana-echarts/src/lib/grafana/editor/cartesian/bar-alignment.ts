import { FieldType, type FieldConfigEditorBuilder } from '@grafana/data';
import { BarAlignment } from '@grafana/schema';
import { getGraphFieldOptions } from '@grafana/ui';
import { cartesianGraphStylesCategoryName } from 'editor/cartesian';
import { type EChartsGraphFieldConfig } from 'editor/types';

/**
 * Register the core Time series "Bar alignment" field config (`custom.barAlignment`, default `0`, the center),
 * with field overrides. The options are the core options (`getGraphFieldOptions().barAlignment`).
 * The core registration: `getGraphFieldConfig` in public/app/plugins/panel/timeseries/config.ts.
 * Rendered by `timeSeriesToEChartsOption` in `lib/echarts/converters/timeSeries.ts`.
 * https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/time-series/#bar-alignment
 */
export function addCartesianBarAlignmentFieldConfig(builder: FieldConfigEditorBuilder<EChartsGraphFieldConfig>) {
  builder.addRadio({
    path: 'barAlignment',
    name: 'Bar alignment',
    description: 'The position of a bar on a time axis: before, at the center of, or after its time.',
    category: [cartesianGraphStylesCategoryName],
    defaultValue: BarAlignment.Center,
    // The core options have no label. Each has an icon (`gf-bar-alignment-*`) and a description, shown as a tooltip.
    settings: { options: getGraphFieldOptions().barAlignment },
    shouldApply: (field) => field.type !== FieldType.time,
    // Only bar series read it. A field-config `showIf` sees only the config of this field, not the panel series type.
    showIf: (config) => config.seriesType === undefined || config.seriesType === 'Auto' || config.seriesType === 'bar',
  });
}
