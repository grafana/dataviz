import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createColorResolver } from './renderer-package/colors.mjs';
import { withEnvelope } from './renderer-package/envelope.mjs';

import { fromGrafanaFieldConfig } from './renderer-package/presentation.mjs';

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
  const replacement = { ...resource, spec: { vizType: 'line', title: 'Updated' } };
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

test('map presentation options and preserve the authored hidden legend', () => {
  const fieldConfig = {
    defaults: { unit: 'reqps' },
    overrides: [{ matcher: { id: 'byName', options: 'Search' }, properties: [{ id: 'decimals', value: 2 }] }],
  };
  const legend = Object.freeze({ mode: 'none', placement: 'right', calcs: ['mean'] });
  const tooltip = { mode: 'multi' };
  const render = withEnvelope((_, resolved) => {
    assert.deepEqual(resolved.panel, {
      ...line,
      fieldConfig,
      options: {
        ...line.options,
        tooltip,
        legend: { placement: 'right', calcs: ['mean'], displayMode: 'list', showLegend: false },
      },
    });
    return {};
  });
  render(
    null,
    {
      ...resource,
      spec: { vizType: 'line', legend, tooltip, unit: 'reqps', overrides: [{ field: 'Search', decimals: 2 }] },
    },
    context
  );
});

test('unsupported decisions fail before drawing or replacing a working chart', () => {
  const render = withEnvelope(() => ({ update: () => assert.fail('unexpected update') }));
  const chart = render(null, resource, context);
  for (const spec of [
    {},
    { vizType: 'toString' },
    { vizType: ['pie'] },
    { vizType: 'Auto' },
    { type: 'grafana-echartscartesian-panel' },
    { vizType: 'line', layers: [{ mark: 'line' }] },
    { vizType: 'line', animation: true },
    { vizType: 'line', tooltip: { mode: 'unknown' } },
    { vizType: 'line', legend: { calcs: ['invalid'] } },
    { vizType: 'line', fieldConfig: { defaults: { custom: { drawStyle: 'bars' } } } },
  ]) {
    assert.throws(() => render(null, { ...resource, spec }, context), TypeError);
    assert.throws(() => chart.update(context, { ...resource, spec }), TypeError);
  }
});

test('reject intent before drawing even when an explicit line is present', () => {
  const calls = [];
  const render = withEnvelope((_, spec) => {
    calls.push(spec.panel);
    return { update: (next) => calls.push(next.panel) };
  });
  const chart = render(null, resource, context);
  for (const spec of [{ task: 'auto' }, { task: 'trend' }, { task: 'compare', vizType: 'line' }]) {
    const input = { ...resource, spec };
    assert.throws(() => render(null, input, context), /intent extension/);
    assert.throws(() => chart.update(context, input), /intent extension/);
  }
  chart.update(context);
  assert.deepEqual(calls, [line, line]);
});

test('each explicit Cartesian choice reaches the panel on render and update', () => {
  const calls = [];
  const render = withEnvelope((_, spec) => {
    calls.push(spec.panel);
    return { update: (next) => calls.push(next.panel) };
  });
  const types = ['line', 'bar', 'scatter', 'effectScatter', 'candlestick', 'boxplot', 'histogram'];
  const chart = render(null, resource, context);
  for (const vizType of types.slice(1)) {
    chart.update(context, { ...resource, spec: { vizType } });
  }
  assert.deepEqual(
    calls,
    types.map((seriesType) => ({ ...line, options: { seriesType } }))
  );
});

test('playground examples cover every renderer panel and preserve variant choices on update', async () => {
  const { cases, live, resource: example, snapshot } = await import('./renderer-playground/examples.mjs');
  const { createRequire } = await import('node:module');
  const { panels } = createRequire(import.meta.url)('@grafana/viz-contract/registry/panel-types.json');
  const seen = new Set();
  const choices = new Map();
  const capture = ({ panel }) => {
    seen.add(panel.type);
    return panel.options;
  };
  let options;
  const render = withEnvelope(
    (_, spec) => {
      options = capture(spec);
      return {
        update(next) {
          options = capture(next);
        },
      };
    },
    (frame) => frame
  );
  const chart = render(null, resource, context);
  for (let i = 0; i < live; i++) {
    const input = example(i);
    const data = snapshot(i);
    chart.update(data, input);
    choices.set(input.spec.vizType, options);
    for (const frame of data.data) {
      for (const field of frame.fields) {
        assert.equal(field.values.length, frame.length, cases[i][0]);
      }
    }
  }
  assert.deepEqual(seen, new Set(panels.map(({ id }) => id)));
  for (const type of ['pie', 'donut', 'funnel']) {
    assert.equal(choices.get(type).reduceOptions.values, true);
  }
  assert.equal(choices.get('donut').pieType, 'donut');
  assert.equal(choices.get('matrix').heatmapLayout, 'matrix');
  assert.equal(choices.get('bubble').streamChartType, 'bubble');
  assert.equal(choices.get('streamgraph').streamChartType, 'river');
  for (const type of [
    'pie',
    'funnel',
    'flamegraph',
    'sunburst',
    'treemap',
    'graph',
    'chord',
    'sankey',
    'radar',
    'parallel',
  ]) {
    assert.equal(choices.get(type).seriesType, type);
  }
});

