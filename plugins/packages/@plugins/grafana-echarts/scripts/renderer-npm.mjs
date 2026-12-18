// Keep the contract release private. Only this separate directory is for npm.
import { mkdirSync, rmSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { tsType } from './renderer-chart-options.mjs';
import { fieldDefaults, optionSchema, supportsVisibility, validatorModule } from './renderer-package/options.mjs';
import { panels } from './renderer-package/panel.mjs';
import { DIST_DIR, RELEASE_FILES } from './renderer-manifest.mjs';

const out = 'dist-renderer-npm';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
const names = Object.keys(panels);
const settings = names.map((name) => {
  const schema = optionSchema(name);
  return `${name}: ${Object.keys(schema.properties).length ? tsType(schema, 'Record<string, unknown>') : '{}'};`;
});
writeFileSync(
  join(out, 'chart-settings.d.ts'),
  `export type VisibilityChart = ${names
    .filter(supportsVisibility)
    .map((name) => JSON.stringify(name))
    .join(' | ')};\n` +
    `export type FieldDefaults = ${tsType(fieldDefaults)};\n` +
    'export interface ChartSettings {\n' +
    settings.join('\n') +
    '\n}\n'
);
writeFileSync(join(out, 'options.mjs'), validatorModule([...names, 'fieldDefaults']));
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
for (const file of ['index.js', 'index.d.ts', 'envelope.mjs', 'panel.mjs', 'marks.mjs']) {
  copyFileSync(join('scripts/renderer-package', file), join(out, file));
}
// Standalone consumers can supply plain frames without installing Grafana type dependencies.
const declarations = readFileSync(join(out, 'index.d.ts'), 'utf8');
writeFileSync(
  join(out, 'standalone.d.ts'),
  declarations.replace(
    "import type { DataFrame } from '@grafana/data';",
    readFileSync('scripts/renderer-package/frame.d.ts', 'utf8')
  )
);
copyFileSync('docs/renderer-npm.md', join(out, 'README.md'));

const pkg = {
  name: '@grafana/viz-renderer',
  version,
  license,
  repository: 'github:grafana/dataviz',
  type: 'module',
  types: './index.d.ts',
  exports: {
    ...assets,
    '.': { types: './index.d.ts', import: './index.js' },
    './standalone': { types: './standalone.d.ts', import: './standalone.js' },
  },
  peerDependencies,
  // Only the root entry needs host packages.
  peerDependenciesMeta: Object.fromEntries(Object.keys(peerDependencies).map((name) => [name, { optional: true }])),
};
writeFileSync(join(out, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
