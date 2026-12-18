import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withEnvelope } from './renderer-package/envelope.mjs';

const resource = {
  apiVersion: 'visualization.grafana.app/v0alpha0',
  kind: 'Visualization',
  spec: { specVersion: 1 },
};

test('render and update pass only the inner spec to the contract renderer', () => {
  const calls = [];
  const destroy = () => {};
  const render = withEnvelope((element, spec, options) => {
    calls.push([element, spec, options]);
    return { update: (next) => calls.push(next), destroy };
  });
  const chart = render('element', { ...resource, metadata: { name: 'chart' } }, {});
  const next = { ...resource.spec, panel: {} };
  chart.update({ ...resource, spec: next });
  assert.deepEqual(calls, [['element', resource.spec, {}], next]);
  assert.equal(chart.destroy, destroy);
});

test('reject invalid resources before rendering or changing the current chart', () => {
  const render = withEnvelope(() => ({ update: () => assert.fail('unexpected update') }));
  const chart = render(null, resource);
  for (const input of [
    null,
    resource.spec,
    { ...resource, apiVersion: 'visualization.grafana.app/v0alpha1' },
    { ...resource, kind: 'Dashboard' },
    { apiVersion: resource.apiVersion, kind: resource.kind },
  ]) {
    assert.throws(() => render(null, input), TypeError);
    assert.throws(() => chart.update(input), TypeError);
  }
});