test('pie and donut share panel settings and preserve row reduction when tuning the reducer', () => {
  const pie = Object.freeze({ startAngle: 180, reduceOptions: { fields: 'Count' } });
  const calls = [];
  const render = withEnvelope((_, input) => {
    calls.push(input.panel.options);
    return { update: (next) => calls.push(next.panel.options) };
  });
  const spec = { vizType: 'pie', sort: 'asc', displayLabels: ['percent'], options: { pie } };
  const chart = render(null, { ...resource, spec }, context);
  chart.update(context, { ...resource, spec: { ...spec, vizType: 'donut' } });
  const expected = {
    seriesType: 'pie',
    sort: 'asc',
    displayLabels: ['percent'],
    startAngle: 180,
    reduceOptions: { values: true, calcs: [], fields: 'Count' },
  };
  assert.deepEqual(calls, [expected, { ...expected, pieType: 'donut' }]);
  assert.deepEqual(pie.reduceOptions, { fields: 'Count' });
});

test('lower GVS shorthand and nested panel options without leaking preview keys', () => {
  const cases = [
    [{ vizType: 'line', stacking: 'normal' }, { stacking: 'normal' }],
    [
      { vizType: 'bar', orientation: 'horizontal', stacking: 'percent' },
      { orientation: 'horizontal', stacking: 'percent' },
    ],
    [{ vizType: 'stat', orientation: 'auto' }, { orientation: 'auto' }],
    [
      {
        vizType: 'histogram',
        stacking: 'normal',
        options: { histogram: { bucketSize: 5, bucketOffset: 1, combine: false } },
      },
      { stacking: 'normal', bucketSize: 5, bucketOffset: 1, combine: false },
    ],
    [{ vizType: 'statusHistory', options: { timeline: { columnWidth: 0.6 } } }, { colWidth: 0.6 }],
    [{ vizType: 'pie', layout: 'donut' }, { pieType: 'donut' }],
    [
      { vizType: 'bar', showValue: 'always', options: { bar: { width: 0.42 } } },
      { showValues: 'always', barWidth: 42 },
    ],
    [
      { vizType: 'stateTimeline', rowFill: 0.8, mergeValues: false },
      { rowHeight: 0.8, mergeValues: false },
    ],
    [
      { vizType: 'stat', graphMode: 'none', options: { stat: { text: { valueSize: 24 } } } },
      { graphMode: 'none', text: { valueSize: 24 } },
    ],
    [
      { vizType: 'map', tooltip: { mode: 'details' }, options: { map: { view: { id: 'zero' } } } },
      { tooltip: { mode: 'details' }, view: { id: 'zero' } },
    ],
    [
      {
        vizType: 'histogram',
        fill: { opacity: 0.75 },
        options: { bar: { width: 0.42 }, histogram: { bucketCount: 10 } },
      },
      { barWidth: 42, barFillOpacity: 75, bucketCount: 10 },
    ],
    [{ vizType: 'gauge', options: { bar: { width: 0.42 } } }, { barWidthFactor: 0.42 }],
    [
      { vizType: 'radar', stroke: { width: 3 }, options: { point: { size: 6 } } },
      { radarLineWidth: 3, radarSymbolSize: 6 },
    ],
    [
      { vizType: 'parallel', stroke: { width: 3 }, options: { line: { smooth: true } } },
      { parallelLineWidth: 3, parallelSmooth: true },
    ],
    [{ vizType: 'scatter', options: { point: { size: 6 } } }, { pointSize: 6 }],
    [
      { vizType: 'line', legend: { mode: 'table', facetedFilter: true } },
      { legend: { displayMode: 'table', showLegend: true, enableFacetedFilter: true } },
    ],
    [
      {
        vizType: 'pie',
        stroke: { width: 2 },
        options: {
          pie: {
            labels: { position: 'outside', fontSize: 12, color: 'white', avoidOverlap: true },
            border: { radius: 4 },
          },
        },
      },
      {
        labelPosition: 'outside',
        labelFontSize: 12,
        labelColor: 'white',
        avoidLabelOverlap: true,
        sliceBorderWidth: 2,
        sliceBorderRadius: 4,
      },
    ],
    [{ vizType: 'donut', options: { pie: { labels: { textStroke: true } } } }, { labelTextStroke: true }],
    [
      {
        vizType: 'funnel',
        orientation: 'vertical',
        options: { funnel: { alignment: 'left', gap: 3, labels: { position: 'inside' } } },
      },
      { funnelOrient: 'vertical', funnelAlign: 'left', funnelGap: 3, funnelLabelPosition: 'inside' },
    ],
    [{ vizType: 'treemap', options: { hierarchy: { leafDepth: 3 } } }, { hierarchyLeafDepth: 3 }],
    [{ vizType: 'boxplot', options: { boxplot: { showMean: true } } }, { boxplotShowMean: true }],
    [
      { vizType: 'streamgraph', fill: { opacity: 0.42 }, options: { stream: { showLabels: true } } },
      { streamShowLabels: true, streamFillOpacity: 42 },
    ],
    [
      { vizType: 'radar', options: { radar: { shape: 'circle', fillArea: true } } },
      { radarShape: 'circle', radarFillArea: true },
    ],
    [{ vizType: 'parallel', orientation: 'vertical' }, { parallelLayout: 'vertical' }],
    [
      { vizType: 'matrix', options: { heatmap: { color: { scheme: 'blues', mode: 'scheme' } } } },
      { heatmapColorScheme: 'blues', color: { mode: 'scheme' } },
    ],
    [
      {
        vizType: 'graph',
        options: { node: { size: 24, showLabels: true }, edge: { arrows: true, length: 80 }, force: { gravity: 0.3 } },
      },
      {
        relationsNodeSize: 24,
        relationsShowNodeLabels: true,
        relationsEdgeArrows: true,
        relationsEdgeLength: 80,
        relationsGravity: 0.3,
      },
    ],
    [
      {
        vizType: 'sankey',
        orientation: 'vertical',
        options: { node: { gap: 8, width: 20 }, edge: { opacity: 0.7 } },
      },
      {
        relationsSankeyNodeGap: 8,
        relationsSankeyNodeWidth: 20,
        relationsSankeyLinkOpacity: 0.7,
        relationsSankeyOrient: 'vertical',
      },
    ],
    [
      { vizType: 'chord', options: { edge: { opacity: 0.7 }, chord: { startAngle: 45 } } },
      { relationsChordLinkOpacity: 0.7, relationsChordStartAngle: 45 },
    ],
    [{ vizType: 'graph', layout: 'circular' }, { relationsLayout: 'circular' }],
  ];
  for (const [spec, expected] of cases) {
    const render = withEnvelope((_, input) => {
      const { options } = input.panel;
      assert.equal(options.options, undefined);
      for (const [key, value] of Object.entries(expected)) {
        assert.deepEqual(options[key], value);
      }
      return {};
    });
    render(null, { ...resource, spec }, context);
  }
});

