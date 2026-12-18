// Tests of the `chart-options.json` checks. Run: node --test 'scripts/*.test.mjs' (`pnpm run test:ci` runs it after
// Jest). Each test breaks the file of the build in one way. https://nodejs.org/api/test.html
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import {
  builtPanelVersionProblems,
  chartOptionsFile,
  chartOptionsProblems,
  coreProblems,
} from './renderer-chart-options.mjs';

const CORE_ROWS = createRequire(import.meta.url)('@grafana/viz-contract/registry/core-panels.json').charts;

/** The problems of the file after `change`, which gets a copy. */
const problemsAfter = (change) => {
  const file = structuredClone(chartOptionsFile());
  change(file);
  return chartOptionsProblems(file);
};
const option = { path: 'x', description: 'An option', tier: 'default', schema: { type: 'boolean' } };

describe('the built plugin.json files', () => {
  const versions = {
    'app-panel': '1.0.0',
    'grafana-relations-panel': '2.0.0',
    'grafana-echartsparttowhole-panel': '3.0.0',
  };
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

  test('checks a standalone identity against its source panel version', () => {
    assert.deepEqual(problemsOf({ '': ['piechart', '3.0.0'] }), []);
    assert.deepEqual(problemsOf({ '': ['piechart', '2.0.0'] }), [
      'piechart: the built plugin.json has 2.0.0, but panels has 3.0.0',
    ]);
    assert.equal(chartOptionsFile().panels.piechart, undefined);
    assert.ok(chartOptionsFile().panels['grafana-echartsparttowhole-panel']);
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

  describe('core', () => {
    /** The problems of `core` after `change`, which gets a copy of the file. `rows` replaces `core-panels.json`. */
    const coreAfter = (change, rows) => {
      const file = structuredClone(chartOptionsFile());
      change(file);
      return coreProblems(file, rows);
    };
    const entry = (file, chart, list, path) => file.charts[chart][list].find((item) => item.path === path);

    // contract-rule: delivery.25
    test('of the build has no problem, and each chart with a core panel has a core', () => {
      const file = chartOptionsFile();
      assert.deepEqual(coreProblems(file), []);
      const charts = CORE_ROWS.filter((row) => row.panel !== 'none').map((row) => row.chart);
      const without = charts.filter(
        (chart) => ![...file.charts[chart].options, ...file.charts[chart].fieldConfig].some((item) => item.core)
      );
      // The relations panel has no option of core Node graph.
      assert.deepEqual(without, ['nodeGraph']);
    });

    // contract-rule: delivery.26
    test('fails for each limit of delivery.26', () => {
      const first = chartOptionsFile().charts.sankey.options[0].path;
      assert.deepEqual(
        coreAfter((file) => {
          // A chart with no core panel.
          file.charts.sankey.options[0].core = { root: 'options', path: 'x' };
          // A field option with the root `options`, which is also the place of another entry.
          entry(file, 'stat', 'fieldConfig', 'unit').core = { root: 'options', path: 'textMode' };
          // A standard field option of the row from another entry.
          entry(file, 'stat', 'options', 'graphMode').core = { root: 'fieldConfig', path: 'noValue' };
          // The start of another path.
          entry(file, 'stat', 'options', 'justifyMode').core = { root: 'options', path: 'text' };
          // A path through a value of the preset that is not an object.
          entry(file, 'piechart', 'options', 'pieType').core = { root: 'options', path: 'reduceOptions.values.limit' };
        }).filter((problem) => !/has no option|does not accept/.test(problem)),
        [
          'charts.piechart.options pieType: the core options.reduceOptions.values.limit goes through a value of the preset that is not an object',
          `charts.sankey.options ${first}: has a core, but the chart has no core panel`,
          'charts.stat.options textMode: another entry has the core options.textMode',
          'charts.stat.options graphMode: only the entry of noValue can have the core fieldConfig.noValue',
          'charts.stat.options graphMode: another entry has the core fieldConfig.noValue',
          'charts.stat.options justifyMode: the core options.text is the start of another core',
          'charts.stat.fieldConfig unit: a field option has a core with the root options',
          'charts.stat.fieldConfig unit: another entry has the core options.textMode',
          'charts.stat.fieldConfig noValue: another entry has the core fieldConfig.noValue',
        ]
      );
    });

    // contract-rule: delivery.27
    test('fails when the core panel has no option at the place, or the option does not accept a value', () => {
      assert.deepEqual(
        coreAfter((file) => {
          entry(file, 'stat', 'options', 'textMode').core.path = 'textModes';
          entry(file, 'stat', 'options', 'colorMode').schema = { type: 'string' };
          entry(file, 'timeseries', 'fieldConfig', 'custom.lineWidth').core.path = 'custom.lineWidths';
          entry(file, 'timeseries', 'fieldConfig', 'custom.seriesType').core = {
            root: 'fieldConfig',
            path: 'custom.a.b',
          };
          // A standard field option of the row has the `core` of `save.10`.
          entry(file, 'timeseries', 'fieldConfig', 'unit').schema = { type: 'number' };
        }),
        [
          'charts.timeseries.fieldConfig custom.seriesType: fieldConfig.custom.a.b is not the id of a field option of timeseries',
          'charts.timeseries.fieldConfig custom.lineWidth: timeseries has no option at fieldConfig.custom.lineWidths',
          'charts.timeseries.fieldConfig unit: the option of timeseries at fieldConfig.unit does not accept each value of the schema',
          'charts.stat.options textMode: stat has no option at options.textModes',
          'charts.stat.options colorMode: the option of stat at options.colorMode does not accept each value of the schema',
        ]
      );
    });

    // contract-rule: delivery.27
    test('fails when a row of core-panels.json does not agree with Grafana of coreVersion', () => {
      const rows = CORE_ROWS.map((row) =>
        row.chart === 'stat'
          ? { ...row, panel: 'no-such-panel' }
          : row.chart === 'gauge'
            ? { ...row, options: { reduceOptions: { limits: 1, values: 1 } } }
            : row
      );
      assert.deepEqual(
        coreAfter(() => {}, rows),
        [
          'core-panels.json stat: no-such-panel is not a core panel of Grafana 12.3.0',
          'core-panels.json gauge: gauge has no option at options.reduceOptions.limits',
          'core-panels.json gauge: the option of gauge at options.reduceOptions.values does not accept the value of the preset',
        ]
      );
    });

    test('fails when @grafana/schema-core is not the version of coreVersion', () => {
      assert.match(coreProblems(chartOptionsFile(), CORE_ROWS, '99.0.0')[0], /^@grafana\/schema-core is 12\.3\.0/);
    });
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

  // contract-rule: delivery.39
  test('fails for a preset name that is not unique, a key that is not a path, and a value that does not validate', () => {
    const [{ name }] = chartOptionsFile().charts.stat.presets;
    assert.deepEqual(
      problemsAfter(({ charts }) => {
        charts.stat.presets.push({ name, description: 'A copy' });
        charts.radar.presets[0].options = { x: true, radarFillArea: 1 };
        charts.radar.presets[0].fieldConfig = { x: true };
      }),
      [
        'charts.radar.presets radar: options x is not a path of the options list',
        'charts.radar.presets radar: options radarFillArea 1 does not validate against the schema',
        'charts.radar.presets radar: fieldConfig x is not a path of the fieldConfig list',
        `charts.stat.presets ${name}: another preset of the chart has the name`,
      ]
    );
  });
});
