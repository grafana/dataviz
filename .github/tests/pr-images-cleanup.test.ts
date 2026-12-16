// scripts/pr-images-cleanup.sh, with a fake `gh` on PATH so no request goes to GitHub.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import type { TestContext } from 'node:test';
import { REPO, SCRIPTS, bash, git, outputFile, readOutputs, tempDir, writeText } from './helpers.ts';

const SCRIPT = join(SCRIPTS, 'pr-images-cleanup.sh');

// The fake gh logs each call, and answers from $FAKE_GH with the JSON that the GitHub API returns.
const FAKE_GH = `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
const fake = JSON.parse(process.env.FAKE_GH);
appendFileSync(process.env.FAKE_GH_LOG, args.join(' ') + '\\n');
if (process.env.FAKE_GH_FAIL && args.includes(process.env.FAKE_GH_FAIL)) {
  process.exit(1);
}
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
		// The name of a branch that merged long ago, used again: new images, and the new PR is not open yet.
		['refs/pr-images/reused-name', 'a7'],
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
		'reused-name': [{ state: 'MERGED', closedAt: daysAgo(90) }],
	},
	commits: { a3: daysAgo(45), a4: daysAgo(40), a5: daysAgo(1), a7: daysAgo(1) },
};

/** Runs the script with the fake gh first on PATH; returns its result, the refs it found and the gh calls it made. */
function cleanup(t: TestContext, retentionDays: string, failOn = '') {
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
			FAKE_GH_FAIL: failOn,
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
		// Each ref with the commit that the search read: the delete job removes the ref only if it is still there.
		assert.equal(
			run.refs,
			'[{"ref":"refs/pr-images/team/echarts/closed-long-ago","sha":"a3"},{"ref":"refs/pr-images/no-pr-old","sha":"a4"}]'
		);
		assert.match(run.stdout, /Keep refs\/pr-images\/open-again: a PR is open/);
		assert.match(run.stdout, /Keep refs\/pr-images\/closed-last-week: not closed for 28 days/);
		// The script only reads: the job that runs it has no write token.
		assert.doesNotMatch(run.calls, /DELETE|--method/);
	});

	test('keeps a ref with a new commit when the last PR of that branch name closed long ago', (t) => {
		const run = cleanup(t, '28');
		assert.match(run.stdout, /Keep refs\/pr-images\/reused-name: not closed for 28 days/);
	});

	test('a request that fails stops the search with a warning, and the refs found so far are written', (t) => {
		// For example the request limit of the token. Without the list, nothing is deleted and each later run fails too.
		const run = cleanup(t, '28', 'no-pr-old');
		assert.equal(run.status, 0, run.stderr);
		assert.equal(run.refs, '[{"ref":"refs/pr-images/team/echarts/closed-long-ago","sha":"a3"}]');
		assert.match(run.stdout, /::warning::.*refs\/pr-images\/no-pr-old/);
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

// The delete job has the write token, so it checks out nothing and its script is in the workflow.
// The test runs that script against a repository in a temp dir.
describe('pr-images-cleanup.yml: the delete step', () => {
	/** The `run: |` script of the step `Delete the refs`. */
	function deleteScript(): string {
		const lines = readFileSync(join(REPO, '.github/workflows/pr-images-cleanup.yml'), 'utf8').split('\n');
		const start = lines.indexOf('        run: |', lines.indexOf('      - name: Delete the refs'));
		const end = lines.findIndex((line, i) => i > start && line !== '' && !line.startsWith(' '.repeat(10)));
		return lines
			.slice(start + 1, end === -1 ? undefined : end)
			.map((line) => line.slice(10))
			.join('\n');
	}

	/** Runs the step with `https://github.com/o/r.git` rewritten to a bare repository; returns the result and that repository. */
	function runDelete(t: TestContext, refs: (remote: string, commit: (message: string) => string) => unknown) {
		const dir = tempDir(t);
		const remote = join(dir, 'remote.git');
		git(dir, 'init', '-q', '--bare', remote);
		const tree = git(remote, 'hash-object', '-t', 'tree', '-w', '/dev/null');
		const commit = (message: string) => git(remote, 'commit-tree', tree, '-m', message);
		const input = refs(remote, commit);
		writeText(join(dir, 'gitconfig'), `[url "${remote}"]\n\tinsteadOf = https://github.com/o/r.git\n`);
		// `gh auth setup-git` gives git the token on GitHub. Here the repository is a directory.
		writeText(join(dir, 'bin/gh'), '#!/bin/sh\n', { executable: true });
		writeText(join(dir, 'delete.sh'), deleteScript());
		const result = bash(join(dir, 'delete.sh'), [], {
			env: {
				PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
				GIT_CONFIG_GLOBAL: join(dir, 'gitconfig'),
				GIT_CONFIG_NOSYSTEM: '1',
				RUNNER_TEMP: dir,
				REPO: 'o/r',
				REFS: JSON.stringify(input),
			},
		});
		return { ...result, remoteRefs: git(remote, 'for-each-ref', '--format=%(refname)') };
	}

	test('deletes a ref that is still at the commit of the search, and keeps one that got new images', (t) => {
		const run = runDelete(t, (remote, commit) => {
			const old = commit('old');
			git(remote, 'update-ref', 'refs/pr-images/old', old);
			// A publisher pushed after the search: the ref is at a newer commit than the search read.
			git(remote, 'update-ref', 'refs/pr-images/published-again', commit('new'));
			return [
				{ ref: 'refs/pr-images/old', sha: old },
				{ ref: 'refs/pr-images/published-again', sha: old },
			];
		});
		assert.equal(run.status, 0, run.stderr);
		assert.equal(run.remoteRefs, 'refs/pr-images/published-again');
		assert.match(run.stdout, /Deleted refs\/pr-images\/old/);
		assert.match(run.stdout, /Kept refs\/pr-images\/published-again/);
	});

	test('refuses a ref that is not an images ref, and deletes nothing', (t) => {
		const run = runDelete(t, (remote, commit) => {
			const main = commit('main');
			git(remote, 'update-ref', 'refs/heads/main', main);
			return [{ ref: 'refs/heads/main', sha: main }];
		});
		assert.equal(run.status, 1);
		assert.match(run.stdout, /::error::/);
		assert.equal(run.remoteRefs, 'refs/heads/main');
	});
});