test('reject incompatible families, duplicate spellings and invalid catalog values before updating', () => {
  const chart = withEnvelope(() => ({ update: () => assert.fail('unexpected update') }))(null, resource, context);
  for (const spec of [
    { vizType: 'line', options: { cartesian: { stacking: 'normal' } } },
    { vizType: 'line', orientation: 'horizontal' },
    { vizType: 'scatter', stacking: 'normal' },
    { vizType: 'stat', options: { stat: { orientation: 'auto' } } },
    { vizType: 'funnel', orientation: 'auto' },
    { vizType: 'sankey', options: { sankey: { orientation: 'vertical' } } },
    { vizType: 'parallel', options: { parallel: { layout: 'vertical' } } },
    { vizType: 'histogram', options: { cartesian: { bucketCount: 3 } } },
    { vizType: 'histogram', options: { histogram: { bucketCount: 0 } } },
    { vizType: 'statusHistory', options: { timeline: { colWidth: 0.5 } } },
    { vizType: 'bar', options: { cartesian: { barWidth: 42 } } },
    { vizType: 'bar', options: { bar: { width: 1.01 } } },
    { vizType: 'gauge', options: { bar: { width: 0.09 } } },
    { vizType: 'line', options: { bar: { width: 0.42 } } },
    { vizType: 'scatter', options: { line: { width: 2 } } },
    { vizType: 'stat', options: { pie: { startAngle: 90 } } },
    { vizType: 'pie', options: { pie: { sort: 'desc' } } },
    { vizType: 'donut', options: { pie: { startAngle: 361 } } },
    { vizType: 'pie', displayLabels: ['name', 'name'] },
    { vizType: 'pie', options: { pie: { border: { width: 1.5 } } } },
    { vizType: 'line', options: { cartesian: { seriesType: 'bar' } } },
    { vizType: 'line', legend: { showLegend: false } },
    { vizType: 'line', legend: { displayMode: 'table' } },
    { vizType: 'line', legend: { mode: 'hidden' } },
    { vizType: 'line', scales: { y: { type: 'log', log: 10 } } },
    { vizType: 'line', axes: { y: { gridShow: true } } },
    { vizType: 'radar', options: { radar: { radarShape: 'circle' } } },
    { vizType: 'graph', options: { relations: { relationsNodeSize: 22 } } },
    { vizType: 'sankey', options: { force: { gravity: 0.2 } } },
    { vizType: 'pie', options: { pie: { labelPosition: 'outside' } } },
    { vizType: 'line', performance: { downsampling: 'yes' } },
    { vizType: 'line', options: { cartesian: { performance: { downsampling: false } } } },
    { vizType: 'bar', performance: { downsampling: false } },
    { vizType: 'line', options: { cartesian: { animation: { enabled: true } } } },
    { vizType: 'pie', options: { pie: { animation: { enabled: true } } } },
    { vizType: 'graph', options: { relations: { relationsLayoutAnimation: true } } },
    { vizType: 'map', options: { map: { layers: [{ type: 'route' }] } } },
    { vizType: 'graph', tooltip: { mode: 'multi' } },
    { vizType: 'flamegraph', options: { hierarchy: { leafDepth: 2 } } },
  ]) {
    assert.throws(() => chart.update(context, { ...resource, spec }), /Unsupported spec/);
  }
});

