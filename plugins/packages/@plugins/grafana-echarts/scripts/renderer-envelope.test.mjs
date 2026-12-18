import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withEnvelope } from './renderer-package/envelope.mjs';

const resource = {
  apiVersion: 'visualization.grafana.app/v0alpha0',
  kind: 'Visualization',
  spec: { type: 'line' },
};

const context = {
  timeRange: { from: 100, to: 200 },
  capturedAt: 201,
  results: { A: { frames: [] }, B: { error: 'failed' } },
  theme: 'light',
  timeZone: 'UTC',
  notices: [],
};

test('map a saved panel and live context to the contract without accepting version overrides', () => {
  const render = withEnvelope((element, spec, options) => {
    assert.equal(element, 'element');
    assert.deepEqual(options, { imageScale: 2 });
    assert.deepEqual(spec, {
      specVersion: 1,
      panel: resource.spec,
      data: { range: context.timeRange, capturedAt: 201, results: context.results },
      theme: 'light',
      timeZone: 'UTC',
      notices: [],
    });
    return {};
  });
  render('element', { ...resource, metadata: { name: 'chart' } }, { ...context, specVersion: 9 }, { imageScale: 2 });
});

test('refresh data independently and retain a replacement panel across updates', () => {
  const calls = [];
  const render = withEnvelope(() => ({ update: (spec) => calls.push(spec) }));
  const chart = render(null, resource, context);
  const next = { ...context, timeRange: { from: 200, to: 300 }, capturedAt: 301, results: {} };
  chart.update(next);
  const replacement = { ...resource, spec: { type: 'table' } };
  chart.update(next, replacement);
  assert.throws(() => chart.update(context, { ...resource, kind: 'Dashboard' }), TypeError);
  chart.update(context);
  assert.deepEqual(
    calls.map((s) => s.panel),
    [resource.spec, replacement.spec, replacement.spec]
  );
  assert.deepEqual(calls[0].data, { range: next.timeRange, capturedAt: 301, results: {} });
  assert.equal(calls[2].specVersion, 1);
});

test('reject invalid resources before rendering or changing the current chart', () => {
  const render = withEnvelope(() => ({ update: () => assert.fail('unexpected update') }));
  const chart = render(null, resource, context);
  for (const input of [
    null,
    resource.spec,
    { ...resource, apiVersion: 'visualization.grafana.app/v0alpha1' },
    { ...resource, kind: 'Dashboard' },
    { apiVersion: resource.apiVersion, kind: resource.kind },
  ]) {
    assert.throws(() => render(null, input, context), TypeError);
    assert.throws(() => chart.update(context, input), TypeError);
  }
});
