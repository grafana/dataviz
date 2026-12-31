import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, git, tempDir, writeJson, writeText, readOutputs } from './helpers.ts';

for (const scenario of ['draft', 'published', 'empty', 'wrong-sha', 'untrusted', 'disabled', 'renderer'] as const) {
	test(`recovery: ${scenario}`, (t) => {
		const root = tempDir(t);
		git(root, 'init', '-b', 'main');
		const renderer = scenario === 'renderer';
		const id = renderer ? 'grafana-echarts-renderer' : 'test-panel';
		const tag = `${id}/v1.2.3`;
		const entry = { id, dir: 'old-package', pkg: '@plugins/grafana-echarts', script: 'old-build' };
		const historical = renderer ? { targets: [], artifacts: [entry] } : { targets: [entry], artifacts: [] };
		writeJson(join(root, 'release-please-config.panel.json'), { packages: { pkg: { component: id } } });
		writeText(join(root, '.github/actions/discover-plugins/discover.sh'), `#!/bin/sh\n[ -z "$GH_TOKEN" ] || exit 1\nprintf '%s' '${JSON.stringify(historical)}'\n`);
		git(root, 'add', '.');
		git(root, 'commit', '-m', 'initial');
		const main = git(root, 'rev-parse', 'HEAD');
		git(root, 'update-ref', 'refs/remotes/origin/main', main);
		if (scenario === 'untrusted') { writeText(join(root, 'branch'), 'branch'); git(root, 'add', '.'); git(root, 'commit', '-m', 'unmerged'); }
		const sha = git(root, 'rev-parse', 'HEAD');
		git(root, 'tag', tag);
		writeText(join(root, 'bin/gh'), '#!/bin/sh\n[ "$GH_TOKEN" = "draft-token" ] || exit 1\nprintf \'%s\' "$RELEASE"\n', { executable: true });
		if (scenario === 'disabled') writeJson(join(root, 'release-please-config.panel.json'), { packages: {} });
		const output = join(root, 'output'); writeText(output, '');
		const result = spawnSync('node', [join(REPO, '.github/scripts/recover-release.mjs')], {
			cwd: root, encoding: 'utf8', input: JSON.stringify(renderer ? historical : { targets: [{ id: 'test-panel', dir: 'pkg', pkg: 'test', script: 'build' }], artifacts: [] }),
			env: { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, TAG: tag, EXPECTED_SHA: scenario === 'wrong-sha' ? '0'.repeat(40) : sha,
				GH_TOKEN: 'draft-token', GITHUB_OUTPUT: output, RELEASE: JSON.stringify({ tagName: tag, isDraft: scenario === 'draft' || scenario === 'disabled' || renderer, assets: scenario === 'empty' ? [] : [{}] }) },
		});
		if (scenario === 'draft' || scenario === 'published' || renderer) {
			assert.equal(result.status, 0, result.stderr);
			const matrix = readOutputs(output);
			const releases = JSON.parse(matrix.releases);
			assert.deepEqual(JSON.parse(matrix.publishing), []);
			assert.equal(matrix['renderer-tag'], renderer ? tag : undefined);
			assert.deepEqual(JSON.parse(matrix.artifacts), renderer ? releases : []);
			assert.deepEqual(JSON.parse(matrix.plugins), renderer ? [] : releases);
			if (scenario === 'published') {
				assert.deepEqual(releases, []);
				return;
			}
			assert.equal(releases[0].files, renderer ? 'release-assets/files/*' :
				'release-assets/*.zip\nrelease-assets/*.zip.sha1\nrelease-assets/*.spec.json');
			assert.equal(releases[0].sha, sha);
			assert.equal(releases[0].version, '1.2.3');
			assert.equal(releases[0].publish, undefined);
			assert.equal(releases[0].dir, 'old-package');
			assert.equal(releases[0].script, 'old-build');
		} else {
			assert.notEqual(result.status, 0); assert.deepEqual(readOutputs(output), {});
			if (scenario === 'disabled') assert.ok(result.stderr.includes('Target is not currently enabled for GitHub releases'), result.stderr);
		}
	});
}