test('combine line and point styles with panel settings and preserve field defaults', () => {
  const spec = {
    vizType: 'line',
    unit: 'ms',
    performance: { downsampling: false },
    stroke: { width: 3, style: 'dashed' },
    options: {
      point: { size: 6, show: 'always' },
      line: { interpolation: 'smooth' },
    },
  };
  const render = withEnvelope((_, { panel }) => {
    assert.deepEqual(panel.options, {
      seriesType: 'line',
      lineWidth: 3,
      pointSize: 6,
      performance: { showPoints: 'always', downsampling: false },
    });
    assert.deepEqual(panel.fieldConfig, {
      defaults: { unit: 'ms', custom: { lineStyle: { fill: 'dash' }, lineInterpolation: 'smooth' } },
      overrides: [],
    });
    return {};
  });
  render(null, { ...resource, spec }, context);
});

test('use the same color and threshold schemas for defaults and byName overrides', () => {
  const thresholds = {
    mode: 'absolute',
    steps: [
      { value: null, color: 'green' },
      { value: 40, color: 'red' },
    ],
  };
  const override = (id, value) => ({ matcher: { id: 'byName', options: 'Search' }, properties: [{ id, value }] });
  const fieldConfig = {
    defaults: { color: { mode: 'thresholds' }, thresholds },
    overrides: [
      override('color', { mode: 'fixed', fixedColor: '#abc' }),
      override('thresholds', { ...thresholds, mode: 'percentage' }),
    ],
  };
  const render = withEnvelope((_, { panel }) => {
    assert.deepEqual(panel.fieldConfig, fieldConfig);
    return { update: () => assert.fail('unexpected update') };
  });
  const input = (config) => ({ ...resource, spec: { vizType: 'bar', ...config } });
  const chart = render(null, input(fromGrafanaFieldConfig(fieldConfig)), context);
  for (const [key, value] of [
    ['color', { mode: 'unknown' }],
    ['color', { mode: 'fixed', fixedColor: 42 }],
    ['thresholds', { ...thresholds, mode: 'relative' }],
    ['thresholds', { mode: 'absolute', steps: [{ value: 1 }] }],
    ['thresholds', { mode: 'absolute', steps: [{ value: '10', color: 'red' }] }],
  ]) {
    assert.throws(() => chart.update(context, input({ [key]: value })), TypeError);
    assert.throws(() => chart.update(context, input({ overrides: [{ field: 'Search', [key]: value }] })), TypeError);
  }
});

