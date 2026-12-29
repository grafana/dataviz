// Tests the root `.githooks/pre-commit`: each package hook gets only the staged files of its package,
// and a package hook that fails stops the commit. Run with `node --test scripts/pre-commit-hook.test.mjs`.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../../.githooks/pre-commit');

// Without the Git variables of a hook that runs this test: with GIT_DIR set, Git writes to the real clone.
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
for (const name of Object.keys(env)) {
  if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR)$/.test(name)) {
    delete env[name];
  }
}

let dir;
const inRepo = (...parts) => path.join(dir, ...parts);
const write = (file, text) => {
  mkdirSync(path.dirname(inRepo(file)), { recursive: true });
  writeFileSync(inRepo(file), text);
};
const git = (...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' });
const runHook = () => spawnSync('sh', ['.githooks/pre-commit'], { cwd: dir, env, encoding: 'utf8' });
const args = (pkg) => readFileSync(inRepo(pkg, 'args.txt'), 'utf8').trim().split('\n').sort();

const ONE = 'plugins/packages/@a/one';
const TWO = 'plugins/packages/@a/two';

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'pre-commit-hook-'));
  git('init', '--quiet');
  cpSync(HOOK, inRepo('.githooks/pre-commit'), { recursive: true });
  for (const pkg of [ONE, TWO]) {
    // The package hook records its arguments. It fails when the package has a file with the name `fail`.
    write(`${pkg}/.githooks/pre-commit`, '#!/bin/sh\nprintf "%s\\n" "$@" > args.txt\n[ ! -e fail ]\n');
    chmodSync(inRepo(pkg, '.githooks/pre-commit'), 0o755);
  }
  write(`${ONE}/x.txt`, 'x');
  write(`${ONE}/src/modules/inner/q.txt`, 'q');
  write(`${TWO}/y z.txt`, 'y');
  write('plugins/biome.json', '{}');
  write('plugins/packages/unscoped/u.txt', 'u');
  git('add', `${ONE}/x.txt`, `${ONE}/src`, `${TWO}/y z.txt`, 'plugins/biome.json', 'plugins/packages/unscoped');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('each package hook gets only the staged files of its package', () => {
  const run = runHook();
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(args(ONE), ['src/modules/inner/q.txt', 'x.txt']);
  assert.deepEqual(args(TWO), ['y z.txt']);
});

test('a failure in the second package hook stops the commit', () => {
  write(`${TWO}/fail`, '');
  assert.notEqual(runHook().status, 0);
});

test('a staged file with more changes that are not staged stops the commit', () => {
  write(`${ONE}/x.txt`, 'changed after git add');
  const run = runHook();
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /x\.txt/);
});
