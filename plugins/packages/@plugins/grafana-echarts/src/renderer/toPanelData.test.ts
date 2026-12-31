import fs from 'fs';
import path from 'path';
import { type DataFrameJSON, DataFrameType, DataTopic, FieldType } from '@grafana/data';
import { FIXTURES_DIR, fixtureSpec } from 'test/rendererFixtures';
import { ADAPTERS } from './adapters';
import { parseSpec } from './parseSpec';
import { runSystemTransformations, toSpecData } from './toPanelData';
import { preparePanel } from './toPanelProps';
import { type VizSpec } from './vizSpec';

const parse = (input: unknown): VizSpec => {
  const result = parseSpec(input);
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.spec;
};

const frame = (refId: string | undefined, name: string, dataTopic?: DataTopic): DataFrameJSON => ({
  schema: { refId, name, meta: dataTopic ? { dataTopic } : undefined, fields: [{ name: 'v', type: FieldType.number }] },
  data: { values: [[1]] },
});

const spec = (results: VizSpec['data']['results'], targetRefIds: string[]): VizSpec => ({
  ...parse(fixtureSpec('smoke-timeseries')),
  panel: { ...parse(fixtureSpec('smoke-timeseries')).panel, targetRefIds },
  data: { range: { from: 1000, to: 2000 }, capturedAt: 2000, results },
});

const cartesian = ADAPTERS['grafana-echartscartesian-panel'];

describe('toSpecData', () => {
  // contract-rule: spec.11
  it('gives the frames of all results in the order of the targets, and each frame keeps its refId', () => {
    const data = toSpecData(
      spec({ B: { frames: [frame(undefined, 'b')] }, A: { frames: [frame('A', 'a1'), frame('A', 'a2')] } }, ['A', 'B']),
      cartesian
    );
    expect(data.series.map((f) => [f.refId, f.name])).toEqual([
      ['A', 'a1'],
      ['A', 'a2'],
      ['B', 'b'],
    ]);
  });

  // contract-rule: spec.12
  it('gives an annotation frame to annotations, not to series', () => {
    const data = toSpecData(
      spec({ A: { frames: [frame('A', 's'), frame('A', 'n', DataTopic.Annotations)] } }, ['A']),
      cartesian
    );
    expect(data.series.map((f) => f.name)).toEqual(['s']);
    expect(data.annotations.map((f) => f.name)).toEqual(['n']);
  });

  // contract-rule: renderer.12
  it('removes the data links and actions that a data source puts in the field config, in series and annotations', () => {
    const withCallOuts = (name: string, dataTopic?: DataTopic): DataFrameJSON => {
      const json = frame('A', name, dataTopic);
      json.schema!.fields[0].config = {
        unit: 'short',
        links: [{ title: 't', url: 'https://evil.example/x' }],
        actions: [{ title: 'a' }],
      } as never;
      return json;
    };
    const data = toSpecData(
      spec({ A: { frames: [withCallOuts('s'), withCallOuts('n', DataTopic.Annotations)] } }, ['A']),
      cartesian
    );
    for (const field of [...data.series, ...data.annotations].flatMap((f) => f.fields)) {
      expect(field.config).toEqual({ unit: 'short' });
    }
  });

  // contract-rule: renderer.7
  it('removes the avatars of the annotations, which the tooltip loads from the network', () => {
    const withAvatar = (name: string, dataTopic?: DataTopic): DataFrameJSON => {
      const json = frame('A', name, dataTopic);
      json.schema!.fields.push({ name: 'avatarUrl', type: FieldType.string });
      json.data!.values.push(['https://avatar.example/1']);
      return json;
    };
    const data = toSpecData(
      spec({ A: { frames: [withAvatar('s'), withAvatar('n', DataTopic.Annotations)] } }, ['A']),
      cartesian
    );
    expect(data.annotations[0].fields.map(({ name }) => name)).toEqual(['v']);
    expect(data.series[0].fields.map(({ name }) => name)).toEqual(['v', 'avatarUrl']);
  });

  it('keeps the frames of a result that has an error', () => {
    const data = toSpecData(
      spec({ A: { frames: [frame('A', 'a')] }, B: { frames: [frame('B', 'b')], error: 'x' } }, ['A', 'B']),
      cartesian
    );
    expect(data.series.map((f) => f.name)).toEqual(['a', 'b']);
  });

  it('gives data.range as an absolute time range', () => {
    const { timeRange } = toSpecData(spec({ A: { frames: [] } }, ['A']), cartesian);
    expect([timeRange.from.valueOf(), timeRange.to.valueOf(), timeRange.raw.from.valueOf()]).toEqual([
      1000, 2000, 1000,
    ]);
  });

  // contract-rule: spec.13
  it('keeps hostile label values as strings', () => {
    const data = toSpecData(parse(fixtureSpec('hostile-label')), cartesian);
    const labels = data.series.flatMap((f) => f.fields.flatMap((field) => Object.values(field.labels ?? {})));
    expect(labels).toContain('<img src=x onerror=alert(1)>');
  });

  it('runs the relations transformations: legacy node graph frames become wide frames', () => {
    const data = toSpecData(parse(fixtureSpec('smoke-nodeGraph')), ADAPTERS['grafana-relations-panel']);
    expect(data.series.map((f) => [f.meta?.type, f.fields.map((field) => field.name)])).toEqual([
      ['graph-nodes-wide', ['api', 'db', 'cache']],
      ['graph-edges-wide', ['e1', 'e2']],
    ]);
  });
});