test('allow literal display names only on matched fields', () => {
  const named = (value) => ({
    overrides: [{ matcher: { id: 'byName', options: 'p95' }, properties: [{ id: 'displayName', value }] }],
  });
  const input = (fields) => ({ ...resource, spec: { vizType: 'line', ...fields } });
  const expected = named('95th percentile');
  const render = withEnvelope((_, { panel }) => {
    assert.deepEqual(panel.fieldConfig, { defaults: {}, ...expected });
    return { update: () => assert.fail('unexpected update') };
  });
  const chart = render(null, input({ overrides: [{ field: 'p95', displayName: '95th percentile' }] }), context);
  for (const config of [
    { displayName: 'Global' },
    ...[95, null].map((displayName) => ({ overrides: [{ field: 'p95', displayName }] })),
  ]) {
    assert.throws(() => chart.update(context, input(config)), TypeError);
  }
});

test('standard mappings, per-field ranges and missing values work as defaults or overrides', () => {
  const result = { text: 'Offline', color: 'red' };
  const mappings = [
    { type: 'value', options: { 0: result } },
    { type: 'range', options: { from: null, to: 0, result } },
    { type: 'regex', options: { pattern: '^down$', result } },
    { type: 'special', options: { match: 'null', result } },
  ];
  const configs = (values) => [values, { overrides: [{ field: 'Search', ...values }] }];
  const input = (fields, vizType = 'stat') => ({ ...resource, spec: { vizType, ...fields } });
  for (const fieldConfig of configs({ domain: { infer: 'perField' }, noValue: 'N/A', mappings })) {
    const render = withEnvelope((_, { panel }) => {
      assert.deepEqual(fromGrafanaFieldConfig(panel.fieldConfig), fieldConfig);
      return { update: () => assert.fail('unexpected update') };
    });
    const chart = render(null, input(fieldConfig), context);
    for (const type of ['graph', 'sankey', 'chord']) {
      assert.throws(() => chart.update(context, input(fieldConfig, type)), /noValue/);
    }
    for (const invalid of [
      { fieldMinMax: true },
      { min: 0 },
      { max: 100 },
      { domain: {} },
      { domain: { infer: 'field' } },
      { domain: { min: '0' } },
      { domain: { max: null } },
      { domain: { scope: 'shared' } },
      { noValue: false },
      { mappings: {} },
      { mappings: [{ type: 'value', options: { 0: 'Offline' } }] },
      { mappings: [{ type: 'range', options: { from: 1, result } }] },
      { mappings: [{ type: 'regex', options: { pattern: 1, result } }] },
      { mappings: [{ type: 'special', options: { match: 'unknown', result } }] },
    ]) {
      for (const config of configs(invalid)) {
        assert.throws(() => chart.update(context, input(config)), TypeError);
      }
    }
  }
});

test('resolve axes, scales and whole-chart visibility alongside field overrides', () => {
  const render = withEnvelope((_, { panel }) => panel);
  const resolve = (spec) => render(null, { ...resource, spec }, context);
  const visibility = (value) => ({
    overrides: [{ matcher: { id: 'byName', options: 'Search' }, properties: [{ id: 'custom.hideFrom', value }] }],
  });
  const fieldConfig = { defaults: { unit: 'ms' }, ...visibility({ legend: true }) };
  const spec = {
    vizType: 'line',
    unit: 'ms',
    overrides: [{ field: 'Search', visibility: { legend: false } }],
    axes: { x: { tickRotation: 30, tickSpacing: 100 }, y: { placement: 'right', label: 'Latency' } },
    scales: { y: { type: 'log', base: 10 } },
    legend: { mode: 'none' },
    tooltip: { mode: 'none' },
  };
  const before = structuredClone(spec);
  const panel = resolve(spec);
  assert.deepEqual(panel.options, {
    seriesType: 'line',
    xTickRotate: 30,
    xTickLabelSpacing: 100,
    legend: { displayMode: 'list', showLegend: false },
    tooltip: spec.tooltip,
  });
  assert.deepEqual(panel.fieldConfig, {
    overrides: fieldConfig.overrides,
    defaults: {
      unit: 'ms',
      custom: { axisPlacement: 'right', axisLabel: 'Latency', scaleDistribution: { type: 'log', log: 10 } },
    },
  });
  assert.deepEqual(spec, before);
  for (const value of [{}, { legend: 1 }, { other: true }]) {
    assert.throws(() => resolve({ vizType: 'line', overrides: [{ field: 'Search', visibility: value }] }), TypeError);
  }
  assert.throws(() => resolve({ vizType: 'stat', overrides: spec.overrides }), /visibility/);
  assert.throws(() => resolve({ vizType: 'line', visibility: { viz: true } }), TypeError);
  for (const settings of [
    { options: { cartesian: { xTickRotate: 10 } } },
    { options: { axes: spec.axes } },
    { options: { scales: spec.scales } },
    { scales: { y: { base: 2 } } },
    { scales: { y: { type: 'log', base: 3 } } },
    { axes: { y: { placement: 'top' } } },
  ]) {
    assert.throws(() => resolve({ vizType: 'line', ...settings }), TypeError);
  }
  assert.throws(() => resolve({ vizType: 'histogram', scales: { y: { type: 'log' } } }), TypeError);
  const heatmap = resolve({
    vizType: 'heatmap',
    axes: { y: { reverse: true } },
    scales: { y: { type: 'log', base: 2 }, color: { placement: 'none' } },
  });
  assert.deepEqual(heatmap.options.rowsFrame, { yBucketScale: { type: 'log', log: 2 } });
  assert.deepEqual(heatmap.options.yAxis, { reverse: true });
  assert.deepEqual(heatmap.options.heatmapColorScale, { placement: 'none' });
});

