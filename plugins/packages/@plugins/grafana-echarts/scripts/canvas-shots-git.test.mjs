// Tests of the `canvas-shots.mjs --publish` checks. Run: node --test 'scripts/*.test.mjs' (`pnpm run test:ci` runs it after Jest).
// https://nodejs.org/api/test.html
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { githubRepo, isSafeBranch } from './canvas-shots-git.mjs';

describe('githubRepo', () => {
  test('reads owner/name from HTTPS and SSH URLs', () => {
    for (const url of [
      'https://github.com/grafana/dataViz',
      'https://github.com/grafana/dataViz.git',
      'https://github.com/grafana/dataViz/',
      'https://user@github.com/grafana/dataViz.git',
      'git@github.com:grafana/dataViz.git',
      'ssh://git@github.com/grafana/dataViz.git',
    ]) {
      assert.equal(githubRepo(url), 'grafana/dataViz', url);
    }
  });

  test('refuses other hosts and malformed paths', () => {
    for (const url of [
      'https://notgithub.com/grafana/dataViz.git',
      'git@notgithub.com:grafana/dataViz.git',
      'https://github.com.evil.example/grafana/dataViz',
      'https://gitlab.com/grafana/dataViz.git',
      'https://github.com/grafana',
    ]) {
      assert.equal(githubRepo(url), undefined, url);
    }
  });
});

describe('isSafeBranch', () => {
  test('accepts the branch names of this repo', () => {
    assert.ok(isSafeBranch('gtk-grafana/echarts/921/canvas-shots_v1.2'));
  });

  test('refuses shell metacharacters', () => {
    for (const name of ['probe;echo-INJECTED', 'a$(id)', 'a`id`', 'a b', "a'b"]) {
      assert.equal(isSafeBranch(name), false, name);
    }
  });
});