describe('runSystemTransformations', () => {
  it('gives the frames unchanged with no transformations', () => {
    const series = [{ fields: [], length: 0 }];
    expect(runSystemTransformations(cartesian, series)).toBe(series);
  });

  it('throws for a transformer id, which needs the transformer registry of Grafana', () => {
    const entry = { ...cartesian, systemTransformations: () => [{ id: 'merge', options: {} }] };
    expect(() => runSystemTransformations(entry, [])).toThrow('merge');
  });
});

const heatmap = ADAPTERS['grafana-echartsheatmap-panel'];
const fixtureRows = (set: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, set, 'rows.json'), 'utf8'));
/** The counts of the first frame that the heatmap panel receives, by the `le` label. */
const bucketCounts = (input: VizSpec) => {
  const [, ...counts] = preparePanel(input, heatmap).props.data.series[0].fields;
  return Object.fromEntries(counts.map((field) => [field.labels?.le, field.values]));
};

// contract-rule: fixtures.53
it('gives the cell counts of rows.json for the prometheus-heatmap-buckets set', () => {
  const set = 'prometheus-heatmap-buckets';
  const input = parse(fixtureSpec(set));
  expect(bucketCounts(input)).toEqual(fixtureRows(set));
  expect(preparePanel(input, heatmap).props.options).toMatchObject({
    filterValues: { le: 1e-9 },
    yAxis: { unit: 's' },
  });
  // The unit of the cells does not set the unit of the y axis.
  input.panel.fieldConfig.defaults.unit = 'reqps';
  expect(preparePanel(input, heatmap).props.options.yAxis?.unit).toBe('s');
});

// contract-rule: fixtures.54
// contract-rule: renderer.119
it.each(['prometheus-heatmap-buckets-no-format', 'pick-histogram-buckets-time-series', 'pick-histogram-buckets-type'])(
  'gives the cell counts of the no-format rows.json for the %s set',
  (set) => {
    expect(bucketCounts(parse(fixtureSpec(set)))).toEqual(fixtureRows('prometheus-heatmap-buckets-no-format'));
  }
);

// contract-rule: fixtures.55
// contract-rule: renderer.119
it('converts no target with no format when the result of one target is not one classic histogram', () => {
  const input = parse(fixtureSpec('pick-histogram-buckets-mixed-type'));
  const frames = Object.values(input.data.results).flatMap((result) => result.frames ?? []);
  const series = preparePanel(input, heatmap).props.data.series;
  expect(series.map((frame) => frame.fields[1].values)).toEqual(frames.map((frame) => frame.data?.values[1]));
});

// contract-rule: renderer.119
it('does not convert a target with a format that is not heatmap', () => {
  const input = fixtureSpec('prometheus-heatmap-buckets-no-format');
  input.panel = { ...(input.panel as object), targets: [{ refId: 'A', format: 'time_series' }, { refId: 'B' }] };
  // `B` has no format and the same frames, so the Renderer converts `B` only.
  const { results } = input.data as { results: Record<string, unknown> };
  results.B = results.A;
  const series = preparePanel(parse(input), heatmap).props.data.series;
  expect(series.map((frame) => [frame.refId, frame.meta?.type])).toEqual([
    ['A', DataFrameType.TimeSeriesMulti],
    ['A', DataFrameType.TimeSeriesMulti],
    ['A', DataFrameType.TimeSeriesMulti],
    ['B', DataFrameType.HeatmapRows],
  ]);
});