test('keep guides with thresholds and round-trip the supported Grafana subset', () => {
  const render = withEnvelope((_, { panel }) => panel);
  const resolve = (spec) => render(null, { ...resource, spec }, context);
  const fields = {
    unit: 'ms',
    thresholds: {
      mode: 'absolute',
      steps: [
        { value: null, color: 'green' },
        { value: 200, color: 'red' },
      ],
      show: 'line+area',
    },
    overrides: [
      {
        field: 'Search',
        displayName: 'Search latency',
        thresholds: { show: 'dashed' },
        visibility: { legend: false, tooltip: true },
      },
    ],
  };
  const before = structuredClone(fields);
  const panel = resolve({ vizType: 'line', ...fields });
  assert.deepEqual(panel.fieldConfig.defaults.custom, { thresholdsStyle: { mode: 'line+area' } });
  assert.deepEqual(panel.fieldConfig.defaults.thresholds, { mode: 'absolute', steps: fields.thresholds.steps });
  assert.deepEqual(panel.fieldConfig.overrides[0].properties, [
    { id: 'displayName', value: 'Search latency' },
    { id: 'custom.thresholdsStyle.mode', value: 'dashed' },
    { id: 'custom.hideFrom', value: { legend: true, tooltip: false } },
  ]);
  assert.deepEqual(fromGrafanaFieldConfig(panel.fieldConfig), before);
  assert.deepEqual(fields, before);
  const styled = resolve({ vizType: 'line', ...fields, axes: { y: { placement: 'right' } } });
  assert.equal(styled.fieldConfig.defaults.custom.thresholdsStyle.mode, 'line+area');
  assert.equal(styled.fieldConfig.defaults.custom.axisPlacement, 'right');
  for (const spec of [
    { vizType: 'stat', ...fields },
    { vizType: 'line', thresholds: { show: 'invalid' } },
    { vizType: 'line', thresholds: { show: 'line', mode: 'absolute' } },
    { vizType: 'line', fieldConfig: {} },
    { vizType: 'line', unit: 'ms', fieldConfig: {} },
    { vizType: 'line', overrides: [{ field: 'Search' }] },
  ]) {
    assert.throws(() => resolve(spec), TypeError);
  }
  for (const config of [
    { defaults: { custom: { lineWidth: 2 } } },
    { overrides: [{ matcher: { id: 'byRegexp', options: '.*' }, properties: [] }] },
    { defaults: { displayName: 'Global' } },
    {
      overrides: [
        {
          matcher: { id: 'byName', options: 'Search' },
          properties: [
            { id: 'unit', value: 'ms' },
            { id: 'unit', value: 's' },
          ],
        },
      ],
    },
  ]) {
    assert.throws(() => fromGrafanaFieldConfig(config), TypeError);
  }
});

test('translate normalized fractions only at percentage-valued panel paths', () => {
  const render = withEnvelope((_, { panel }) => panel);
  const resolve = (vizType, options) => render(null, { ...resource, spec: { vizType, options } }, context).options;
  const cases = [
    ['bar', { bar: { width: 0.29, groupWidth: 0.7 } }, { barWidth: 29, groupWidth: 0.7 }],
    [
      'pie',
      { pie: { innerRadius: 0.4, outerRadius: 1, centerX: 0.55, centerY: 0.5 } },
      { innerRadius: 40, outerRadius: 100, centerX: 55, centerY: 50 },
    ],
    [
      'funnel',
      { funnel: { minSize: 0.1, maxSize: 0.9, gap: 5 } },
      { funnelMinSize: 10, funnelMaxSize: 90, funnelGap: 5 },
    ],
    ['streamgraph', { stream: { boundaryGap: 0.4 } }, { streamBoundaryGap: 40 }],
    ['map', { map: { view: Object.freeze({ id: 'fit', padding: 0.05 }) } }, { view: { id: 'fit', padding: 5 } }],
  ];
  for (const [type, options, expected] of cases) {
    const native = resolve(type, options);
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(native[key], value);
    }
  }
  for (const [type, options] of [
    ['line', { line: { fillOpacity: 80 } }],
    ['parallel', { line: { opacity: -0.1 } }],
    ['pie', { pie: { innerRadius: 40 } }],
    ['streamgraph', { stream: { boundaryGap: 0.41 } }],
    ['map', { map: { view: { id: 'fit', padding: 5 } } }],
    ['bar', { bar: { width: 0 } }],
  ]) {
    assert.throws(() => resolve(type, options), TypeError);
  }
});

