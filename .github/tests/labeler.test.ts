// .github/labeler.yml: every glob still matches a tracked file. A renamed
// folder otherwise stops its label with no error.
//
// Line-based, like workflows.test.ts. Git's glob pathspec stands in for the
// action's minimatch: the two agree on `*` and `**`, so keep braces and `!`
// out of the rules.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { REPO } from './helpers.ts';

const globs = readFileSync(join(REPO, '.github/labeler.yml'), 'utf8')
	.split('\n')
	.filter((line) => !/^\s*(#|$)/.test(line))
	// A glob is the value of any-glob-to-any-file, or an item of the list under it.
	.map((line) => line.match(/^\s+- any-glob-to-any-file: (\S.*)$/)?.[1] ?? line.match(/^ {10}- (\S.*)$/)?.[1])
	.filter((glob): glob is string => glob !== undefined)
	.map((glob) => glob.replace(/^'(.*)'$/, '$1'));

describe('.github/labeler.yml', () => {
	test('finds the globs to check', () => {
		assert.ok(globs.length > 30, `found only ${globs.length} globs`);
	});

	for (const glob of globs) {
		test(`${glob} matches a tracked file`, () => {
			const files = execFileSync('git', ['ls-files', '--', `:(glob)${glob}`], { cwd: REPO, encoding: 'utf8' });
			assert.notEqual(files.trim(), '');
		});
	}
});
