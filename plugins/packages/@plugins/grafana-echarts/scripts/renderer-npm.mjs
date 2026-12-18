// Keep the contract release private. Only this separate directory is for npm.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DIST_DIR, RELEASE_FILES } from './renderer-manifest.mjs';

const out = 'dist-renderer-npm';
const {
  version,
  license,
  peerDependencies,
  exports: assets,
} = JSON.parse(readFileSync(join(DIST_DIR, 'package.json'), 'utf8'));
for (const file of RELEASE_FILES) {
  if (file !== 'package.json') {
    copyFileSync(join(DIST_DIR, file), join(out, file));
  }
}
copyFileSync('docs/renderer-npm.md', join(out, 'README.md'));

const pkg = {
  name: '@grafana/viz-renderer',
  version,
  license,
  repository: 'github:grafana/dataviz',
  type: 'module',
  types: './renderer.d.ts',
  exports: {
    ...assets,
    '.': { types: './renderer.d.ts', import: './renderer.js' },
    './standalone': { types: './renderer.d.ts', import: './standalone.js' },
    './chart-options.json': './chart-options.json',
  },
  peerDependencies,
  // Only the root entry needs host packages.
  peerDependenciesMeta: Object.fromEntries(Object.keys(peerDependencies).map((name) => [name, { optional: true }])),
};
writeFileSync(join(out, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
