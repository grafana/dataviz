// Generate shared commands and upstream CD adapters from plugin-ci.json.
// Versions and descriptions remain owned by each standalone package.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workspace = path.resolve(root, '../../..');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const check = process.argv.includes('--check');
const update = (file, content) => {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) {
    return;
  }
  if (check) {
    throw new Error(`Generated standalone configuration is stale: ${file}`);
  }
  writeFileSync(file, content);
};
const pkg = read(`${root}/package.json`);
for (const operation of ['build', 'package', 'archive', 'server']) {
  pkg.scripts[`${operation}:standalone`] = `node scripts/standalone.mjs ${operation}`;
}
const toolchain = read(`${workspace}/package.json`).packageManager;
const nodeVersion = readFileSync(`${workspace}/.nvmrc`, 'utf8');
const keys = new Set();
for (const target of read(`${root}/plugin-ci.json`).targets.filter((entry) => entry.standalone)) {
  if (
    !/^[a-z0-9-]+$/.test(target.id) ||
    !/^[a-z0-9-]+$/.test(target.standalone.key) ||
    keys.has(target.standalone.key)
  ) {
    throw new Error('Invalid or duplicate standalone key');
  }
  keys.add(target.standalone.key);
  if (!/^src\/modules\/[a-z0-9-]+\/plugin\.json$/.test(target.pluginJson)) {
    throw new Error('Standalone manifest must be in a module directory');
  }
  if (!/^[a-zA-Z0-9_./-]+$/.test(target.standalone.readme) || target.standalone.readme.split('/').includes('..')) {
    throw new Error('README must be inside src');
  }
  readFileSync(`${root}/src/${target.standalone.readme}`);
  const directory = path.posix.dirname(target.pluginJson);
  if (target.publish && target.publish.directory !== directory) {
    throw new Error('Publishing adapter must be beside its manifest');
  }
  const file = `${root}/${directory}/package.json`;
  const adapter = read(file);
  adapter.packageManager = toolchain;
  adapter.scripts = {
    ...adapter.scripts,
    lint: 'pnpm --dir ../../.. run lint',
    typecheck: 'pnpm --dir ../../.. run type-check',
    'test:ci': 'pnpm --dir ../../.. run test:ci',
    build: `pnpm --dir ../../.. run build:standalone ${target.id} --env output=${directory}/dist`,
  };
  update(file, JSON.stringify(adapter, null, 2) + '\n');
  update(`${root}/${directory}/.nvmrc`, nodeVersion);
}
update(`${root}/package.json`, JSON.stringify(pkg, null, 2) + '\n');
