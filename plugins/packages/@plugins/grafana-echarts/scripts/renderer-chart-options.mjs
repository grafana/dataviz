// The content of `chart-options.json` (`delivery.16`, `delivery.23`) and its checks (`delivery.20`, `delivery.24`,
// `delivery.27`).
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
const CORE_ROWS = require('@grafana/viz-contract/registry/core-panels.json').charts;
const CORE_VERSION = require('@grafana/viz-contract/registry/constants.json').coreVersion.value;
// `@grafana/schema-core` is `@grafana/schema` of `coreVersion`. It has the option types of each core panel.
const CORE_TYPES_DIR = join(dirname(require.resolve('@grafana/schema-core/package.json')), 'dist/types/raw/composable');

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
  // Standalone manifests can use a different ID from the renderer contract.
  const target = readJson(join(PACKAGE_DIR, 'plugin-ci.json')).targets.find(({ id }) => id === root.id);
  const sourceId = target?.pluginJson ? readJson(join(PACKAGE_DIR, target.pluginJson)).id : root.id;
  const builtVersions = sourceId in versions ? { ...versions, [root.id]: versions[sourceId] } : versions;
  const standalone = new Set(
    panelModules()
      .filter(({ ownVersion }) => ownVersion !== undefined)
      .map(({ id }) => id)
  );
  const built =
    root.id in builtVersions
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
    .filter(({ id, info }) => info.version !== builtVersions[id])
    .map(({ id, info }) => `${id}: the built plugin.json has ${info.version}, but panels has ${builtVersions[id]}`);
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
    // `delivery.39`: a preset name is unique in the chart, a key is a path of the list with the same name, and
    // the value validates against the schema of that entry.
    const presets = file.charts[row.name].presets ?? [];
    for (const [index, preset] of presets.entries()) {
      const at = `charts.${row.name}.presets ${preset.name}`;
      if (presets.findIndex(({ name }) => name === preset.name) !== index) {
        problems.push(`${at}: another preset of the chart has the name`);
      }
      for (const list of ['options', 'fieldConfig']) {
        for (const [path, value] of Object.entries(preset[list] ?? {})) {
          const entry = file.charts[row.name][list].find((option) => option.path === path);
          if (entry === undefined) {
            problems.push(`${at}: ${list} ${path} is not a path of the ${list} list`);
          } else if (!ajv.validate(entry.schema, value)) {
            problems.push(`${at}: ${list} ${path} ${JSON.stringify(value)} does not validate against the schema`);
          }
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

/**
 * The type of a standard field option that `FieldConfig` of `@grafana/schema` does not have. Grafana has
 * `fieldMinMax` from 10.3: https://grafana.com/docs/grafana/latest/panels-visualizations/configure-standard-options/#field-minmax
 */
const STANDARD_TYPES = { fieldMinMax: 'boolean' };

/** The TypeScript type of the values that a `schema` of `chart-options.json` accepts. */
export function tsType(schema, openObject = 'any') {
  if (schema.enum) {
    return schema.enum.map((value) => JSON.stringify(value)).join(' | ') || 'never';
  }
  if (schema.anyOf) {
    return schema.anyOf.map((part) => `(${tsType(part, openObject)})`).join(' | ');
  }
  if (Array.isArray(schema.type)) {
    return schema.type.map((type) => `(${tsType({ ...schema, type }, openObject)})`).join(' | ');
  }
  switch (schema.type) {
    case 'integer':
    case 'number':
      return 'number';
    case 'string':
    case 'boolean':
    case 'null':
      return schema.type;
    case 'array':
      return `Array<${schema.items ? tsType(schema.items, openObject) : 'unknown'}>`;
    case 'object': {
      if (!schema.properties && typeof schema.additionalProperties === 'object') {
        return `Record<string, ${tsType(schema.additionalProperties, openObject)}>`;
      }
      const required = schema.required ?? [];
      const parts = Object.entries(schema.properties ?? {}).map(
        ([key, part]) => `${JSON.stringify(key)}${required.includes(key) ? '' : '?'}: ${tsType(part, openObject)}`
      );
      // shortcut: an object schema with no parts is not checked, list the parts in the schema to check them.
      return parts.length > 0 ? `{ ${parts.join('; ')} }` : openObject;
    }
    default:
      // A schema that the check cannot read accepts each value, and no option type accepts `unknown`.
      return 'unknown';
  }
}

/** The leaf paths of a preset, for example `reduceOptions.values`. */
const leafPaths = (value, prefix = '') =>
  Object.entries(value).flatMap(([key, part]) =>
    part !== null && typeof part === 'object' && !Array.isArray(part)
      ? leafPaths(part, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  );

/**
 * The lines of `source` that do not compile, as a set of line numbers from 0. `source` is a TypeScript module in
 * the package folder, so that it finds `@grafana/schema-core`.
 * https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API
 */
function failedLines(source) {
  const ts = require('typescript');
  const name = join(PACKAGE_DIR, 'core-check.ts');
  const options = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: [],
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const host = ts.createCompilerHost(options);
  const file = ts.createSourceFile(name, source, options.target);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (path, ...rest) => (path === name ? file : getSourceFile(path, ...rest));
  host.fileExists = (path) => path === name || fileExists(path);
  host.readFile = (path) => (path === name ? source : readFile(path));
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([name], options, host));
  return new Set(
    diagnostics.map(({ file: at, start }) => (at === file ? file.getLineAndCharacterOfPosition(start).line : 0))
  );
}

/**
 * The cases of `delivery.27` that `file` fails. An empty list means that each `core` is correct.
 * The option types of each core panel come from `@grafana/schema` of `coreVersion` (`@grafana/schema-core`).
 * The check does not know the meaning of a value. A review of each `core` makes sure of it (`delivery.25`).
 * `rows` and `coreVersion` are arguments for the tests.
 */
export function coreProblems(file, rows = CORE_ROWS, coreVersion = CORE_VERSION) {
  const schemaVersion = require('@grafana/schema-core/package.json').version;
  if (schemaVersion !== coreVersion) {
    return [`@grafana/schema-core is ${schemaVersion}, but coreVersion is ${coreVersion}: install that version`];
  }
  const problems = [];
  // One line of TypeScript for each thing to check, with the problem to report when the line does not compile.
  const lines = [
    "import type * as Standard from '@grafana/schema-core';",
    // The types have enums, and a string is not a value of an enum type. `Plain` gives the values of each enum.
    'type Plain<T> = T extends string ? `${T}` : T extends number | boolean | null | undefined ? T : T extends Array<infer U> ? Array<Plain<U>> : { [K in keyof T]: Plain<T[K]> };',
    'type At<T, K extends keyof NonNullable<T>> = NonNullable<T>[K];',
  ];
  const messages = new Map();
  const check = (line, message) => messages.set(lines.push(line) - 1, message);
  const typeAt = (start, path) => path.split('.').reduce((type, key) => `At<${type}, ${JSON.stringify(key)}>`, start);

  rows.forEach((row, index) => {
    const lists = file.charts[row.chart];
    if (lists === undefined) {
      return;
    }
    const listed = ['options', 'fieldConfig'].flatMap((list) => lists[list].map((entry) => ({ list, entry })));
    const at = ({ list, entry }) => `charts.${row.chart}.${list} ${entry.path}`;
    if (row.panel === 'none') {
      for (const item of listed.filter(({ entry }) => entry.core !== undefined)) {
        problems.push(`${at(item)}: has a core, but the chart has no core panel`);
      }
      return;
    }
    // The folder of a core panel in `@grafana/schema` is its type in lower case, with no `-`.
    const folder = join(CORE_TYPES_DIR, row.panel.replaceAll('-', '').toLowerCase(), 'panelcfg/x');
    const types = existsSync(folder) && readdirSync(folder).find((name) => name.endsWith('_types.gen.d.ts'));
    if (!types) {
      // shortcut: a core panel with no types in `@grafana/schema` fails here, give it a hand-made list then.
      problems.push(`core-panels.json ${row.chart}: ${row.panel} is not a core panel of Grafana ${coreVersion}`);
      return;
    }
    lines.push(`import type * as P${index} from ${JSON.stringify(join(folder, types.replace(/\.d\.ts$/, '')))};`);
    for (const path of leafPaths(row.options)) {
      const id = lines.length;
      const value = path.split('.').reduce((object, key) => object[key], row.options);
      check(
        `type R${id} = ${typeAt(`P${index}.Options`, path)};`,
        `core-panels.json ${row.chart}: ${row.panel} has no option at options.${path}`
      );
      check(
        `export const r${id}: Plain<R${id}> = ${JSON.stringify(value)};`,
        `core-panels.json ${row.chart}: the option of ${row.panel} at options.${path} does not accept the value of the preset`
      );
    }

    // `delivery.25`: an entry of a standard field option of the row needs no `core`. It has the `core` of `save.10`.
    const cores = listed.flatMap((item) => {
      const standard = item.list === 'fieldConfig' && row.fieldOptions.includes(item.entry.path);
      const core = item.entry.core ?? (standard ? { root: 'fieldConfig', path: item.entry.path } : undefined);
      return core === undefined ? [] : [{ ...item, core }];
    });
    for (const item of cores) {
      const { list, entry, core } = item;
      const place = `${core.root}.${core.path}`;
      const standard = core.root === 'fieldConfig' && row.fieldOptions.includes(core.path);
      // The limits of `delivery.26`.
      if (list === 'fieldConfig' && core.root !== 'fieldConfig') {
        problems.push(`${at(item)}: a field option has a core with the root options`);
      }
      if (standard && !(list === 'fieldConfig' && entry.path === core.path)) {
        problems.push(`${at(item)}: only the entry of ${core.path} can have the core ${place}`);
      }
      if (cores.some((other) => other !== item && other.core.root === core.root && other.core.path === core.path)) {
        problems.push(`${at(item)}: another entry has the core ${place}`);
      }
      if (cores.some((other) => other.core.root === core.root && other.core.path.startsWith(`${core.path}.`))) {
        problems.push(`${at(item)}: the core ${place} is the start of another core`);
      }
      const keys = core.path.split('.');
      const throughPreset = keys.slice(0, -1).some((_, end) => {
        const value = keys.slice(0, end + 1).reduce((object, key) => object?.[key], row.options);
        return value !== undefined && (value === null || typeof value !== 'object');
      });
      if (core.root === 'options' && throughPreset) {
        problems.push(`${at(item)}: the core ${place} goes through a value of the preset that is not an object`);
      }

      // The option of the core panel, and the values that it accepts.
      // shortcut: a custom field option is a key of `FieldConfig`, so an id with more parts fails here.
      const custom = core.path.match(/^custom\.([^.]+)$/);
      if (core.root === 'fieldConfig' && !standard && !custom) {
        problems.push(`${at(item)}: ${place} is not the id of a field option of ${row.panel}`);
        continue;
      }
      const type =
        core.root === 'options'
          ? typeAt(`P${index}.Options`, core.path)
          : standard
            ? (STANDARD_TYPES[core.path] ?? typeAt('Standard.FieldConfig', core.path))
            : typeAt(`P${index}.FieldConfig`, custom[1]);
      const id = lines.length;
      check(`type T${id} = ${type};`, `${at(item)}: ${row.panel} has no option at ${place}`);
      check(
        `declare const s${id}: ${tsType(entry.schema)}; export const v${id}: Plain<T${id}> = s${id};`,
        `${at(item)}: the option of ${row.panel} at ${place} does not accept each value of the schema`
      );
    }
  });

  const failed = failedLines(lines.join('\n'));
  // A line with no message is a line of the check itself, for example an import.
  return [
    ...problems,
    ...[...failed].map((line) => messages.get(line) ?? `the check does not compile: ${lines[line]}`),
  ];
}