test('percentage thresholds use fractions in defaults and overrides, including Grafana imports', () => {
  const render = withEnvelope((_, { panel }) => panel);
  const fields = (value) => {
    const thresholds = {
      mode: 'percentage',
      steps: [
        { value: null, color: 'green' },
        { value, color: 'red' },
      ],
    };
    return { thresholds, overrides: [{ field: 'Search', thresholds }] };
  };
  const resolve = (value) => render(null, { ...resource, spec: { vizType: 'line', ...fields(value) } }, context);
  const { fieldConfig } = resolve(0.8);
  assert.deepEqual(fieldConfig.defaults.thresholds, fields(80).thresholds);
  assert.deepEqual(fieldConfig.overrides[0].properties[0].value, fields(80).thresholds);
  assert.deepEqual(fromGrafanaFieldConfig(fieldConfig), fields(0.8));
  for (const value of [80, -0.1, 1.1]) {
    assert.throws(() => resolve(value), TypeError);
  }
});

test('map explicit field bounds and inference independently without changing scale settings', () => {
  const resolve = (spec) =>
    withEnvelope((_, { panel }) => panel)(null, { ...resource, spec: { vizType: 'line', ...spec } }, context);
  const fields = {
    domain: { min: 0, infer: 'perField' },
    overrides: [
      { field: 'Search', domain: { max: 500, infer: 'shared' } },
      { field: 'Checkout', domain: { min: -10 } },
    ],
  };
  const before = structuredClone(fields);
  const { fieldConfig } = resolve(fields);
  assert.deepEqual(fieldConfig, {
    defaults: { min: 0, fieldMinMax: true },
    overrides: [
      {
        matcher: { id: 'byName', options: 'Search' },
        properties: [
          { id: 'max', value: 500 },
          { id: 'fieldMinMax', value: false },
        ],
      },
      { matcher: { id: 'byName', options: 'Checkout' }, properties: [{ id: 'min', value: -10 }] },
    ],
  });
  assert.deepEqual(fromGrafanaFieldConfig(fieldConfig), before);
  assert.deepEqual(fields, before);
  assert.deepEqual(resolve({ domain: { min: 0, max: 100 }, scales: { y: { softMax: 90 } } }).fieldConfig.defaults, {
    min: 0,
    max: 100,
    custom: { axisSoftMax: 90 },
  });
  assert.deepEqual(fromGrafanaFieldConfig({ defaults: { fieldMinMax: false } }), { domain: { infer: 'shared' } });
  assert.throws(() => fromGrafanaFieldConfig({ defaults: { fieldMinMax: 'false' } }), TypeError);
  assert.throws(() => fromGrafanaFieldConfig({ defaults: { domain: { min: 0 } } }), TypeError);
});

test('restrict color settings to compatible modes and visualizations', () => {
  const render = withEnvelope(() => ({}));
  const draw = (color, vizType = 'line') =>
    render(null, { ...resource, spec: { vizType, color, overrides: [{ field: 'B', color }] } }, context);
  for (const mode of [
    'palette-categorical-next',
    'palette-categorical-next-2',
    'palette-categorical-next-3',
    'palette-colorblind',
  ]) {
    draw({ mode, assignment: 'seriesName' });
    assert.throws(() => draw({ mode, reverse: true }), TypeError);
  }
  for (const name of ['viridis', 'magma', 'plasma', 'inferno', 'cividis']) {
    draw({ mode: 'continuous-' + name, reverse: true });
  }
  const gradient = { mode: 'gradient', gradientColorTo: 'blue' };
  draw(gradient, 'pie');
  draw(gradient, 'donut');
  assert.throws(() => draw(gradient), TypeError);
  assert.throws(() => draw({ mode: 'fixed', assignment: 'value' }), TypeError);
});

