import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, git, tempDir, writeJson, writeText, readOutputs } from './helpers.ts';

for (const scenario of ['draft', 'published', 'empty', 'wrong-sha', 'untrusted', 'disabled', 'moved'] as const) {
	test(`recovery: ${scenario}`, (t) => {
		const root = tempDir(t);
		git(root, 'init', '-b', 'main');
		writeJson(join(root, 'release-please-config.panel.json'), { packages: { pkg: { component: 'test-panel' } } });
		writeText(join(root, '.github/actions/discover-plugins/discover.sh'), `#!/bin/sh\nprintf '%s' '{"targets":[{"id":"test-panel","dir":"old-package","pkg":"old-name","script":"old-build"}],"artifacts":[]}'\n`);
    git(root, 'add', '.'); git(root, 'commit', '-m', 'initial');
		const main = git(root, 'rev-parse', 'HEAD');
		git(root, 'update-ref', 'refs/remotes/origin/main', main);
		if (scenario === 'untrusted') { writeText(join(root, 'branch'), 'branch'); git(root, 'add', '.'); git(root, 'commit', '-m', 'unmerged'); }
		const sha = git(root, 'rev-parse', 'HEAD');
		git(root, 'tag', 'test-panel/v1.2.3');
		writeText(join(root, 'bin/gh'), '#!/bin/sh\nprintf \'%s\' "$RELEASE"\n', { executable: true });
		if (scenario === 'disabled') writeJson(join(root, 'release-please-config.panel.json'), { packages: {} });
		const output = join(root, 'output'); writeText(output, '');
		const result = spawnSync('node', [join(REPO, '.github/scripts/recover-release.mjs')], {
			cwd: root, encoding: 'utf8', input: JSON.stringify({ targets: [{ id: 'test-panel', dir: 'pkg', pkg: 'test', script: 'build' }], artifacts: [] }),
			env: { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, TAG: 'test-panel/v1.2.3', EXPECTED_SHA: scenario === 'wrong-sha' ? '0'.repeat(40) : sha,
				GITHUB_OUTPUT: output, RELEASE: JSON.stringify({ tagName: 'test-panel/v1.2.3', isDraft: scenario === 'draft' || scenario === 'disabled' || scenario === 'moved', assets: scenario === 'empty' ? [] : [{}] }) },
		});
		if (scenario === 'draft' || scenario === 'published' || scenario === 'moved') {
			assert.equal(result.status, 0, result.stderr);
			const matrix = readOutputs(output);
			const releases = JSON.parse(matrix.releases);
			assert.deepEqual(JSON.parse(matrix.publishing), []);
			assert.deepEqual(JSON.parse(matrix.artifacts), []);
			assert.deepEqual(JSON.parse(matrix.plugins), releases);
			if (scenario === 'published') assert.deepEqual(releases, []);
			else { assert.equal(releases[0].sha, sha); assert.equal(releases[0].version, '1.2.3'); assert.equal(releases[0].publish, undefined); assert.equal(releases[0].dir, 'old-package'); assert.equal(releases[0].script, 'old-build'); }
		} else {
			assert.notEqual(result.status, 0); assert.deepEqual(readOutputs(output), {});
			if (scenario === 'disabled') assert.ok(result.stderr.includes('Target is not currently enabled for GitHub releases'), result.stderr);
		}
	});
}
