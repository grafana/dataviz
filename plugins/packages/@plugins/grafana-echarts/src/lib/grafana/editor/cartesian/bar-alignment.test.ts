import { type FieldConfigEditorBuilder, type SelectableValue } from '@grafana/data';
import { type EChartsGraphFieldConfig } from 'editor/types';
import { addCartesianBarAlignmentFieldConfig } from './bar-alignment';

type Item = {
  settings: { options: SelectableValue[] };
  showIf: (config: Partial<EChartsGraphFieldConfig>) => boolean;
};
let item: Item = { settings: { options: [] }, showIf: () => false };
// A builder that keeps the config of the property.
const builder = {
  addRadio: (config: Item) => {
    item = config;
    return builder;
  },
} as unknown as FieldConfigEditorBuilder<EChartsGraphFieldConfig>;
addCartesianBarAlignmentFieldConfig(builder);

describe('addCartesianBarAlignmentFieldConfig', () => {
  it('gives the three core values, each with an icon and a tooltip', () => {
    expect(item.settings.options.map((option) => option.value)).toEqual([-1, 0, 1]);
    for (const option of item.settings.options) {
      expect(option.icon).toEqual(expect.any(String));
      expect(option.description).toEqual(expect.any(String));
    }
  });

  // The field can be a bar from the panel series type, which the field config does not have.
  it.each([
    [undefined, true],
    ['Auto', true],
    ['bar', true],
    ['line', false],
    ['scatter', false],
  ] as const)('shows for the field series type %s: %s', (seriesType, shown) => {
    expect(item.showIf({ seriesType })).toBe(shown);
  });
});
