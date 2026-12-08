import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const { resolveManifest } = createRequire(import.meta.url)('../scripts/target-manifest.cjs');
const source = { id: 'source-panel', type: 'panel', name: 'Source', info: { description: 'Source description', logos: { small: 'img/logo.svg' } } };
test('standalone metadata changes identity and presentation without mutating source or assets', () => {
  const before = structuredClone(source);
  assert.deepEqual(resolveManifest(source, { id: 'core-panel', manifest: { name: 'Core', description: 'Replacement' } }), {
    ...source, id: 'core-panel', name: 'Core', info: { ...source.info, description: 'Replacement' },
  });
  assert.deepEqual(source, before);
  assert.deepEqual(resolveManifest(source, { id: source.id }), source);
});
test('rejects implicit identity changes and unsupported metadata overrides', () => {
  assert.throws(() => resolveManifest(source, { id: 'other' }), /mismatch/);
  for (const manifest of [{ id: 'other' }, { name: '' }, { type: 'app' }, []]) {
    assert.throws(() => resolveManifest(source, { id: 'core', manifest }), /invalid manifest/);
  }
});
