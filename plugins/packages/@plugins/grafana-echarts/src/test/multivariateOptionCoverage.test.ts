import { PanelOptionsEditorBuilder, type StandardEditorContext } from '@grafana/data';
import path from 'node:path';
import 'test/standardRegistries';
import { parseRunningTests } from 'test/testSource';
import { type PanelOptions } from 'types';

jest.mock('@grafana/i18n', () => ({ initPluginTranslations: jest.fn(), t: (key: string) => key }));

/**
 * **Each radar and parallel option has a canvas baseline.**
 *
 * The options come from the options pane of the module. Each option must have an entry in `BASELINES`, and the
 * entry must be the full name of a test in `multivariate.canvas.test.tsx`. A new option without a baseline fails here.
 */

/** Options that all panels share. They do not belong to the radar or parallel editor. */
const SHARED = /^(editorMode|animation|legend|tooltip)\b/;

const RADAR = 'multivariate (radar) canvas renders';
const PARALLEL = 'multivariate (parallel) canvas renders';

/** The test in `multivariate.canvas.test.tsx` that draws each option at a value that is not the default. */
const BASELINES: Record<string, string> = {
  seriesType: `${PARALLEL} base one axis per number field, one polyline per row`,
  colorByField: `${PARALLEL} color by the threshold color of the Color by field on each polyline`,
  radarFillArea: `${RADAR} options fill area`,
  radarShape: `${RADAR} options shape Circle`,
  radarLineWidth: `${RADAR} options line width`,
  radarSymbolSize: `${RADAR} options symbol size`,
  radarSplitNumber: `${RADAR} options rings`,
  radarTickLabels: `${RADAR} options tick labels`,
  parallelSmooth: `${PARALLEL} smooth curves the polylines through the axis crossings`,
  parallelLayout: `${PARALLEL} layout vertical (axes top-to-bottom)`,
  parallelLineWidth: `${PARALLEL} line style line width`,
  parallelLineOpacity: `${PARALLEL} line style line opacity`,
};

/** Every option path of the radar and parallel editor. */
const registeredOptions = async () => {
  const { plugin } = await import('modules/multivariate/module');
  // https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/panel/PanelPlugin.ts
  const builder = new PanelOptionsEditorBuilder<PanelOptions>();
  plugin.getPanelOptionsSupplier()(builder, { data: [] } as StandardEditorContext<PanelOptions>);
  return [...new Set(builder.getItems().map((item) => item.path))].filter((option) => !SHARED.test(option));
};

describe('multivariate option baselines', () => {
  it('has a baseline for each option, and no entry for an option that the editor does not have', async () => {
    expect((await registeredOptions()).sort()).toEqual(Object.keys(BASELINES).sort());
  });

  it.each(Object.entries(BASELINES))('%s cites a canvas test that exists', (_option, testName) => {
    const tests = parseRunningTests(path.join(__dirname, '../lib/components/multivariate.canvas.test.tsx'));
    expect(tests.map((test) => test.fullName)).toContain(testName);
  });
});
