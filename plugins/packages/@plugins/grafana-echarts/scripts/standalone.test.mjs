import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

for (const operation of ['build', 'package', 'archive']) {
  for (const selector of ['sample', 'sample-panel']) {
    test(`${operation} resolves ${selector}`, (t) => {
      const root = mkdtempSync(join(tmpdir(), 'standalone-'));
      t.after(() => rmSync(root, { recursive: true, force: true }));
      mkdirSync(join(root, 'scripts'));
      mkdirSync(join(root, 'bin'));
      copyFileSync(new URL('./standalone.mjs', import.meta.url), join(root, 'scripts/standalone.mjs'));
      writeFileSync(
        join(root, 'plugin-ci.json'),
        JSON.stringify({ targets: [{ id: 'sample-panel', standalone: { key: 'sample' } }] })
      );
      writeFileSync(
        join(root, 'bin/pnpm'),
        '#!/usr/bin/env node\nrequire("node:fs").appendFileSync(process.env.LOG, JSON.stringify(process.argv.slice(2))+"\\n"); process.exit(Number(process.env.FAIL_BUILD || 0));',
        { mode: 0o755 }
      );
      writeFileSync(
        join(root, 'scripts/package-panel.mjs'),
        'import { appendFileSync } from "node:fs"; appendFileSync(process.env.LOG, JSON.stringify(process.argv.slice(2))+"\\n");'
      );
      const log = join(root, 'log');
      const run = (target = selector, fail = '0', args = []) =>
        spawnSync(process.execPath, [join(root, 'scripts/standalone.mjs'), operation, target, ...args], {
          encoding: 'utf8',
          env: { ...process.env, PATH: `${root}/bin:${process.env.PATH}`, LOG: log, FAIL_BUILD: fail },
        });
      const args = operation === 'build' ? ['--profile', '--json'] : [];
      const result = run(selector, '0', args);
      assert.equal(result.status, 0, result.stderr);
      const expected = [];
      if (operation !== 'archive') {
        expected.push([
          'exec',
          'webpack',
          '-c',
          './webpack.config.ts',
          '--env',
          'production',
          ...args,
          '--env',
          'standalone=sample-panel',
        ]);
      }
      if (operation !== 'build') {
        expected.push(['sample-panel']);
      }
      assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse), expected);
      writeFileSync(log, '');
      assert.notEqual(run('unknown').status, 0);
      assert.equal(readFileSync(log, 'utf8'), '');
      if (operation !== 'archive') {
        assert.equal(run(selector, '7').status, 7);
        assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 1);
      }
    });
  }
}

test('server uses target metadata and preserves instance overrides', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'standalone-server-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'bin'));
  copyFileSync(new URL('./standalone.mjs', import.meta.url), join(root, 'scripts/standalone.mjs'));
  writeFileSync(
    join(root, 'plugin-ci.json'),
    JSON.stringify({
      targets: [
        {
          id: 'example-panel',
          standalone: { key: 'example', server: { compose: 'docker-compose-example.yaml', port: 4567 } },
        },
      ],
    })
  );
  writeFileSync(join(root, 'docker-compose-example.yaml'), '');
  writeFileSync(
    join(root, 'bin/docker'),
    '#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.env.LOG, JSON.stringify({args:process.argv.slice(2),port:process.env.GRAFANA_PORT,project:process.env.COMPOSE_PROJECT_NAME}));',
    { mode: 0o755 }
  );
  const log = join(root, 'log');
  for (const override of [false, true]) {
    const result = spawnSync(
      process.execPath,
      [join(root, 'scripts/standalone.mjs'), 'server', 'example', '--pull', 'always'],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${root}/bin:${process.env.PATH}`,
          LOG: log,
          GRAFANA_PORT: override ? '5678' : '',
          GRAFANA_CONTAINER_NAME: override ? 'isolated-example' : '',
        },
      }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(log, 'utf8')), {
      args: ['compose', '-f', 'docker-compose-example.yaml', 'up', '--build', '--pull', 'always'],
      port: override ? '5678' : '4567',
      project: override ? 'isolated-example' : 'grafana-echarts-panel-example-4567',
    });
  }
});

test('standalone validation rejects missing keys without rewriting package scripts', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'standalone-validation-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'src'));
  copyFileSync(new URL('./check-standalone.mjs', import.meta.url), join(root, 'scripts/check-standalone.mjs'));
  writeFileSync(join(root, 'src/README.md'), 'Panel');
  const pkg = '{"scripts":{"custom":"keep"}}\n';
  writeFileSync(join(root, 'package.json'), pkg);
  for (const key of [undefined, 'sample']) {
    writeFileSync(
      join(root, 'plugin-ci.json'),
      JSON.stringify({
        targets: [
          {
            id: 'sample-panel',
            pluginJson: 'src/modules/sample/plugin.json',
            standalone: { key, readme: 'README.md' },
          },
        ],
      })
    );
    const result = spawnSync(process.execPath, [join(root, 'scripts/check-standalone.mjs')], {
      encoding: 'utf8',
    });
    if (key === undefined) {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Invalid or duplicate standalone key/);
    } else {
      assert.equal(result.status, 0, result.stderr);
    }
    assert.equal(readFileSync(join(root, 'package.json'), 'utf8'), pkg);
  }
});
