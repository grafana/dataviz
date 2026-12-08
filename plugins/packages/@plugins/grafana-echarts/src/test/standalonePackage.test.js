const { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } = require('fs');
const { createHash } = require('crypto');
const { tmpdir } = require('os');
const { join, resolve } = require('path');
const { spawnSync } = require('child_process');

const script = resolve('scripts/package-panel.mjs');
const { targets } = require('../../plugin-ci.json');
const standaloneIds = targets.filter((target) => target.standalone).map((target) => target.id);
const mismatchedIds = standaloneIds.flatMap((expected) =>
  targets.filter((target) => target.id !== expected).map((target) => [expected, target.id])
);

describe('Standalone panel archive validation', () => {
  let directory;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'pie-package-test-'));
    mkdirSync(join(directory, 'dist'));
  });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  it('has standalone targets to exercise', () => {
    expect(standaloneIds.length).toBeGreaterThan(0);
  });

  it.each([
    ['missing', []],
    ['invalid', ['grafana-example-app']],
    ['short', ['pie']],
    ['path traversal', ['../grafana-pie-panel']],
  ])('rejects a %s plugin ID before writing an archive', (_label, args) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: directory, encoding: 'utf8' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Usage: node scripts/package-panel.mjs <plugin-id>');
    expect(readdirSync(directory)).toEqual(['dist']);
  });

  it.each(standaloneIds)('archives a valid %s build', (id) => {
    const manifest = { id, type: 'panel', info: { version: '1.0.0' } };
    writeFileSync(join(directory, 'dist/plugin.json'), JSON.stringify(manifest));
    for (const name of ['module.js', 'README.md', 'CHANGELOG.md', 'LICENSE']) {
      writeFileSync(join(directory, 'dist', name), '');
    }
    const result = spawnSync(process.execPath, [script, id], { cwd: directory, encoding: 'utf8' });
    expect(result.status).toBe(0);
    const archive = id + '-1.0.0.zip';
    const listing = spawnSync('unzip', ['-Z1', archive], { cwd: directory, encoding: 'utf8' });
    expect(listing.status).toBe(0);
    expect(listing.stdout.trim().split('\n').sort()).toEqual(
      ['CHANGELOG.md', 'LICENSE', 'README.md', 'module.js', 'plugin.json'].map((file) => `${id}/${file}`)
    );
    const packaged = spawnSync('unzip', ['-p', archive, `${id}/plugin.json`], { cwd: directory, encoding: 'utf8' });
    expect(packaged.status).toBe(0);
    expect(JSON.parse(packaged.stdout)).toEqual(manifest);
    const digest = createHash('sha256')
      .update(readFileSync(join(directory, archive)))
      .digest('hex');
    expect(readFileSync(join(directory, archive + '.sha256'), 'utf8').trim()).toBe(digest + '  ' + archive);
  });

  it.each(mismatchedIds)('rejects a %s request with a %s artifact', (expected, id) => {
    writeFileSync(join(directory, 'dist/plugin.json'), JSON.stringify({ id, type: 'panel' }));
    const result = spawnSync(process.execPath, [script, expected], {
      cwd: directory,
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`Expected ${expected} panel build`);
  });

  it.each(standaloneIds)('rejects a missing entry point for %s', (id) => {
    writeFileSync(join(directory, 'dist/plugin.json'), JSON.stringify({ id, type: 'panel' }));
    const result = spawnSync(process.execPath, [script, id], {
      cwd: directory,
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('module.js');
  });
});
