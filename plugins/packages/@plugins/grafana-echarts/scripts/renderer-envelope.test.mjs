import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withEnvelope } from './renderer-package/envelope.mjs';

const resource = {
  apiVersion: 'visualization.grafana.app/v0alpha0',
  kind: 'Visualization',
  spec: { vizType: 'line' },
};

const line = {
  type: 'grafana-echartscartesian-panel',
  title: undefined,
  targets: undefined,
  fieldConfig: undefined,
  options: { seriesType: 'line' },
};

const context = {
  timeRange: { from: 100, to: 200 },
  capturedAt: 201,
  data: [],
  errors: { B: 'failed' },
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
      panel: line,
      data: { range: context.timeRange, capturedAt: 201, results: { B: { error: 'failed' } } },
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
  const next = { ...context, timeRange: { from: 200, to: 300 }, capturedAt: 301, errors: {} };
  chart.update(next);
  const replacement = { ...resource, spec: { task: 'trend', title: 'Updated' } };
  chart.update(next, replacement);
  assert.throws(() => chart.update(context, { ...resource, kind: 'Dashboard' }), TypeError);
  chart.update(context);
  assert.deepEqual(
    calls.map((s) => s.panel.title),
    [undefined, 'Updated', 'Updated']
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

test('group frames by query and preserve failures with and without frames', () => {
  const calls = [];
  const render = withEnvelope(
    (_, spec) => {
      calls.push(spec.data.results);
      return { update: (next) => calls.push(next.data.results) };
    },
    (frame) => frame.name
  );
  const data = [{ name: 'one' }, { refId: 'B', name: 'two' }, { name: 'three' }];
  const chart = render(null, resource, { ...context, data });
  assert.deepEqual(calls[0], { A: { frames: ['one', 'three'] }, B: { frames: ['two'], error: 'failed' } });
  const panel = { ...resource, spec: { vizType: 'line', targets: [{ refId: 'X' }] } };
  chart.update({ ...context, data: [data[0]] }, panel);
  assert.deepEqual(calls[1], { X: { frames: ['one'] }, B: { error: 'failed' } });
  assert.throws(
    () =>
      chart.update(
        { ...context, data },
        {
          ...panel,
          spec: { vizType: 'line', targets: [{ refId: 'A' }, { refId: 'B' }] },
        }
      ),
    /refId/
  );
  assert.throws(() => chart.update({ ...context, data: undefined }), /DataFrames/);
  assert.equal(calls.length, 2);
});

test('trend, explicit line and both choices resolve without rewriting the saved spec', () => {
  for (const spec of [{ task: 'trend' }, { vizType: 'line' }, { task: 'trend', vizType: 'line' }]) {
    const saved = Object.freeze({ ...resource, spec: Object.freeze(spec) });
    const render = withEnvelope((_, resolved) => {
      assert.deepEqual(resolved.panel, line);
      return {};
    });
    render(null, saved, context);
  }
});

test('map presentation options and preserve the authored hidden legend', () => {
  const fieldConfig = {
    defaults: { unit: 'reqps' },
    overrides: [{ matcher: { id: 'byName', options: 'Search' }, properties: [{ id: 'decimals', value: 2 }] }],
  };
  const legend = Object.freeze({ displayMode: 'hidden', placement: 'right', calcs: ['mean'] });
  const tooltip = { mode: 'multi' };
  const render = withEnvelope((_, resolved) => {
    assert.deepEqual(resolved.panel, {
      ...line,
      fieldConfig,
      options: {
        ...line.options,
        tooltip,
        legend: { ...legend, displayMode: 'list', showLegend: false },
      },
    });
    return {};
  });
  render(null, { ...resource, spec: { task: 'trend', legend, tooltip, fieldConfig } }, context);
});

test('unsupported decisions fail before drawing or replacing a working chart', () => {
  const render = withEnvelope(() => ({ update: () => assert.fail('unexpected update') }));
  const chart = render(null, resource, context);
  for (const spec of [
    {},
    { task: 'compare' },
    { task: 'trend', vizType: 'bar' },
    { type: 'grafana-echartscartesian-panel' },
    { task: 'trend', layers: [{ mark: 'line' }] },
    { vizType: 'line', animation: true },
    { vizType: 'line', tooltip: { mode: 'unknown' } },
    { task: 'trend', legend: { calcs: ['invalid'] } },
    { task: 'trend', fieldConfig: { defaults: { custom: { drawStyle: 'bars' } } } },
  ]) {
    assert.throws(() => render(null, { ...resource, spec }, context), TypeError);
    assert.throws(() => chart.update(context, { ...resource, spec }), TypeError);
  }
});
