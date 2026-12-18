// Tests of the git part of `pr-images.mjs` and `canvas-shots.mjs --publish`. Run: node --test 'scripts/*.test.mjs' (`pnpm run test:ci` runs it after Jest).
// https://nodejs.org/api/test.html
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubRepo, isSafeBranch, publishImages, shellQuote } from './canvas-shots-git.mjs';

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

describe('publishImages', () => {
  // A real repository with a temporary signing key, and no user or system git config: the commit is always signed.
  const dir = mkdtempSync(path.join(tmpdir(), 'pr-images-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const run = (cmd, args, cwd = dir) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8' }).trim();
  const work = path.join(dir, 'work');
  const remoteDir = path.join(dir, 'remote.git');
  const target = { cwd: work, remote: 'origin', url: remoteDir, repo: 'o/r', branch: 'main', worktree: work };
  const savedEnv = { ...process.env };

  before(() => {
    Object.assign(process.env, env);
    run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path.join(dir, 'key')]);
    run('git', ['init', '-q', '--bare', remoteDir]);
    run('git', ['init', '-q', '-b', 'main', work]);
    for (const [key, value] of [
      ['user.name', 'Test'],
      ['user.email', 'test@example.com'],
      ['gpg.format', 'ssh'],
      ['user.signingkey', path.join(dir, 'key.pub')],
    ]) {
      run('git', ['config', key, value], work);
      run('git', ['config', key, value], remoteDir);
    }
    writeFileSync(path.join(dir, 'a b.png'), 'one');
    writeFileSync(path.join(dir, 'c.png'), 'two');
  });

  after(() => {
    process.env = savedEnv;
    rmSync(dir, { recursive: true, force: true });
  });

  test('puts the commit on top of the images that another machine pushed, so the push is not forced', () => {
    // The images of another publisher: a commit that is on the remote and not in the local repository.
    const emptyTree = run('git', ['hash-object', '-t', 'tree', '-w', '/dev/null'], remoteDir);
    const theirs = run('git', ['commit-tree', emptyTree, '-m', 'theirs'], remoteDir);
    run('git', ['update-ref', 'refs/pr-images/main', theirs], remoteDir);

    const images = [{ file: path.join(dir, 'a b.png'), title: 'A title' }, { file: path.join(dir, 'c.png') }];
    const { markdown, report } = publishImages(images, target);
    const mine = run('git', ['rev-parse', 'refs/pr-images/main'], work);

    assert.deepEqual(run('git', ['rev-list', '--parents', '-1', mine], work).split(' '), [mine, theirs]);
    assert.equal(run('git', ['ls-tree', '--name-only', mine], work), 'a b.png\nc.png');
    assert.match(run('git', ['cat-file', 'commit', mine], work), /^gpgsig /m);
    assert.ok(report.includes(`push origin ${mine}:refs/pr-images/main`), report);
    // No `!`: the text goes into a `gh` command, and an interactive zsh reads `!` as a history reference.
    assert.equal(
      markdown,
      `**A title**\n\n<img src="https://github.com/o/r/blob/${mine}/a%20b.png?raw=true" alt="a b.png">\n\n` +
        `**c.png**\n\n<img src="https://github.com/o/r/blob/${mine}/c.png?raw=true" alt="c.png">\n`
    );

    // The next run has the local commit and the remote commit as parents: the remote did not get the first one.
    publishImages(images, target);
    const next = run('git', ['rev-parse', 'refs/pr-images/main'], work);
    assert.deepEqual(run('git', ['rev-list', '--parents', '-1', next], work).split(' '), [next, mine, theirs]);
  });

  test('refuses a file that is not an image, and two files with one name', () => {
    assert.throws(() => publishImages([{ file: path.join(dir, '.env') }], target), /not a png/);
    assert.throws(() => publishImages([{ file: '/x/c.png' }, { file: '/y/c.png' }], target), /two files/);
  });
});

describe('pr-images.mjs', () => {
  test('prints the usage for no file, for --remote with no value, and for an unknown flag', () => {
    const script = fileURLToPath(new URL('./pr-images.mjs', import.meta.url));
    for (const args of [[], ['shot.png', '--remote'], ['shot.png', '--publish']]) {
      const run = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
      assert.equal(run.status, 1, args.join(' '));
      assert.match(run.stderr, /^Usage: /, args.join(' '));
    }
  });
});

describe('shellQuote', () => {
  test('a shell reads the quoted word back unchanged', () => {
    for (const text of ['/Users/a/@plugins/x', "it's", 'a b;echo $(id) `id` "q"', '']) {
      assert.equal(execFileSync('sh', ['-c', `printf %s ${shellQuote(text)}`], { encoding: 'utf8' }), text, text);
    }
  });
});
