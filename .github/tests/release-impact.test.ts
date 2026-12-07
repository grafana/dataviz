import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, git, tempDir, writeJson, writeText } from './helpers.ts';

const cases = [
  { name: 'target manifest metadata', file: 'plugin-ci.json', content: '', expected: ['one'], metadata: 'manifest' },
  { name: 'release policy metadata', file: 'plugin-ci.json', content: '', expected: [], metadata: 'release' },
  { name: 'direct', file: 'src/one/module.ts', content: 'export const value = 2;', expected: ['one'] },
  { name: 'other panel', file: 'src/other/module.ts', content: 'export const value = 2;', expected: [] },
  { name: 'shared', file: 'src/shared/value.ts', content: 'export const value = 2;', expected: ['one', 'two'] },
  { name: 'test', file: 'src/one/module.test.ts', content: 'test("new", () => {});', expected: [] },
  { name: 'docs', file: 'src/one/README.md', content: 'new docs', expected: [] },
  { name: 'webpack directive', file: 'src/one/module.ts', content: '/* webpackMode: "eager" */\nexport const value = 1;', expected: ['one'] },
  { name: 'comment only', file: 'src/one/module.ts', content: '// Gauge is no longer planned here.\nexport const value = 1;', expected: [] },
  { name: 'shared override', file: 'src/shared/value.ts', content: 'export const value = 2;', expected: ['one'], args: ['--targets', 'one', '--reason', 'Only one consumes this behavior'] },
  { name: 'label override', file: 'src/shared/value.ts', content: 'export const value = 2;', expected: ['two'], labels: ['release/only/two'], args: ['--reason', 'Reviewed shared change'] },
  { name: 'display labels are hints', file: 'src/shared/value.ts', content: 'export const value = 2;', expected: ['one', 'two'], labels: ['plugin/one'] },
  { name: 'explicit no impact', file: 'src/one/module.ts', content: 'export const value = 2;', expected: [], args: ['--targets', 'none', '--reason', 'Unused experimental export'] },
];
for (const scenario of cases) {
  test(`release impact: ${scenario.name}`, (t) => {
    const root = tempDir(t);
    const dir = 'plugins/packages/@plugins/demo';
    const ids = ['one', 'two'];
    writeJson(join(root, dir, 'plugin-ci.json'), { releaseShared: ['src/shared/**'], targets: ids.map((id) => ({ id,
      release: { version: `src/${id}/package.json`, changelog: `src/${id}/CHANGELOG.md`, paths: [`src/${id}/**`], label: `plugin/${id}` } })) });
    for (const id of ids) {
      writeJson(join(root, dir, `src/${id}/package.json`), { version: '1.0.0' });
      writeText(join(root, dir, `src/${id}/module.ts`), 'export const value = 1;');
    }
    git(root, 'init', '-b', 'main'); git(root, 'add', '.'); git(root, 'commit', '-m', 'initial');
    const base = git(root, 'rev-parse', 'HEAD');
    if (scenario.metadata) {
      const registryPath = join(root, dir, scenario.file);
      const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
      if (scenario.metadata === 'manifest') registry.targets[0].manifest = { name: 'Standalone name' };
      else registry.targets[0].release.label = 'plugin/renamed-label';
      writeJson(registryPath, registry);
    } else writeText(join(root, dir, scenario.file), scenario.content);
    git(root, 'add', '.'); git(root, 'commit', '-m', 'fix: change');
    const run = (mode: string, extra: string[] = []) => spawnSync('node', [join(REPO, '.github/scripts/release-impact.mjs'), mode, '--base', base, ...extra], {
      cwd: root, encoding: 'utf8', env: { ...process.env, PR_TITLE: 'fix: change', PR_LABELS: JSON.stringify(scenario.labels ?? []) },
    });
    const written = run('--write', scenario.args ?? []);
    assert.equal(written.status, 0, written.stderr);
    assert.deepEqual(JSON.parse(written.stdout).selected, scenario.expected);
    for (const id of ids) assert.equal(existsSync(join(root, `.releases/${id}/impact.json`)), scenario.expected.includes(id));
    if (existsSync(join(root, '.release-plan.json'))) {
      git(root, 'add', '.'); git(root, 'commit', '-m', 'fix: record release impact');
    }
    const checked = run('--check');
    assert.equal(checked.status, 0, checked.stderr);
    if (scenario.expected.length) {
      writeText(join(root, dir, 'src/one/module.ts'), 'export const another = 3;');
      git(root, 'add', '.'); git(root, 'commit', '-m', 'fix: later change');
      assert.notEqual(run('--check').status, 0, 'stale decision must fail');
    }
    if (scenario.name === 'shared') {
      const invalid = run('--write', ['--targets', 'unknown', '--reason', 'test']);
      assert.notEqual(invalid.status, 0);
    }
  });
}

