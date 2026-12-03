const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('fs');
const { tmpdir } = require('os');
const { join, resolve } = require('path');
const { spawnSync } = require('child_process');

const script = resolve('scripts/package-panel.mjs');

describe('Pie archive validation', () => {
  let directory;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'pie-package-test-'));
    mkdirSync(join(directory, 'dist'));
  });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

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
