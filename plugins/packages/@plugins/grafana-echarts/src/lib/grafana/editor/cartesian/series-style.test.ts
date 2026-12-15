import { FieldConfigEditorBuilder } from '@grafana/data';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { fillStandardRegistries } from 'lib/grafana/registries/standardRegistries';
import { addCartesianSeriesStyleFieldConfig } from './series-style';

// The option builders look up their editors in the standard registry. Outside Grafana it is empty.
fillStandardRegistries();
const builder = new FieldConfigEditorBuilder<EChartsGraphFieldConfig>();
addCartesianSeriesStyleFieldConfig(builder);

describe('addCartesianSeriesStyleFieldConfig', () => {
  // The panel option "Show values" is the control of the defaults (#127).
  it('registers Show values for overrides only', () => {
    expect(builder.getItems().find((item) => item.id === 'showValues')!.hideFromDefaults).toBe(true);
  });
});
