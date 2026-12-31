import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, tempDir, writeJson, writeText } from './helpers.ts';

const script = join(REPO, '.github/scripts/publish-targets.mjs');
const discovered = spawnSync('bash', ['.github/actions/discover-plugins/discover.sh', 'plugins/packages/@plugins'], { cwd: REPO, encoding: 'utf8' });
assert.equal(discovered.status, 0, discovered.stderr);
type PublishingTarget = {
	id: string;
	dir: string;
	publish: { name: string; directory: string; environments: string[]; automatic: boolean; provisioned: boolean };
};
// Discovery reads each package's plugin-ci.json, including independent plugin packages.
const publishingTargets: PublishingTarget[] = JSON.parse(discovered.stdout).targets.filter((target: { publish?: unknown }) => target.publish);
assert.ok(publishingTargets.length > 0, 'No publishing targets to exercise');
test('real publishing adapters are ready and retain explicit rollout policy', () => {
	const result = spawnSync('node', [script], { cwd: REPO, input: discovered.stdout, encoding: 'utf8' });
	assert.equal(result.status, 0, result.stderr);
	assert.deepEqual(JSON.parse(result.stdout).map((t: { id: string; publish: { automatic: boolean } }) => [t.id, t.publish.automatic]), publishingTargets.map((target) => [target.id, target.publish.automatic]));
});
for (const missing of ['lint', 'typecheck', 'test:ci', 'build', 'packageManager', '.nvmrc', 'src/plugin.json', 'manifest ID']) {
	test(`rejects adapter missing ${missing}`, (t) => {
		const root = tempDir(t);
		writeJson(join(root, 'plugins/package.json'), { packageManager: 'pnpm@11.29.0' });
		writeText(join(root, 'plugins/.nvmrc'), '24');
		const scripts: Record<string, string> = { lint: 'echo lint', typecheck: 'echo types', 'test:ci': 'echo test', build: 'echo build' };
		delete scripts[missing];
		writeJson(join(root, 'pkg/package.json'), { scripts, ...(missing === 'packageManager' ? {} : { packageManager: 'pnpm@11.29.0' }) });
		if (missing !== '.nvmrc') writeText(join(root, 'pkg/.nvmrc'), '24');
		if (missing !== 'src/plugin.json') writeJson(join(root, 'pkg/src/plugin.json'), { id: missing === 'manifest ID' ? 'wrong-panel' : 'test-panel' });
		const input = JSON.stringify([{ id: 'test-panel', dir: 'pkg', publish: { name: 'Test', directory: '.', environments: ['dev'], automatic: false, provisioned: false } }]);
		const result = spawnSync('node', [script], { cwd: root, input, encoding: 'utf8' });
		assert.notEqual(result.status, 0);
		assert.ok(result.stderr.includes(missing), result.stderr);
	});
}

test('an independent workspace plugin can use its own package as the publishing directory', (t) => {
	const root = tempDir(t);
	writeJson(join(root, 'plugins/package.json'), { packageManager: 'pnpm@11.29.0' });
	writeText(join(root, 'plugins/.nvmrc'), '24');
	writeJson(join(root, 'plugins/packages/@plugins/other/package.json'), { packageManager: 'pnpm@11.29.0', scripts: { lint: 'lint', typecheck: 'types', 'test:ci': 'test', build: 'build' } });
	writeText(join(root, 'plugins/packages/@plugins/other/.nvmrc'), '24');
	writeJson(join(root, 'plugins/packages/@plugins/other/src/plugin.json'), { id: 'other-panel' });
	writeJson(join(root, 'release-please-config.other.json'), { packages: { 'plugins/packages/@plugins/other': { component: 'other-panel' } } });
	const target = { id: 'other-panel', dir: 'plugins/packages/@plugins/other', plugin_json: 'src/plugin.json', publish: { name: 'Other', directory: '.', environments: ['dev'], automatic: true, provisioned: false } };
	writeJson(join(root, 'release-please-config.json'), { packages: {} });
	const run = (input: unknown[], config = 'release-please-config.json release-please-config.other.json') => spawnSync('node', [script], { cwd: root, env: { ...process.env, CONFIG: config }, input: JSON.stringify(input), encoding: 'utf8' });
	assert.match(run([target], 'release-please-config.json').stderr, /automatic publishing requires a release configuration/);
	assert.notEqual(run([{ ...target, publish: 0 }]).status, 0);
	const result = run([target]);
	assert.equal(result.status, 0, result.stderr);
	assert.equal(JSON.parse(result.stdout)[0].publish.directory, 'plugins/packages/@plugins/other');
	assert.notEqual(run([{ ...target, publish: { ...target.publish, environments: ['prod'] } }]).status, 0);
	assert.notEqual(run([target, target]).status, 0);
	assert.notEqual(run([{ ...target, publish: { ...target.publish, directory: '../other' } }]).status, 0);
});