test('reuse hidden calculators across updates without mutating the palette or saved settings', () => {
  const colors = Object.freeze(['a', 'b', 'c']);
  const base = { getColors: () => colors, getCalculator: () => (_, percent) => percent };
  const modes = new Map([
    ['continuous-viridis', base],
    ['palette-colorblind', base],
  ]);
  const resolve = createColorResolver(
    { getIfExists: (id) => modes.get(id), register: (item) => modes.set(item.id, item) },
    (palette, name) => palette[name.length % palette.length]
  );
  const color = Object.freeze({ mode: 'continuous-viridis', reverse: true });
  const spec = {
    vizType: 'line',
    color,
    overrides: [{ field: 'B', color: { mode: 'palette-colorblind', assignment: 'seriesName' } }],
  };
  function check({ panel }) {
    const { defaults, overrides } = panel.fieldConfig;
    const ramp = modes.get(defaults.color.mode);
    assert.deepEqual(ramp.getColors(), ['c', 'b', 'a']);
    assert.equal(ramp.getCalculator()(0, 0.25), 0.75);
    const palette = modes.get(overrides[0].properties[0].value.mode);
    assert.equal(palette.getCalculator({ name: 'B' })(), 'b');
    assert.equal(palette.excludeFromPicker, true);
  }
  const render = withEnvelope(
    (_, contract) => {
      check(contract);
      return { update: check };
    },
    undefined,
    resolve
  );
  render(null, { ...resource, spec }, context).update(context);
  assert.equal(modes.size, 4);
  assert.equal(spec.color.mode, 'continuous-viridis');
  assert.equal(spec.overrides[0].color.mode, 'palette-colorblind');
});

test('lower shared paint independently from geometry and preserve sparse field overrides', () => {
  const render = withEnvelope((_, { panel }) => panel);
  const resolve = (spec) => render(null, { ...resource, spec }, context);
  const overrides = [{ field: 'Search', fill: { opacity: 0 }, stroke: { width: 0, style: 'dotted' } }];
  const line = resolve({ vizType: 'line', fill: { opacity: 0.125 }, stroke: { width: 3, opacity: 0.4 }, overrides });
  assert.equal(line.options.fillOpacity, 12.5);
  assert.equal(line.options.lineWidth, 3);
  assert.deepEqual(line.options.rendererPaint, [{ opacity: 0.4 }]);
  assert.deepEqual(Object.fromEntries(line.fieldConfig.overrides[0].properties.map(({ id, value }) => [id, value])), {
    'custom.fillOpacity': 0,
    'custom.lineWidth': 0,
    'custom.lineStyle': { fill: 'dot' },
  });
  const bar = resolve({
    vizType: 'bar',
    fill: { opacity: 0 },
    stroke: { width: 2 },
    options: { bar: { width: 0.29 } },
  });
  assert.equal(bar.options.barFillOpacity, 0);
  assert.equal(bar.options.lineWidth, 2);
  assert.equal(bar.options.barWidth, 29);
  for (const vizType of ['stateTimeline', 'statusHistory']) {
    assert.deepEqual(resolve({ vizType, fill: { opacity: 0.25 }, stroke: { width: 0 } }).fieldConfig.defaults.custom, {
      fillOpacity: 25,
      lineWidth: 0,
    });
  }
  assert.equal(resolve({ vizType: 'parallel', stroke: { opacity: 1 } }).options.parallelLineOpacity, 100);
  for (const spec of [
    { vizType: 'bar', options: { bar: { borderWidth: 2 } } },
    { vizType: 'line', stroke: { width: -1 } },
    { vizType: 'pie', stroke: { width: 1.5 } },
    { vizType: 'graph', stroke: { opacity: 2 } },
    { vizType: 'line', overrides: [{ field: 'A', fill: { opacity: -1 } }] },
    { vizType: 'histogram', stroke: { style: 'dotted' } },
    { vizType: 'parallel', fill: { opacity: 1 } },
    { vizType: 'stat', stroke: { width: 1 } },
  ]) {
    assert.throws(() => resolve(spec), TypeError);
  }
});

test('resolve shared paint and named overrides for additional item charts', () => {
  const render = withEnvelope((_, { panel }) => panel);
  for (const vizType of ['boxplot', 'scatter', 'effectScatter', 'bubble', 'candlestick', 'funnel', 'sankey', 'chord']) {
    const spec = {
      vizType,
      fill: { opacity: 0 },
      stroke: { width: 2, style: 'solid' },
      overrides: [{ field: 'A', fill: { opacity: 0.5 } }],
    };
    const panel = render(null, { ...resource, spec }, context);
    assert.deepEqual(panel.options.rendererPaint, [
      { fill: 0, width: 2, style: 'solid' },
      { field: 'A', fill: 0.5 },
    ]);
    assert.equal(render(null, { ...resource, spec: { vizType } }, context).options.rendererPaint, undefined);
  }
});
