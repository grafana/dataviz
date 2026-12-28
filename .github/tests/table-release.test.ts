import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { SCRIPTS, bash, git, tempDir, writeJson } from './helpers.ts';

function setup(t: TestContext) {
	const cwd = tempDir(t);
	git(cwd, 'init', '-q', '-b', 'main');
	const commit = (version: string) => {
		writeJson(join(cwd, 'plugins/packages/@grafana/table/package.json'), { name: '@grafana/table', version });
		git(cwd, 'add', '.');
		git(cwd, 'commit', '-qm', version);
		return git(cwd, 'rev-parse', 'HEAD');
	};
	const checkout = (tag: string) =>
		bash(join(SCRIPTS, 'checkout-table-release.sh'), [], { cwd, env: { TAG: tag } });
	return { cwd, commit, checkout };
}

test('Table publication checks out the release even after main advances', (t) => {
	const { cwd, commit, checkout } = setup(t);
	const sha = commit('0.1.1');
	git(cwd, 'tag', 'grafana-table/v0.1.1');
	commit('0.1.2');
	const result = checkout('grafana-table/v0.1.1');
	assert.equal(result.status, 0, result.stderr);
	assert.equal(git(cwd, 'rev-parse', 'HEAD'), sha);
});

test('Table publication rejects other refs, missing tags and version mismatches', (t) => {
	const { cwd, commit, checkout } = setup(t);
	commit('0.1.1');
	git(cwd, 'tag', 'grafana-table/v0.1.2');
	for (const tag of ['main', 'grafana-table/v0.1.1', 'grafana-table/v0.1.2']) {
		assert.notEqual(checkout(tag).status, 0, tag);
	}
});

test('Table publication rejects tags outside main', (t) => {
	const { cwd, commit, checkout } = setup(t);
	const main = commit('0.1.1');
	git(cwd, 'switch', '-c', 'other');
	commit('0.1.2');
	git(cwd, 'tag', 'grafana-table/v0.1.2');
	git(cwd, 'switch', 'main');
	assert.notEqual(checkout('grafana-table/v0.1.2').status, 0);
	assert.equal(git(cwd, 'rev-parse', 'HEAD'), main);
});
