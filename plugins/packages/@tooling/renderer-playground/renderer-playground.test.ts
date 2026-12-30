import assert from 'node:assert/strict';
import { test } from 'node:test';

import Ajv from 'ajv/dist/2020.js';

import schema from '@grafana/viz-contract/schemas/viz-spec.schema.json' with { type: 'json' };

import { cases, config, snapshot } from './src/examples/catalog.ts';
import { workloads } from './src/examples/performance.ts';
import { readView, viewUrl } from './src/utils/links.ts';
import { readData } from './src/utils/snapshot.ts';
import { renderColor } from './src/utils/timing.ts';

const columnError = /column/;
const frameError = /DataFrame JSON/;
const versionError = /different version/;

test('every playground example produces a v1 renderer input', () => {
  const validate = new Ajv({ strict: false, validateFormats: false }).compile(schema);
  for (const i of cases.keys()) {
    const draft = config(i);
    assert.deepEqual(Object.keys(draft).sort(), ['panel', 'specVersion']);
    const data = snapshot(i);
    assert.ok(validate({ ...draft, data, theme: 'dark' }), cases[i].label + JSON.stringify(validate.errors));
    for (const frame of data.results.A.frames) {
      const { values } = frame.data;
      assert.equal(values.length, frame.schema.fields.length);
      assert.ok(
        values.every((column) => column.length === values[0].length),
        cases[i].label
      );
    }
  }
});

test('Inspect exports retain metadata and query groups across unsorted time columns', () => {
  const frame = (refId: string, times: Array<number | null>) => ({
    schema: {
      refId,
      fields: [
        { name: 'Time', type: 'time' },
        { name: 'Load', type: 'number', labels: { host: 'db' } },
      ],
    },
    data: { values: [times, times.map(() => 42)] },
  });
  const frames = [frame('B', [4000, null]), frame('A', [3000, 1000]), frame('B', [2000])];
  const data = readData(frames);
  assert.deepEqual(data.range, { from: 1000, to: 4000 });
  assert.deepEqual(data.results.B.frames, [frames[0], frames[2]]);
  assert.deepEqual(data.results.A.frames, [frames[1]]);
  const validate = new Ajv({ strict: false, validateFormats: false }).compile(schema);
  assert.ok(validate({ ...config(0), data, theme: 'dark' }), JSON.stringify(validate.errors));
  assert.equal(readData(data), data);
  assert.deepEqual(readData(frames[2]).range, { from: -28000, to: 32000 });
});

test('a single untimed frame uses the current range and rejects mismatched columns', () => {
  const range = { from: 1, to: 2 };
  const frame = { schema: { fields: [{ name: 'Value', type: 'number' }] }, data: { values: [[42]] } };
  const data = readData(frame, range);
  assert.deepEqual(data.range, range);
  assert.deepEqual(data.results.A.frames, [frame]);
  assert.throws(() => readData({ ...frame, data: { values: [] } }), columnError);
  assert.throws(
    () => readData({ ...data, results: { A: { frames: [{ ...frame, data: { values: [] } }] } } }),
    columnError
  );
  assert.throws(() => readData({ series: [] }), frameError);
});

test('large line and scatter inputs retain all samples before renderer limits', () => {
  for (const [name, width, length] of [
    ['wide', 500, 1000],
    ['deep', 20, 5000],
    ['downsample', 1, 100000],
    ['scatter', 1, 5000],
  ] as const) {
    const [frame] = workloads[name](0, 21_600_000);
    assert.equal(frame.data.values.length, width + 1);
    assert.ok(frame.data.values.every((column) => column.length === length));
  }
  const [chain] = workloads.stack();
  assert.equal(chain.data.values[0].at(-1), 2499);
});

test('heatmap workloads include dense cells and a sparse first gap wider than the interval', () => {
  const [dense] = workloads.dense(0, 21_600_000);
  assert.equal(dense.data.values[0].length, 500_000);
  assert.equal(new Set<number | string>(dense.data.values[0]).size, 1000);
  assert.equal(new Set<number | string>(dense.data.values[1]).size, 500);
  const [sparse] = workloads.sparse(0, 21_600_000);
  const [time, lower, upper] = sparse.data.values;
  assert.ok(time.length > 100_000 && time.length < 110_000);
  assert.equal(sparse.schema.fields[0].config?.interval, 30000);
  assert.deepEqual([...new Set<number | string>(time)].slice(0, 3), [30000, 90000, 120000]);
  assert.ok(lower.every((value, i) => value < upper[i]));
});

