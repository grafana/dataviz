import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, symlinkSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { REPO, SCRIPTS, tempDir, writeJson, writeText } from './helpers.ts';

test('coverage matrix references each package report and honors suite overrides', (t) => {
	const root = tempDir(t);
	const plugins = join(root, 'plugins');
	const script = join(root, '.github/scripts/coverage-report.mjs');
	writeJson(join(root, '.github/scripts/coverage-suites.json'), { '@plugins/grafana-clock-panel': 'clock' });
	copyFileSync(join(SCRIPTS, 'coverage-report.mjs'), script);
	const packages = ['@plugins/grafana-clock-panel', '@shared/core'].map((name) => {
		const path = join(plugins, name);
		writeText(join(path, 'jest.config.js'), '');
		return { name, path };
	});
	symlinkSync(join(REPO, 'plugins/node_modules'), join(plugins, 'node_modules'), 'junction');
	writeJson(join(plugins, 'packages.json'), packages);
	writeText(join(root, 'pnpm'), `#!/usr/bin/env node
const fs = require('node:fs');
if (process.argv[2] === 'list') {
  process.stdout.write(fs.readFileSync('packages.json'));
} else {
  const dir = process.argv.find(arg => arg.startsWith('--coverageDirectory=')).split('=')[1];
  const covered = process.cwd().endsWith('grafana-clock-panel') ? 1 : 3;
  const counts = { total: 4, covered, skipped: 0, pct: covered * 25 };
  const total = Object.fromEntries(['lines','statements','branches','functions'].map(key => [key, counts]));
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(dir + '/coverage-summary.json', JSON.stringify({total}));
}
`, { executable: true });
	const output = join(root, 'results');
	const run = spawnSync(process.execPath, [script, output], {
		cwd: root, encoding: 'utf8', env: { ...process.env, PATH: root + delimiter + process.env.PATH },
	});
	assert.equal(run.status, 0, run.stderr);
	const reports = JSON.parse(readFileSync(join(output, 'reports.json'), 'utf8'));
	assert.deepEqual(reports, [
		{ suite: 'dataviz/clock', package: '@plugins/grafana-clock-panel', file: 'grafana-clock-panel/bench-summary.json' },
		{ suite: 'dataviz/shared/core', package: '@shared/core', file: 'shared_core/bench-summary.json' },
	]);
	function checkReport(file: string, expectedPct: number) {
		const { summary } = JSON.parse(readFileSync(join(output, file), 'utf8'));
		for (const metric of ['lines', 'statements', 'branches', 'functions']) {
			assert.equal(summary[metric].pct, expectedPct, file + ' ' + metric);
		}
	}
	checkReport(reports[0].file, 25);
	checkReport(reports[1].file, 75);
	checkReport('coverage-summary.json', 50);
});
