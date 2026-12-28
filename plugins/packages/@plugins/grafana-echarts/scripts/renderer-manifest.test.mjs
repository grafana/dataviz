// Tests of the checked-in `src/renderer/renderer.package.json`. Run: node --test 'scripts/*.test.mjs'
// (`pnpm run test:ci` runs it after Jest). https://nodejs.org/api/test.html
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  RELEASE_FILES,
  expectedValues,
  readTemplate,
  readVersion,
  releaseFileProblems,
  templateProblems,
} from './renderer-manifest.mjs';

describe('version.txt', () => {
  test('is the version of the manifest', () => {
    assert.equal(expectedValues().version, readVersion());
  });

  test('is read with no newline, as release-please writes one at the end', () => {
    assert.equal(readVersion('1.2.3\n'), '1.2.3');
  });

  test('throws for text that is not a version', () => {
    assert.throws(() => readVersion('v1.2\n'), /is not a version/);
    assert.throws(() => readVersion(''), /is not a version/);
  });
});

describe('release files', () => {
  test('are the eight files that a consumer needs', () => {
    assert.deepEqual(RELEASE_FILES, [
      'renderer.js',
      'renderer.js.LICENSE.txt',
      'renderer.manifest.json',
      'package.json',
      'icons.json',
      'chart-options.json',
      'renderer.d.ts',
      'LICENSE',
    ]);
    assert.deepEqual(releaseFileProblems(RELEASE_FILES), []);
  });

  test('names each missing file and each file that is not a release file', () => {
    const names = RELEASE_FILES.filter((name) => name !== 'LICENSE').concat('renderer.js.map');
    assert.deepEqual(releaseFileProblems(names), ['LICENSE is missing', 'renderer.js.map is not a release file']);
  });
});

describe('renderer.package.json', () => {
  test('agrees with the package package.json', () => {
    assert.deepEqual(templateProblems(), []);
  });

  // Fixed versions, so a Renovate bump of package.json does not change the result.
  const expected = { ...expectedValues(), installedPeers: { react: '19.3.1', '@emotion/css': '11.13.5' } };
  const withPeers = (peerDependencies) => templateProblems({ ...readTemplate(), peerDependencies }, expected);

  test('accepts an installed version that is in the peer range', () => {
    assert.deepEqual(withPeers({ react: '^19.3.1', '@emotion/css': '^11.10.6' }), []);
    assert.deepEqual(withPeers({ react: '^19.0.0', '@emotion/css': '^11.13.0' }), []);
  });

  test('names each peer range that does not accept the installed version', () => {
    assert.deepEqual(withPeers({ react: '^18.0.0', '@emotion/css': '^11.14.0' }), [
      'peerDependencies.react: "^18.0.0" does not accept 19.3.1 of package.json. Set a range that accepts it, for example "^19.3.1".',
      'peerDependencies.@emotion/css: "^11.14.0" does not accept 11.13.5 of package.json. Set a range that accepts it, for example "^11.13.5".',
    ]);
    // The same minor with a higher patch: the range is above the installed version.
    const fields = withPeers({ react: '^19.3.2', '@emotion/css': '^11.13.5' }).map((problem) => problem.split(':')[0]);
    assert.deepEqual(fields, ['peerDependencies.react']);
  });

  test('accepts a range that is not a caret range', () => {
    // The Renderer peers are a lower and an upper bound while a later release of a peer does not build.
    assert.deepEqual(withPeers({ react: '>=19.0.0 <20', '@emotion/css': '>=11.10.6 <12' }), []);
    assert.deepEqual(withPeers({ react: '19.x', '@emotion/css': '11.13.5' }), []);
  });

  test('accepts the workspace version and rejects the next minor for the bounded Grafana peers', () => {
    // The workspace installs @grafana/ui and @grafana/data 13.3.2, and 13.4 does not build with the panel.
    const bounded = { '@grafana/ui': '>=13.3.0 <13.4.0', '@grafana/data': '>=13.3.0 <13.4.0' };
    const at = (ui, data) => ({ ...expectedValues(), installedPeers: { '@grafana/ui': ui, '@grafana/data': data } });
    assert.deepEqual(templateProblems({ ...readTemplate(), peerDependencies: bounded }, at('13.3.2', '13.3.2')), []);
    const fields = templateProblems({ ...readTemplate(), peerDependencies: bounded }, at('13.4.0', '13.3.2')).map(
      (problem) => problem.split(':')[0]
    );
    assert.deepEqual(fields, ['peerDependencies.@grafana/ui']);
  });

  test('rejects a missing peer and a range that does not accept the version', () => {
    const fields = withPeers({ react: '>=18 <19' }).map((problem) => problem.split(':')[0]);
    assert.deepEqual(fields, ['peerDependencies.react', 'peerDependencies.@emotion/css']);
    // A range with an upper bound below the installed version.
    assert.equal(withPeers({ react: '>=19.0.0 <19.3.1', '@emotion/css': '^11.13.5' }).length, 1);
  });

  test('reports a version, a public package, a license and exports that differ', () => {
    const template = {
      ...readTemplate(),
      version: '1.0.0',
      private: false,
      license: 'MIT',
      exports: { '.': './x.js' },
    };
    const fields = templateProblems(template).map((problem) => problem.split(':')[0]);
    assert.deepEqual(fields, ['version', 'private', 'license', 'exports']);
  });
});