test('Prometheus buckets arrive in descending order with cumulative counts', () => {
  const index = cases.findIndex((item) => item.workload === 'histogram');
  assert.partialDeepStrictEqual(config(index).panel, { targets: [{ refId: 'A', format: 'heatmap' }] });
  const frames = workloads.histogram(0, 21_600_000);
  assert.equal(frames.length, 64);
  assert.equal(frames[0].schema.fields[1].labels?.le, '+Inf');
  for (const [i, frame] of frames.entries()) {
    assert.equal(frame.schema.meta?.type, 'timeseries-multi');
    assert.equal(frame.data.values[1].length, 1000);
    if (i > 0) {
      assert.ok(frame.data.values[1].every((n, j) => n <= frames[i - 1].data.values[1][j]));
    }
  }
});

test('every scenario has a distinct link that survives the Pages base path', async () => {
  const base = new URL('https://example.org/dataviz/playground/?other=keep');
  for (const idx of cases.keys()) {
    const url = await viewUrl(base, { idx }, 'light');
    assert.equal(url.pathname, base.pathname);
    assert.equal(url.searchParams.get('other'), 'keep');
    assert.equal(url.searchParams.get('theme'), 'light');
    assert.equal((await readView(url)).idx, idx);
  }
});

test('links regenerate time series at the same timestamps without embedding samples', async () => {
  const data = snapshot(0);
  const url = await viewUrl(new URL('https://example.org/'), { idx: 0, to: data.range.to }, 'dark');
  assert.equal(url.hash, '');
  const view = await readView(url);
  assert.deepEqual(snapshot(view.idx, view.to).results, data.results);
});

test('panel drafts and pasted data round-trip in the fragment and clear on scenario change', async () => {
  const doc = '{"title":"Δ & + #"}';
  const data = snapshot(0);
  const url = await viewUrl(new URL('https://example.org/'), { idx: 0, doc, data }, 'dark');
  assert.equal(url.search, '?scenario=line-service-traffic&theme=dark');
  const restored = await readView(url);
  assert.equal(restored.doc, doc);
  assert.deepEqual(restored.data, data);
  assert.equal((await viewUrl(url, { idx: 1 }, 'light')).hash, '');
  await assert.rejects(readView(new URL('https://example.org/#data=invalid')));
});

test('a one-color railway edit stays compact and resets cleanly', async () => {
  const idx = cases.findIndex((c) => c.label === 'Marey’s railway timetable');
  const original = JSON.stringify(config(idx), null, 2);
  const doc = original.replace('#3288c5', 'cyan');
  assert.notEqual(original, doc);
  const compact = await viewUrl(new URL('https://example.org/'), { idx, doc, to: 1798466400000 }, 'dark');
  assert.ok(compact.href.length < 200);
  assert.equal((await readView(compact)).doc, doc);
  assert.equal((await viewUrl(compact, { idx, doc: original }, 'dark')).hash, '');
  compact.searchParams.set('scenario', 'line-service-traffic');
  await assert.rejects(readView(compact), versionError);
});

test('compressed drafts preserve unfinished edits, deletions and Unicode', async () => {
  const base = new URL('https://example.org/');
  const original = JSON.stringify(config(0), null, 2);
  for (const doc of ['', original.slice(0, -1), `${original}🦋`, original.replace('line', '')]) {
    const url = await viewUrl(base, { idx: 0, doc }, 'dark');
    assert.equal((await readView(url)).doc, doc);
  }
});

test('render colors use the unrounded time at both boundaries', () => {
  assert.equal(renderColor(39.99), 'success');
  assert.equal(renderColor(40), 'warning');
  assert.equal(renderColor(99.99), 'warning');
  assert.equal(renderColor(100), 'error');
});

test('shared links reject unknown scenarios and ignore invalid timestamps', async () => {
  const url = new URL('https://example.org/?scenario=missing');
  await assert.rejects(readView(url), { message: 'Unknown scenario.' });
  url.searchParams.delete('scenario');
  for (const value of ['NaN', 'Infinity', '-1', '1.5', '99999999999999999']) {
    url.searchParams.set('to', value);
    assert.equal((await readView(url)).to, undefined);
  }
});

test('a linked schedule keeps its original time window across days', () => {
  const idx = cases.findIndex((item) => item.label === 'Dawn chorus');
  const to = Date.UTC(2025, 0, 2, 6);
  const data = snapshot(idx, to);
  const times = data.results.A.frames[0].data.values[0];
  assert.deepEqual(data.range, { from: Date.UTC(2025, 0, 2, 5), to });
  assert.equal(times[0], data.range.from);
  assert.equal(times.at(-1), to);
});
