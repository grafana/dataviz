// scripts/pr-images-cleanup.sh, with a fake `gh` on PATH so no request goes to GitHub.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import { SCRIPTS, bash, outputFile, readOutputs, tempDir, writeText } from './helpers.ts';

const SCRIPT = join(SCRIPTS, 'pr-images-cleanup.sh');

// The fake gh logs each call, and answers from $FAKE_GH with the JSON that the GitHub API returns.
const FAKE_GH = `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
const fake = JSON.parse(process.env.FAKE_GH);
appendFileSync(process.env.FAKE_GH_LOG, args.join(' ') + '\\n');
const path = args.find((arg) => arg.startsWith('repos/')) ?? '';
if (args[0] === 'pr') {
  console.log(JSON.stringify(fake.prs[args[args.indexOf('--head') + 1]] ?? []));
} else if (path.includes('/git/matching-refs/')) {
  console.log(JSON.stringify(fake.refs.map(([ref, sha]) => ({ ref, object: { sha } }))));
} else if (path.includes('/git/commits/')) {
  console.log(JSON.stringify({ committer: { date: fake.commits[path.split('/').pop()] } }));
}
`;

/** The time `days` ago, in the format of the GitHub API (no fraction of a second). */
const daysAgo = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString().replace(/\.\d+Z$/, 'Z');

const FAKE = {
	refs: [
		['refs/pr-images/open-again', 'a1'],
		['refs/pr-images/closed-last-week', 'a2'],
		['refs/pr-images/team/echarts/closed-long-ago', 'a3'],
		['refs/pr-images/no-pr-old', 'a4'],
		['refs/pr-images/no-pr-new', 'a5'],
		// The API matches a prefix. A ref of another kind must stay.
		['refs/heads/pr-images/a-branch', 'a6'],
	],
	prs: {
		'open-again': [
			{ state: 'CLOSED', closedAt: daysAgo(90) },
			{ state: 'OPEN', closedAt: null },
		],
		'closed-last-week': [{ state: 'MERGED', closedAt: daysAgo(7) }],
		'team/echarts/closed-long-ago': [
			{ state: 'CLOSED', closedAt: daysAgo(90) },
			{ state: 'MERGED', closedAt: daysAgo(40) },
		],
	},
	commits: { a4: daysAgo(40), a5: daysAgo(1) },
};

/** Runs the script with the fake gh first on PATH; returns its result, the refs it found and the gh calls it made. */
function cleanup(t: TestContext, retentionDays: string) {
	const dir = tempDir(t);
	const log = join(dir, 'gh.log');
	const output = outputFile(t);
	writeText(log, '');
	writeText(join(dir, 'bin/gh'), FAKE_GH, { executable: true });
	const result = bash(SCRIPT, [], {
		env: {
			PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
			FAKE_GH: JSON.stringify(FAKE),
			FAKE_GH_LOG: log,
			GITHUB_OUTPUT: output,
			REPO: 'o/r',
			RETENTION_DAYS: retentionDays,
		},
	});
	return { ...result, refs: readOutputs(output).refs, calls: readFileSync(log, 'utf8') };
}

describe('scripts/pr-images-cleanup.sh', () => {
	test('finds a ref only when no PR is open and the last one closed before the retention time', (t) => {
		const run = cleanup(t, '28');
		assert.equal(run.status, 0, run.stderr);
		assert.equal(run.refs, '["refs/pr-images/team/echarts/closed-long-ago","refs/pr-images/no-pr-old"]');
		assert.match(run.stdout, /Keep refs\/pr-images\/open-again: a PR is open/);
		assert.match(run.stdout, /Keep refs\/pr-images\/closed-last-week: not closed for 28 days/);
		// The script only reads: the job that runs it has no write token.
		assert.doesNotMatch(run.calls, /DELETE|--method/);
	});

	test('a longer retention time finds no ref, and still writes the output', (t) => {
		const run = cleanup(t, '60');
		assert.equal(run.status, 0, run.stderr);
		assert.equal(run.refs, '[]');
	});

	test('fails on a retention time that is not a number, before a request', (t) => {
		const run = cleanup(t, '4 weeks');
		assert.equal(run.status, 1);
		assert.match(run.stdout, /::error::RETENTION_DAYS/);
		assert.equal(run.calls, '');
	});
});
