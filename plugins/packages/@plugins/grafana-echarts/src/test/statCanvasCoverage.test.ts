import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PanelOptionsEditorBuilder, type StandardEditorContext, VizOrientation } from '@grafana/data';
import {
  BigValueColorMode,
  BigValueGraphMode,
  BigValueJustifyMode,
  BigValueTextMode,
  PercentChangeColorMode,
} from '@grafana/schema';

// Fills the registries that Grafana fills before it loads a plugin. It must load before the stat module.
import 'test/standardRegistries';
import { plugin as stat } from 'modules/stat/module';
import { type PanelOptions } from 'types';

/**
 * **Each value of each stat option has a canvas baseline.**
 *
 * This test reads the options from the stat plugin (`modules/stat/module.tsx`). Each value of each option must
 * have an entry in `BASELINES`, and the entry must be the name of a baseline in the snapshot file of
 * `stat.canvas.test.tsx`. A new option or value without a baseline fails here.
 */

/** "Value options" that select the data of a cell and do not change how the panel draws a cell. */
const DATA_OPTIONS = new Set(['reduceOptions.limit', 'reduceOptions.calcs', 'reduceOptions.fields']);

const SNAPSHOTS = readFileSync(
  path.join(__dirname, '../lib/components/__snapshots__/stat.canvas.test.tsx.snap'),
  'utf8'
);

const BASE = 'layouts one value, stacked with a sparkline';

/** The test in `stat.canvas.test.tsx` that draws each value of each option. `set`: a size option with a number. */
const BASELINES: Record<string, Record<string, string>> = {
  'reduceOptions.values': {
    false: BASE,
    true: 'value options All values: one cell for each row, with no sparkline and no percent change',
  },
  'text.titleSize': { set: 'text size a set size for the name and for the value' },
  'text.valueSize': { set: 'text size a set size for the name and for the value' },
  'text.percentSize': { set: 'text size a set size for the percent change' },
  orientation: {
    [VizOrientation.Auto]: 'layouts four values in a grid',
    [VizOrientation.Horizontal]: 'orientation Horizontal: one cell for each row of the panel',
    [VizOrientation.Vertical]: 'orientation Vertical: one cell for each column of the panel',
  },
  textMode: {
    [BigValueTextMode.Auto]: BASE,
    [BigValueTextMode.Value]: 'text mode Value: four values in a grid, with no names',
    [BigValueTextMode.ValueAndName]: 'layouts one value with its name, stacked with a sparkline',
    [BigValueTextMode.Name]: 'text mode Name: the name as the large text',
    [BigValueTextMode.None]: 'text mode None: the sparkline only',
  },
  wideLayout: { true: 'layouts wide with a sparkline', false: 'layouts wide layout off' },
  colorMode: {
    [BigValueColorMode.None]: 'color mode None',
    [BigValueColorMode.Value]: 'color mode Value, with the color of a threshold',
    [BigValueColorMode.Background]: 'color mode Background Gradient',
    [BigValueColorMode.BackgroundSolid]: 'color mode Background Solid',
  },
  graphMode: {
    [BigValueGraphMode.None]: 'graph mode None: the value at the center, with no sparkline',
    [BigValueGraphMode.Area]: BASE,
  },
  justifyMode: {
    [BigValueJustifyMode.Auto]: 'layouts one value with its name, stacked with a sparkline',
    [BigValueJustifyMode.Center]: 'text alignment Center, stacked with a sparkline',
  },
  showPercentChange: { true: 'percent change an increase, stacked with a sparkline', false: BASE },
  percentChangeColorMode: {
    [PercentChangeColorMode.Standard]: 'percent change an increase, stacked with a sparkline',
    [PercentChangeColorMode.Inverted]: 'percent change the color mode Inverted',
    [PercentChangeColorMode.SameAsValue]: 'percent change the color mode Same as Value, four values in a grid',
  },
};

/** Each option with each of its values: the listed values, On and Off for a switch, `set` for a size. */
const optionValues = (): string[][] => {
  // https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/panel/PanelPlugin.ts
  const builder = new PanelOptionsEditorBuilder<PanelOptions>();
  stat.getPanelOptionsSupplier()(builder, { data: [] } as StandardEditorContext<PanelOptions>);
  const items = builder.getItems().filter((item) => !DATA_OPTIONS.has(item.path));

  return items.flatMap((item) => {
    const listed: Array<{ value: unknown }> | undefined = item.settings?.options;
    const values =
      listed?.map((option) => option.value) ?? (typeof item.defaultValue === 'boolean' ? [true, false] : ['set']);
    return values.map((value) => [item.path, String(value)]);
  });
};

describe('stat canvas coverage', () => {
  const cases = optionValues();

  it('finds the options and their values', () => {
    expect(cases.length).toBeGreaterThan(20);
  });

  it.each(cases)('%s = %s has a canvas baseline', (option, value) => {
    const name = BASELINES[option]?.[value];

    expect(name).toBeDefined();
    expect(SNAPSHOTS).toContain(`exports[\`stat canvas snapshots ${name} 1\`]`);
  });
});
