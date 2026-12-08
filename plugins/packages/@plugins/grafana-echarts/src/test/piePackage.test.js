const { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } = require('fs');
const { createHash } = require('crypto');
const { tmpdir } = require('os');
const { join, resolve } = require('path');
const { spawnSync } = require('child_process');

const script = resolve('scripts/package-panel.mjs');

describe('Standalone panel archive validation', () => {
  let directory;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'pie-package-test-'));
    mkdirSync(join(directory, 'dist'));
  });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  it.each([
    ['missing', []],
    ['invalid', ['grafana-echarts-app']],
  ])('rejects a %s plugin ID before writing an archive', (_label, args) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: directory, encoding: 'utf8' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Usage: node scripts/package-panel.mjs <plugin-id>');
    expect(readdirSync(directory)).toEqual(['dist']);
  });

  it.each(['grafana-echartsparttowhole-panel', 'grafana-relations-panel'])('archives a valid %s build', (id) => {
    const manifest = { id, type: 'panel', info: { version: '1.0.0' } };
    writeFileSync(join(directory, 'dist/plugin.json'), JSON.stringify(manifest));
    for (const name of ['module.js', 'README.md', 'CHANGELOG.md', 'LICENSE']) {
      writeFileSync(join(directory, 'dist', name), '');
    }
    const result = spawnSync(process.execPath, [script, id], { cwd: directory, encoding: 'utf8' });
    expect(result.status).toBe(0);
    const archive = id + '-1.0.0.zip';
    const digest = createHash('sha256')
      .update(readFileSync(join(directory, archive)))
      .digest('hex');
    expect(readFileSync(join(directory, archive + '.sha256'), 'utf8').trim()).toBe(digest + '  ' + archive);
  });

  it.each(['grafana-echarts-app', 'grafana-relations-panel'])('rejects %s artifacts', (id) => {
    writeFileSync(join(directory, 'dist/plugin.json'), JSON.stringify({ id, type: 'panel' }));
    const result = spawnSync(process.execPath, [script, 'grafana-echartsparttowhole-panel'], {
      cwd: directory,
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Expected grafana-echartsparttowhole-panel panel build');
  });

  it('rejects a missing entry point', () => {
    writeFileSync(
      join(directory, 'dist/plugin.json'),
      JSON.stringify({ id: 'grafana-echartsparttowhole-panel', type: 'panel' })
    );
    const result = spawnSync(process.execPath, [script, 'grafana-echartsparttowhole-panel'], {
      cwd: directory,
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('module.js');
  });
});
