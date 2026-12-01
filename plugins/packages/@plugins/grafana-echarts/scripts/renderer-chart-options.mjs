// The content of `chart-options.json` (`delivery.16`, `delivery.23`) and its checks (`delivery.20`, `delivery.24`).
// `renderer-manifest.mjs` writes the file next to the manifest, and `check-renderer-bundle.mjs` runs the checks.
// The `charts` come from the checked-in `src/renderer/chartOptions.json`, which `src/renderer/chartOptions.test.ts`
// compares with the options builder of each panel. See docs/renderer.md, Chart options.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const require = createRequire(import.meta.url);
// https://ajv.js.org/json-schema.html#draft-2020-12
const Ajv2020 = require('ajv/dist/2020');

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODULES_DIR = join(PACKAGE_DIR, 'src/modules');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

export const CHART_OPTIONS_FILE = 'chart-options.json';
const SCHEMA = require('@grafana/viz-contract/schemas/chart-options.schema.json');
const CHART_ROWS = require('@grafana/viz-contract/registry/chart-types.json').charts;

/** Each panel: its id, and its own version if it is released on its own (a `package.json` in its module folder). */
const panelModules = () =>
  readdirSync(MODULES_DIR)
    .filter((name) => existsSync(join(MODULES_DIR, name, 'plugin.json')))
    .map((name) => {
      const own = join(MODULES_DIR, name, 'package.json');
      return {
        id: readJson(join(MODULES_DIR, name, 'plugin.json')).id,
        ownVersion: existsSync(own) ? readJson(own).version : undefined,
      };
    });

/**
 * The version of each panel, by panel id: the `info.version` that the plugin build writes to its `plugin.json`.
 * The build replaces `%VERSION%` with the version of the package `package.json`. A panel that is released on its
 * own gets the version of its own `package.json` in its standalone build (`webpack.config.ts`). That build is the
 * plugin that a user installs, so its version is the version of the panel.
 * The Renderer build does not build the plugins, so this reads the sources of the plugin build.
 * `builtPanelVersionProblems` compares the result with the built files.
 */
export function panelVersions() {
  const { version } = readJson(join(PACKAGE_DIR, 'package.json'));
  return Object.fromEntries(panelModules().map(({ id, ownVersion }) => [id, ownVersion ?? version]));
}

/**
 * The panels whose built `plugin.json` in `distDir` does not have the version of `panelVersions` (`delivery.24`).
 * `distDir` holds one plugin build: the standalone build of a panel, with the panel at the root, or the app build,
 * with the panels in `modules/`. The app build also has the panels that are released on their own, with the app
 * version. The check does not read them, because a user does not install that copy.
 */
export function builtPanelVersionProblems(distDir = join(PACKAGE_DIR, 'dist'), versions = panelVersions()) {
  const root = readJson(join(distDir, 'plugin.json'));
  const standalone = new Set(
    panelModules()
      .filter(({ ownVersion }) => ownVersion !== undefined)
      .map(({ id }) => id)
  );
  const built =
    root.id in versions
      ? [root]
      : readdirSync(join(distDir, 'modules'))
          .map((name) => join(distDir, 'modules', name, 'plugin.json'))
          .filter(existsSync)
          .map(readJson)
          .filter(({ id }) => id in versions && !standalone.has(id));
  if (built.length === 0) {
    return [`${distDir} has no built plugin.json of a panel`];
  }
  return built
    .filter(({ id, info }) => info.version !== versions[id])
    .map(({ id, info }) => `${id}: the built plugin.json has ${info.version}, but panels has ${versions[id]}`);
}

/** The content of `chart-options.json`: the checked-in `charts`, and the version of the panel of each chart. */
export function chartOptionsFile(versions = panelVersions()) {
  const charts = readJson(join(PACKAGE_DIR, 'src/renderer/chartOptions.json'));
  const panelIds = [...new Set(CHART_ROWS.filter((row) => row.name in charts).map((row) => row.panel))];
  return { panels: Object.fromEntries(panelIds.map((id) => [id, { pluginVersion: versions[id] }])), charts };
}

const sameMembers = (a, b) => isDeepStrictEqual([...a].sort(), [...b].sort());

/** The cases of `delivery.20` and `delivery.24` that `file` fails. An empty list means that the file is correct. */
export function chartOptionsProblems(file, versions = panelVersions()) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(SCHEMA);
  if (!validate(file)) {
    return validate.errors.map((error) => `${error.instancePath || '/'} ${error.message}`);
  }
  const problems = [];
  const names = CHART_ROWS.map((row) => row.name);
  if (!sameMembers(Object.keys(file.charts), names)) {
    problems.push(`charts: ${Object.keys(file.charts).join(', ')}, expected the rows of chart-types.json`);
  }
  for (const row of CHART_ROWS.filter(({ name }) => name in file.charts)) {
    for (const list of ['options', 'fieldConfig']) {
      const options = file.charts[row.name][list];
      const at = (path) => `charts.${row.name}.${list} ${path}`;
      for (const { path, schema, default: value } of options) {
        if (value !== undefined && !ajv.validate(schema, value)) {
          problems.push(`${at(path)}: the default ${JSON.stringify(value)} does not validate against the schema`);
        }
        // `delivery.17`: no path is the start of another path of the same list.
        if (options.some((other) => other.path.startsWith(`${path}.`))) {
          problems.push(`${at(path)}: is the start of another path`);
        }
        // `delivery.17`: the `type` argument sets the options of the chart row.
        if (list === 'options' && Object.keys(row.options).some((key) => path === key || path.startsWith(`${key}.`))) {
          problems.push(`${at(path)}: the chart row sets it`);
        }
      }
    }
  }
  // `delivery.24`: exactly the panels of the charts, each with the version of its panel.
  const panelIds = new Set(CHART_ROWS.filter(({ name }) => name in file.charts).map((row) => row.panel));
  if (!sameMembers(Object.keys(file.panels), panelIds)) {
    problems.push(`panels: ${Object.keys(file.panels).join(', ')}, expected ${[...panelIds].join(', ')}`);
  }
  for (const [id, { pluginVersion }] of Object.entries(file.panels)) {
    if (pluginVersion !== versions[id]) {
      problems.push(`panels.${id}: pluginVersion ${pluginVersion}, but the panel has ${versions[id]}`);
    }
  }
  return problems;
}
