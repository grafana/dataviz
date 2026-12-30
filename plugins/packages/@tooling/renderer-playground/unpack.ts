// Exercise the files npm actually ships. pnpm links @grafana/viz-renderer to .renderer.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'viz-renderer-'));
try {
  const archive = execFileSync('npm', ['pack', '--silent', '--pack-destination', temp], {
    cwd: '../../@plugins/grafana-echarts/dist-renderer-npm',
    encoding: 'utf8',
  }).trim();
  rmSync('.renderer', { recursive: true, force: true });
  mkdirSync('.renderer');
  execFileSync('tar', ['-xzf', join(temp, archive), '--strip-components=1', '-C', '.renderer']);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
