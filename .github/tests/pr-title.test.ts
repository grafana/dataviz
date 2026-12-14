// scripts/pr-title.sh: which PR titles release-please can read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { REPO, SCRIPTS, bash } from './helpers.ts';

const SCRIPT = join(SCRIPTS, 'pr-title.sh');

function check(title: string, bypass = 'false') {
	return bash(SCRIPT, [], { env: { PR_TITLE: title, BYPASS: bypass } });
}

describe('scripts/pr-title.sh', () => {
	for (const title of [
		'fix(relations): keep the legend order',
		'chore: tidy the scripts',
		'feat(renderer)!: drop the old option',
		'chore(main): release grafana-echarts-renderer 0.17.0',
	]) {
		test(`passes "${title}"`, () => {
			assert.equal(check(title).status, 0);
		});
	}

	for (const title of [
		'Merge pull request #299 from grafana/some-branch',
		'Fix the legend order',
		'fix:no space',
		'fix(ui):',
		'feature(relations): wrong type',
		// No scope: a panel changelog shows only some scopes, so no panel would list it.
		'feat: add a panel',
		'fix!: drop the old option',
	]) {
		test(`fails "${title}" and says how to fix it`, () => {
			const script = check(title);
			assert.equal(script.status, 1);
			assert.match(script.stdout, /^::error::.*release-please.*no-changelog/);
			assert.ok(!script.stdout.includes(title), 'the title must not be printed');
		});
	}

	// A panel changelog matches a scope case-sensitively, so an uppercase scope matches no panel.
	for (const title of ['feat(ECharts): add the panel', 'fix(ECharts)!: drop the option']) {
		test(`fails "${title}" and asks for a lowercase scope`, () => {
			const script = check(title);
			assert.equal(script.status, 1);
			assert.match(script.stdout, /^::error::.*lowercase.*release-please/);
			assert.ok(!script.stdout.includes(title), 'the title must not be printed');
		});
	}

	// A Renovate security update scope matches no panel changelog.
	for (const title of [
		'fix(security/medium/plugins): update dependency foo to v2',
		'feat(security/high/plugins): update dependency bar to v3',
	]) {
		test(`fails "${title}" and asks for fix(deps) or chore(deps)`, () => {
			const script = check(title);
			assert.equal(script.status, 1);
			assert.match(script.stdout, /^::error::.*fix\(deps\).*chore\(deps\)/);
			assert.match(script.stdout, /no-changelog/);
			assert.ok(!script.stdout.includes(title), 'the title must not be printed');
		});
	}

	test('passes a scope that only starts with the word security', () => {
		assert.equal(check('fix(security-tools): update the audit script').status, 0);
	});

	// The script has its own copy of the type list.
	test('passes every type in release-please-config.json', () => {
		const config = JSON.parse(readFileSync(join(REPO, 'release-please-config.json'), 'utf8'));
		const types: string[] = config['changelog-sections'].map((section: { type: string }) => section.type);
		assert.ok(types.length > 0);
		for (const type of types) {
			assert.equal(check(`${type}(ui): a change`).status, 0, type);
		}
	});

	test('passes any title with the bypass, and says so', () => {
		const script = check('Fix the legend order', 'true');
		assert.equal(script.status, 0);
		assert.match(script.stdout, /^::notice::.*no-changelog/);
	});
});
