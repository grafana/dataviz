import { type FieldConfigEditorBuilder, type SelectableValue } from '@grafana/data';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { addCartesianLineInterpolationFieldConfig } from './line-interpolation';

type Item = { settings: { options: SelectableValue[] } };
let item: Item = { settings: { options: [] } };
// A builder that keeps the config of the property.
const builder = {
  addRadio: (config: Item) => {
    item = config;
    return builder;
  },
} as unknown as FieldConfigEditorBuilder<EChartsGraphFieldConfig>;
addCartesianLineInterpolationFieldConfig(builder);

describe('addCartesianLineInterpolationFieldConfig', () => {
  it('gives each button an icon and a tooltip, because the core options have no label (#412)', () => {
    expect(item.settings.options).toHaveLength(4);
    for (const option of item.settings.options) {
      expect(option.icon).toEqual(expect.any(String));
      expect(option.description).toEqual(expect.any(String));
    }
  });
});
