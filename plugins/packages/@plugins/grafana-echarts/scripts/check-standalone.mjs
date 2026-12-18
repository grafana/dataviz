// Validate standalone keys, module manifests, and README paths.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const keys = new Set();
for (const target of read(`${root}/plugin-ci.json`).targets.filter((entry) => entry.standalone)) {
  if (
    !/^[a-z0-9-]+$/.test(target.id) ||
    typeof target.standalone.key !== 'string' ||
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
}
