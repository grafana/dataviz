import { type PanelOptionsEditorBuilder } from '@grafana/data';
import { type PanelOptions } from 'types';
import { addGaugeSegmentOptions } from './segments';

type Item = {
  path: string;
  defaultValue: number;
  settings: { min: number; max: number; step: number };
  showIf?: (options: Partial<PanelOptions>) => boolean;
};
const items: Item[] = [];
const builder = {
  addSliderInput: (config: Item) => {
    items.push(config);
    return builder;
  },
} as unknown as PanelOptionsEditorBuilder<PanelOptions>;
addGaugeSegmentOptions(builder);

describe('addGaugeSegmentOptions', () => {
  it('gives the ranges and defaults of core Gauge', () => {
    expect(items).toMatchObject([
      { path: 'segmentCount', defaultValue: 1, settings: { min: 1, max: 100, step: 1 } },
      { path: 'segmentSpacing', defaultValue: 0.3, settings: { min: 0, max: 1, step: 0.01 } },
    ]);
  });

  it.each([
    [undefined, false],
    [1, false],
    [2, true],
  ] as const)('shows the spacing for a segment count of %s: %s', (segmentCount, shown) => {
    expect(items[1].showIf?.({ segmentCount })).toBe(shown);
  });
});
