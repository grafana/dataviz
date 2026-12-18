import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

// CI tooling dependencies live in the pnpm workspace.
const { createCoverageSummary } = createRequire(new URL('../../plugins/package.json', import.meta.url))('istanbul-lib-coverage');
const SUITES = JSON.parse(fs.readFileSync(new URL('./coverage-suites.json', import.meta.url), 'utf8'));

function shortName(pkgName) {
  return pkgName.replace(/^@plugins\//, '').replace(/^@/, '');
}

function aggregate(summaries) {
  if (summaries.length === 0) throw new Error('No coverage summaries found');
  const summary = createCoverageSummary();
  for (const report of summaries) {
    for (const metric of ['lines', 'statements', 'functions', 'branches']) {
      const counts = report.total?.[metric];
      if (!counts || !Number.isFinite(counts.total) || !Number.isFinite(counts.covered) ||
          counts.total < 0 || counts.covered < 0 || counts.covered > counts.total) {
        throw new Error(`Invalid ${metric} coverage counts`);
      }
    }
    summary.merge(createCoverageSummary(report.total));
  }
  return { summary: summary.toJSON() };
}

function main() {
  const workspace = path.resolve('plugins');
  const output = path.resolve(process.argv[2]);
  const listed = spawnSync('pnpm', ['list', '--recursive', '--depth', '-1', '--json'], {
    cwd: workspace, encoding: 'utf8',
  });
  if (listed.status !== 0) throw new Error(listed.stderr || 'Could not list workspace packages');
  // grafana-relations-panel holds no tests: the echarts run covers its source (see DEVELOPING.md).
  const skipped = new Set(['grafana-workspace', 'grafana-relations-panel']);
  const packages = JSON.parse(listed.stdout).filter((pkg) => pkg.path !== workspace && !skipped.has(pkg.name));
  const summaries = [];
  const reports = [];
  for (const pkg of packages) {
    if (!fs.existsSync(path.join(pkg.path, 'jest.config.js'))) {
      throw new Error(`Missing Jest configuration for ${pkg.name}`);
    }
    const baseName = shortName(pkg.name);
    const directory = path.join(output, baseName.replace(/[^a-zA-Z0-9_-]/g, '_'));
    fs.rmSync(directory, { recursive: true, force: true });
    const result = spawnSync('pnpm', ['exec', 'jest', '--ci', '--watch=false', '--runInBand',
      '--coverage', '--coverageProvider=babel', '--coverageReporters=json-summary',
      `--coverageDirectory=${directory}`,
      '--collectCoverageFrom=src/**/*.{js,jsx,ts,tsx}',
      '--collectCoverageFrom=!src/**/*.d.ts',
      '--collectCoverageFrom=!src/**/*.{test,spec,jest}.{js,jsx,ts,tsx}',
      '--collectCoverageFrom=!src/**/{__tests__,__mocks__,test}/**',
    ], { cwd: pkg.path, stdio: 'inherit' });
    if (result.status !== 0) throw new Error(`Coverage tests failed for ${pkg.name}`);
    const raw = JSON.parse(fs.readFileSync(path.join(directory, 'coverage-summary.json'), 'utf8'));
    summaries.push(raw);
    const file = path.join(path.basename(directory), 'bench-summary.json');
    fs.writeFileSync(path.join(output, file), JSON.stringify(aggregate([raw]), null, 2));
    const suite = SUITES[pkg.name] ?? baseName;
    reports.push({ suite: `dataviz/${suite}`, package: pkg.name, file });
  }
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'coverage-summary.json'), JSON.stringify(aggregate(summaries), null, 2));
  fs.writeFileSync(path.join(output, 'reports.json'), JSON.stringify(reports));
}

main();
