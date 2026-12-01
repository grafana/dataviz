// Tests of the `chart-options.json` checks. Run: node --test 'scripts/*.test.mjs' (`pnpm run test:ci` runs it after
// Jest). Each test breaks the file of the build in one way. https://nodejs.org/api/test.html
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { builtPanelVersionProblems, chartOptionsFile, chartOptionsProblems } from './renderer-chart-options.mjs';

/** The problems of the file after `change`, which gets a copy. */
const problemsAfter = (change) => {
  const file = structuredClone(chartOptionsFile());
  change(file);
  return chartOptionsProblems(file);
};
const option = { path: 'x', description: 'An option', tier: 'default', schema: { type: 'boolean' } };

describe('the built plugin.json files', () => {
  const versions = { 'app-panel': '1.0.0', 'grafana-relations-panel': '2.0.0' };
  /** The problems of a build folder with `plugin.json` files: the key is the folder of a file, from the root. */
  const problemsOf = (files) => {
    const dir = mkdtempSync(join(tmpdir(), 'panel-versions-'));
    try {
      for (const [folder, [id, version]] of Object.entries(files)) {
        mkdirSync(join(dir, folder), { recursive: true });
        writeFileSync(join(dir, folder, 'plugin.json'), JSON.stringify({ id, info: { version } }));
      }
      return builtPanelVersionProblems(dir, versions);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const app = { '': ['the-app', '1.0.0'], 'modules/a': ['app-panel', '1.0.0'] };

  test('of the app build pass, and its copy of a panel that is released on its own is not read', () => {
    assert.deepEqual(problemsOf({ ...app, 'modules/relations': ['grafana-relations-panel', '1.0.0'] }), []);
  });

  test('of a standalone build pass with the version of the panel', () => {
    assert.deepEqual(problemsOf({ '': ['grafana-relations-panel', '2.0.0'] }), []);
  });

  test('fail with another version, and with the placeholder of a file that is not built', () => {
    assert.deepEqual(problemsOf({ ...app, 'modules/a': ['app-panel', '%VERSION%'] }), [
      'app-panel: the built plugin.json has %VERSION%, but panels has 1.0.0',
    ]);
    assert.deepEqual(problemsOf({ '': ['grafana-relations-panel', '1.0.0'] }), [
      'grafana-relations-panel: the built plugin.json has 1.0.0, but panels has 2.0.0',
    ]);
  });

  test('fail when the build has no panel', () => {
    assert.match(
      problemsOf({ '': ['the-app', '1.0.0'], 'modules/x': ['other', '1.0.0'] })[0],
      /has no built plugin.json/
    );
  });
});

describe('chart-options.json', () => {
  test('of the build has no problem', () => {
    assert.deepEqual(chartOptionsProblems(chartOptionsFile()), []);
  });

  // contract-rule: delivery.20
  test('fails when the file does not validate against its schema', () => {
    assert.match(
      problemsAfter((file) => (file.charts.stat.options[0].tier = 'expert'))[0],
      /^\/charts\/stat\/options\/0/
    );
  });

  test('fails when a chart row has no entry', () => {
    assert.match(problemsAfter((file) => delete file.charts.stat)[0], /^charts: .*expected the rows/);
  });

  test('fails when a default does not validate against its schema', () => {
    assert.deepEqual(
      problemsAfter((file) => file.charts.stat.options.push({ ...option, default: 1 })),
      ['charts.stat.options x: the default 1 does not validate against the schema']
    );
  });

  // contract-rule: delivery.17
  test('fails when a path is the start of another path, or the chart row sets it', () => {
    assert.deepEqual(
      problemsAfter((file) => {
        file.charts.stat.options.push(option, { ...option, path: 'x.y' });
        file.charts.timeseries.options.push({ ...option, path: 'seriesType' });
      }),
      [
        'charts.timeseries.options seriesType: the chart row sets it',
        'charts.stat.options x: is the start of another path',
      ]
    );
  });

  // contract-rule: delivery.24
  test('fails when panels does not have exactly the panels of the charts, each with its version', () => {
    assert.match(problemsAfter((file) => delete file.panels['grafana-echartsstat-panel'])[0], /^panels: /);
    assert.deepEqual(
      problemsAfter((file) => (file.panels['grafana-echartsstat-panel'].pluginVersion = '9.9.9')),
      [
        `panels.grafana-echartsstat-panel: pluginVersion 9.9.9, but the panel has ${chartOptionsFile().panels['grafana-echartsstat-panel'].pluginVersion}`,
      ]
    );
  });
});