// contract-rule: renderer.119
it('converts a target with no format next to a result with no target, which does not change', () => {
  const input = parse(fixtureSpec('prometheus-heatmap-buckets-no-format'));
  input.data.results.X = { frames: [frame(undefined, 'extra')] };
  const series = preparePanel(input, heatmap).props.data.series;
  expect(series.map((f) => [f.refId, f.meta?.type])).toEqual([
    ['A', DataFrameType.HeatmapRows],
    ['X', undefined],
  ]);
  expect(series[1].fields.map((field) => field.values)).toEqual([[1]]);
});

// contract-rule: renderer.119
it('finds the target of a frame by the key of its result, not by the refId of the frame', () => {
  const input = fixtureSpec('prometheus-heatmap-buckets-no-format');
  input.panel = { ...(input.panel as object), targets: [{ refId: 'A' }, { refId: 'B' }] };
  const parsed = parse(input);
  // The result of the target `B` is not a classic histogram, so `A` keeps its frames.
  parsed.data.results.B = { frames: [frame('other', 'b')] };
  const types = () => preparePanel(parsed, heatmap).props.data.series.map((f) => f.meta?.type);
  expect(types()).toEqual([...Array(3).fill(DataFrameType.TimeSeriesMulti), undefined]);
  // A target with no frames, or with only annotation frames, does not count.
  parsed.data.results.B = { frames: [frame('B', 'n', DataTopic.Annotations)] };
  expect(types()).toEqual([DataFrameType.HeatmapRows]);
});

// contract-rule: renderer.118
it.each([
  ['a_seconds_bucket + b_seconds_bucket', 's'],
  ['rate(a_bytes_bucket{s3_bucket="x"}[1m])', 'bytes'],
  ['a_seconds_bucket + b_bytes_bucket', undefined],
  ['a_seconds_bucket + b_bucket', undefined],
])('infers the y-axis unit from all bucket metrics of the query %s: %s', (expr, unit) => {
  const input = parse(fixtureSpec('prometheus-heatmap-buckets-no-format'));
  for (const { schema } of input.data.results.A.frames) {
    schema!.meta = { ...schema!.meta, executedQueryString: `Expr: ${expr}\nStep: 15s` };
    delete schema!.fields[1].labels?.__name__;
  }
  const yAxisUnit = () => preparePanel(input, heatmap).props.options.yAxis?.unit;
  expect(yAxisUnit() || undefined).toBe(unit);
  input.panel.options = { ...input.panel.options, yAxis: { unit: 'ms' } };
  expect(yAxisUnit()).toBe('ms');
});

// contract-rule: renderer.116
// contract-rule: renderer.117
// contract-rule: renderer.118
it('subtracts classic histogram buckets by timestamp only for the heatmap', () => {
  const bucket = (le: string, times: number[], counts: number[]): DataFrameJSON => ({
    schema: {
      refId: 'A',
      meta: { type: DataFrameType.TimeSeriesMulti },
      fields: [
        { name: 'Time', type: FieldType.time },
        {
          name: 'duration_seconds_bucket',
          type: FieldType.number,
          labels: { __name__: 'duration_seconds_bucket', le },
        },
      ],
    },
    data: { values: [times, counts] },
  });
  const input = spec(
    {
      A: {
        frames: [
          bucket('+Inf', [1000, 2000, 3000], [20, 20, 20]),
          bucket('0.1', [1000, 2000, 3000], [20, 3, 7]),
          bucket('1', [1000, 2000], [20, 12]),
        ],
      },
    },
    ['A']
  );
  // The ECharts adapter of the heatmap converts the frames in its `prepare` step (`prepareECharts`).
  const seriesOf = (adapter: typeof heatmap) => preparePanel(input, adapter).props.data.series;
  input.panel = parse({ ...input, panel: { ...input.panel, targets: [{ refId: 'A', format: 'heatmap' }] } }).panel;
  input.panel.options = {};
  expect(preparePanel(input, heatmap).props.options).toMatchObject({
    filterValues: { le: 1e-9 },
    yAxis: { unit: 's' },
  });
  input.panel.options = { yAxis: { unit: 'ms' } };
  expect(preparePanel(input, heatmap).props.options.yAxis?.unit).toBe('ms');
  const rows = seriesOf(heatmap);
  expect(rows.map((frame) => frame.fields.map((field) => field.values))).toEqual([
    [
      [1000, 2000, 3000],
      [20, 3, 7],
      [0, 9, null],
      [0, 8, null],
    ],
  ]);
  expect(seriesOf(cartesian)).toHaveLength(3);
});
