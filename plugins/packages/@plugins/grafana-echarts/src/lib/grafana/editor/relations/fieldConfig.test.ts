import { FieldConfigEditorBuilder } from '@grafana/data';
import { type EChartsRelationsFieldConfig } from 'editor/relations/types';
import { fillStandardRegistries } from 'lib/grafana/registries/standardRegistries';
import { type PanelOptions } from 'types';
import { addRelationsCustomConfig } from './fieldConfig';

fillStandardRegistries();
const builder = new FieldConfigEditorBuilder<EChartsRelationsFieldConfig, PanelOptions>();
addRelationsCustomConfig(builder);

it.each([
  ['graph', 'none', true],
  ['graph', 'force', false],
  ['sankey', 'force', true],
  ['chord', 'none', false],
] as const)('offers node pins for %s with layout %s: %s', (seriesType, relationsLayout, visible) => {
  const context = { data: [], options: { seriesType, relationsLayout } as PanelOptions };
  for (const path of ['fixedX', 'fixedY']) {
    const item = builder.getItems().find((entry) => entry.path === path);
    expect(item?.showIfOverride?.(context)).toBe(visible);
  }
});