test('release configuration derives version and changelog files from registry', (t) => {
  const root = tempDir(t);
  const dir = 'plugins/packages/@plugins/future';
  writeJson(join(root, dir, 'plugin-ci.json'), { targets: [{ id: 'future', release: { version: 'package.json', changelog: 'CHANGELOG.md', paths: ['src/**'] } }] });
  writeJson(join(root, dir, 'package.json'), { version: '3.2.1' });
  writeJson(join(root, 'release-please-config.json'), { packages: {} });
  const run = (...args: string[]) => spawnSync('node', [join(REPO, '.github/scripts/sync-releases.mjs'), ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(run().status, 0);
  assert.equal(run('--check').status, 0);
  const config = JSON.parse(readFileSync(join(root, 'release-please-config.json'), 'utf8'));
  assert.deepEqual(Object.keys(config.packages), ['.releases/future']);
  assert.deepEqual(config.packages['.releases/future']['extra-files'], [{ type: 'json', path: `/${dir}/package.json`, jsonpath: '$.version' }]);
  assert.equal(config.packages['.releases/future']['changelog-path'], `/${dir}/CHANGELOG.md`);
  assert.deepEqual(config.packages['.releases/future']['exclude-paths'], ['.releases/future/metadata']);
  assert.equal(existsSync(join(root, '.releases/future/impact.json')), false, 'registration alone must not request a release');
  writeJson(join(root, dir, 'package.json'), { version: '3.2.2' });
  assert.notEqual(run('--check').status, 0);
});

for (const file of [
  '.github/scripts/target-manifest.cjs',
  'plugins/packages/@plugins/grafana-echarts/scripts/standalone.mjs',
]) {
  test(`release impact includes standalone build input ${file}`, (t) => {
    const root = tempDir(t);
    const dir = 'plugins/packages/@plugins/grafana-echarts';
    const registry = JSON.parse(readFileSync(join(REPO, dir, 'plugin-ci.json'), 'utf8'));
    writeJson(join(root, dir, 'plugin-ci.json'), registry);
    for (const target of [...registry.targets, ...registry.releases]) {
      if (target.release) {
        const versionFile = join(dir, target.release.version);
        writeText(join(root, versionFile), readFileSync(join(REPO, versionFile), 'utf8'));
      }
    }
    const before = readFileSync(join(REPO, file), 'utf8');
    writeText(join(root, file), before);
    git(root, 'init', '-b', 'main'); git(root, 'add', '.'); git(root, 'commit', '-m', 'initial');
    const base = git(root, 'rev-parse', 'HEAD');
    const after = file.endsWith('.cjs')
      ? before.replace('name: overrides.name', 'name: overrides.name.trim()')
      : before.replace("'production',", "'production', '--profile',");
    assert.notEqual(after, before);
    writeText(join(root, file), after);
    const result = spawnSync('node', [join(REPO, '.github/scripts/release-impact.mjs'), '--write', '--base', base], {
      cwd: root, encoding: 'utf8', env: { ...process.env, PR_TITLE: 'fix: update standalone builds', PR_LABELS: '[]' },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).inferred, ['grafana-echarts-renderer', 'grafana-relations-panel', 'piechart']);
    for (const id of ['grafana-relations-panel', 'piechart']) {
      const record = JSON.parse(readFileSync(join(root, `.releases/${id}/impact.json`), 'utf8'));
      assert.deepEqual(record.files, [file]);
    }
  });
}
