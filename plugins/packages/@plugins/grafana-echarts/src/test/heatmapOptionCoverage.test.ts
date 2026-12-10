import { PanelOptionsEditorBuilder, type StandardEditorContext } from '@grafana/data';
import path from 'node:path';
import 'test/standardRegistries';
import { HEATMAP_OPTION_BASELINES, type Layout } from 'test/heatmapOptionBaselines';
import { parseTests } from 'test/testSource';
import { type PanelOptions } from 'types';

jest.mock('@grafana/i18n', () => ({ initPluginTranslations: jest.fn(), t: (key: string) => key }));

/**
 * **Each Heatmap option has a canvas baseline, or a reason for none, in each layout.**
 *
 * The options come from the options pane of the module. `test/heatmapOptionBaselines.ts` has an entry for each option
 * and layout. A new option without an entry fails here, and so does an entry that names a test that does not exist.
 */
const COMPONENTS = path.join(__dirname, '../lib/components');

/** Every option path of the module. The options of the legend and the tooltip are one option each. */
const registeredOptions = async () => {
  const { plugin } = await import('modules/heatmap/module');
  const builder = new PanelOptionsEditorBuilder<PanelOptions>();
  plugin.getPanelOptionsSupplier()(builder, { data: [] } as StandardEditorContext<PanelOptions>);
  return [
    ...new Set(builder.getItems().map(({ path }) => (/^(legend|tooltip)\./.test(path) ? path.split('.')[0] : path))),
  ];
};

describe('heatmap option baselines', () => {
  it('finds the options', async () => {
    expect((await registeredOptions()).length).toBeGreaterThan(30);
  });

  it('has an entry for each option, in each layout', async () => {
    const entries = Object.fromEntries(
      Object.entries(HEATMAP_OPTION_BASELINES).map(([option, layouts]) => [option, Object.keys(layouts).sort()])
    );
    const missing = (await registeredOptions()).filter(
      (option) => JSON.stringify(entries[option]) !== JSON.stringify(['binned', 'matrix'])
    );
    expect(missing).toEqual([]);
  });

  it('has no entry for an option that the editor does not have', async () => {
    const options = await registeredOptions();
    expect(Object.keys(HEATMAP_OPTION_BASELINES).filter((option) => !options.includes(option))).toEqual([]);
  });

  const entries = Object.entries(HEATMAP_OPTION_BASELINES).flatMap(([option, layouts]) =>
    (Object.entries(layouts) as Array<[Layout, (typeof layouts)[Layout]]>).map(
      ([layout, entry]) => [`${option} (${layout})`, entry] as const
    )
  );

  it.each(entries.flatMap(([name, entry]) => ('existing' in entry ? [[name, ...entry.existing] as const] : [])))(
    '%s cites a canvas test that exists',
    (_name, file, testName) => {
      expect(parseTests(path.join(COMPONENTS, file)).map((test) => test.fullName)).toContain(testName);
    }
  );

  it.each(entries.flatMap(([name, entry]) => ('none' in entry ? [[name, entry.none] as const] : [])))(
    '%s gives a reason for no baseline',
    (_name, reason) => {
      expect(reason.length).toBeGreaterThan(10);
    }
  );
});
