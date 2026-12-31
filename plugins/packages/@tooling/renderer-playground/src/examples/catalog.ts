import { flameGraphColumns } from './flamegraph.ts';
import { indicators } from './indicators.ts';
import { workloads } from './performance.ts';
import { profiles, type Recording } from './profiles.ts';
import { studies } from './studies.ts';
import { treemaps } from './treemaps.ts';

export interface Example {
  options?: Record<string, unknown>;
  defaults?: Record<string, unknown>;
  seriesTypes?: Record<string, 'bar' | 'line' | 'scatter'>;
  overlay?: (fields: Column[]) => Column[];
  colors?: Record<string, string>;
  nodes?: Column[];
  startHour?: number;
  columns?: (from: number, to: number) => Column[];
  /** Gets `recording`. Call it before `snapshot`. */
  load?: () => Promise<void>;
  recording?: Recording;
  group: string;
  label: string;
  description: string;
  context?: { text: string; source: string; href: string; simulated?: boolean };
  kind: keyof typeof panels;
  workload?: keyof typeof workloads;
  unit?: string;
  names?: string[];
}
type Values = Array<number | string | null>;
export type Column = {
  name: string;
  type: string;
  config: { unit?: string; min?: number; max?: number };
  values: Values;
};
const readinessDefaults = {
  mappings: [{ type: 'value', options: { Ready: { color: 'green' }, Draining: { color: 'orange' } } }],
};

export const cases: Example[] = [
  {
    group: 'Line',
    label: 'Service traffic',
    description: 'Requests per second by service',
    kind: 'line',
    unit: 'reqps',
    names: ['Search', 'Catalog', 'Checkout'],
  },
  {
    group: 'Line',
    label: 'Latency spike',
    description: 'Response time percentiles',
    kind: 'line',
    unit: 'ms',
    names: ['p50', 'p95', 'p99'],
  },
  {
    group: 'Line',
    label: 'CPU saturation',
    description: 'Utilization across four workers',
    kind: 'line',
    unit: 'percent',
    names: ['Worker 01', 'Worker 02', 'Worker 03', 'Worker 04'],
  },
  {
    group: 'Line',
    label: 'Missing samples',
    description: 'Temperature readings with gaps',
    kind: 'line',
    unit: 'celsius',
    names: ['North', 'South'],
  },
  { group: 'Line', label: 'Empty result', description: 'No series returned', kind: 'line' },
  { group: 'Bar', label: 'Regional orders', description: 'Web and mobile sales by region', kind: 'bar' },
  {
    group: 'Scatter',
    label: 'Request latency',
    description: 'API and Edge response times',
    kind: 'scatter',
    unit: 'ms',
    names: ['API', 'Edge'],
  },
  {
    group: 'Effect scatter',
    label: 'Events',
    description: 'Event values over time',
    kind: 'effectScatter',
    names: ['Events'],
  },
  {
    group: 'Histogram',
    label: 'Duration',
    description: 'Distribution of request durations',
    kind: 'histogram',
    unit: 'ms',
  },
  { group: 'Candlestick', label: 'OHLC prices', description: 'Open, high, low and close prices', kind: 'candlestick' },
  {
    group: 'Box plot',
    label: 'Latency distribution',
    description: 'Latency spread by service',
    kind: 'boxplot',
    unit: 'ms',
  },
  { group: 'Pie', label: 'Orders by channel', description: 'Share of web, mobile and store orders', kind: 'pie' },
  { group: 'Donut', label: 'Orders by channel', description: 'Compare channel shares in a ring', kind: 'donut' },
  { group: 'Funnel', label: 'Conversion stages', description: 'From first visit to completed order', kind: 'funnel' },
  ...treemaps,
  {
    group: 'Sunburst',
    label: 'Regional traffic',
    description: 'Explore regions and cities in rings',
    kind: 'sunburst',
  },
  {
    group: 'Flame graph',
    label: 'CPU samples',
    description: 'Go CPU profile from Grafana TestData',
    kind: 'flamegraph',
    context: {
      text: 'Explore 1,101 stack frames from Grafana TestData. Wider frames account for more CPU time. Select a frame to zoom into its callers and callees.',
      source: 'Grafana TestData · flameGraphData',
      href: 'https://github.com/grafana/grafana/blob/e753787496b7/public/app/plugins/datasource/grafana-testdata-datasource/testData/flameGraphResponse.ts',
    },
    options: { flameGraphSymbolLabel: 'name', legend: { showLegend: false } },
    columns: flameGraphColumns,
  },
  {
    group: 'Radar',
    label: 'Service scores',
    description: 'Compare speed, quality, efficiency and reach',
    kind: 'radar',
  },
  {
    group: 'Parallel coordinates',
    label: 'Service scores',
    description: 'Trace each service across four metrics',
    kind: 'parallel',
  },
  {
    group: 'Node graph',
    label: 'Dependencies',
    description: 'Connections between clients and services',
    kind: 'graph',
  },
  { group: 'Sankey', label: 'Traffic flows', description: 'Follow requests from clients to backends', kind: 'sankey' },
  { group: 'Chord', label: 'Traffic flows', description: 'Compare connections around a circle', kind: 'chord' },
  {
    group: 'Heatmap',
    label: 'Latency buckets',
    description: 'Request counts by duration and time',
    kind: 'heatmap',
    names: ['10', '20', '30', '40', '50'],
  },
  {
    group: 'Mixed',
    label: 'Latency heatmap with request volume',
    description: 'The line shows the total request count across all latency buckets at each time.',
    kind: 'heatmap',
    names: ['10', '20', '30', '40', '50'],
    seriesTypes: { Requests: 'line' },
    colors: { Requests: 'purple' },
    overlay: ([time, ...buckets]) => [
      time,
      {
        name: 'Requests',
        type: 'number',
        config: {},
        values: time.values.map((_, i) => buckets.reduce((sum, bucket) => sum + Number(bucket.values[i]), 0)),
      },
    ],
  },
  {
    group: 'Mixed',
    label: 'Traffic by service',
    description: 'Compare Search (bars), Catalog (line) and Checkout (points) in requests per second.',
    kind: 'line',
    unit: 'reqps',
    names: ['Search', 'Catalog', 'Checkout'],
    colors: { Search: 'dark-blue', Catalog: 'yellow', Checkout: 'light-orange' },
    seriesTypes: { Search: 'bar', Checkout: 'scatter' },
  },
  { group: 'Matrix', label: 'Service scores', description: 'Compare services across four metrics', kind: 'matrix' },
  {
    group: 'Map',
    label: 'Edge locations',
    description: 'Four cities by latitude and longitude',
    kind: 'map',
    options: {
      layers: [
        {
          type: 'markers',
          name: 'Edge locations',
          location: { mode: 'auto' },
          config: { style: { color: { fixed: 'orange' }, opacity: 1 } },
        },
      ],
    },
  },
  {
    group: 'Streamgraph',
    label: 'Service traffic',
    description: 'Compare changing traffic volumes',
    kind: 'streamgraph',
    names: ['Search', 'Shop', 'Docs'],
  },
  {
    group: 'Bubble',
    label: 'Service traffic',
    description: 'Request volume over time',
    kind: 'bubble',
    names: ['Search', 'Shop', 'Docs'],
  },
  {
    group: 'Gauge',
    label: 'Cache hit rate',
    description: 'Percentage of requests served from cache',
    kind: 'gauge',
    unit: 'percent',
    names: ['Cache'],
  },
  { group: 'Stat', label: 'Throughput', description: 'Requests per second', kind: 'stat', names: ['Requests'] },
  {
    group: 'State timeline',
    label: 'Deployments',
    description: 'Ready and draining periods by service',
    kind: 'stateTimeline',
    defaults: readinessDefaults,
  },
  {
    group: 'Status history',
    label: 'Health checks',
    description: 'Readiness at each sample',
    kind: 'statusHistory',
    defaults: readinessDefaults,
  },
  ...indicators,
  ...studies,
  {
    group: 'Line',
    kind: 'line',
    label: '500 series',
    description: 'Performance: 1,000 points each, first 50 drawn',
    workload: 'wide',
  },
  {
    group: 'Line',
    kind: 'line',
    label: '20 long series',
    description: 'Performance: 5,000 points per series',
    workload: 'deep',
  },
  {
    group: 'Line',
    kind: 'line',
    label: '100k points',
    description: 'Performance: LTTB sampling with spikes',
    workload: 'downsample',
  },
  {
    group: 'Scatter',
    kind: 'scatter',
    label: '5k points',
    description: 'Performance: large-mode scatter',
    workload: 'scatter',
  },
  {
    group: 'Heatmap',
    kind: 'heatmap',
    label: '500k dense cells',
    description: 'Performance: 1,000 columns × 500 rows',
    workload: 'dense',
  },
  {
    group: 'Heatmap',
    kind: 'heatmap',
    label: 'Sparse exponential buckets',
    description: 'Performance: ~100k cells with time gaps',
    workload: 'sparse',
  },
  {
    group: 'Heatmap',
    kind: 'heatmap',
    label: 'Prometheus histogram',
    description: 'Performance: 64 cumulative buckets × 1,000',
    workload: 'histogram',
  },
  {
    group: 'Flame graph',
    kind: 'flamegraph',
    label: 'Deep recursion',
    description: 'Performance: 2,500 stack levels',
    workload: 'stack',
  },
  ...profiles,
];
export const panels = {
  line: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'line' } },
  bar: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'bar' } },
  scatter: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'scatter' } },
  effectScatter: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'effectScatter' } },
  candlestick: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'candlestick' } },
  boxplot: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'boxplot' } },
  histogram: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'histogram' } },
  pie: {
    type: 'grafana-echartsparttowhole-panel',
    options: { reduceOptions: { values: true, calcs: [] }, seriesType: 'pie' },
  },
  donut: {
    type: 'grafana-echartsparttowhole-panel',
    options: { reduceOptions: { values: true, calcs: [] }, seriesType: 'pie', pieType: 'donut' },
  },
  funnel: {
    type: 'grafana-echartsparttowhole-panel',
    options: { reduceOptions: { values: true, calcs: [] }, seriesType: 'funnel' },
  },
  treemap: { type: 'grafana-echartshierarchy-panel', options: { seriesType: 'treemap' } },
  sunburst: { type: 'grafana-echartshierarchy-panel', options: { seriesType: 'sunburst' } },
  flamegraph: { type: 'grafana-echartshierarchy-panel', options: { seriesType: 'flamegraph' } },
  radar: { type: 'grafana-echartsmultivariate-panel', options: { seriesType: 'radar' } },
  parallel: { type: 'grafana-echartsmultivariate-panel', options: { seriesType: 'parallel' } },
  graph: { type: 'grafana-relations-panel', options: { seriesType: 'graph' } },
  sankey: { type: 'grafana-relations-panel', options: { seriesType: 'sankey' } },
  chord: { type: 'grafana-relations-panel', options: { seriesType: 'chord' } },
  heatmap: { type: 'grafana-echartsheatmap-panel', options: {} },
  matrix: { type: 'grafana-echartsheatmap-panel', options: { heatmapLayout: 'matrix' } },
  map: { type: 'grafana-echartsgeo-panel', options: {} },
  streamgraph: { type: 'grafana-echartsstream-panel', options: { streamChartType: 'river' } },
  bubble: { type: 'grafana-echartsstream-panel', options: { streamChartType: 'bubble' } },
  gauge: { type: 'grafana-echartsgauge-panel', options: {} },
  stat: { type: 'grafana-echartsstat-panel', options: {} },
  stateTimeline: { type: 'grafana-echartsstatetimeline-panel', options: {} },
  statusHistory: { type: 'grafana-echartsstatushistory-panel', options: {} },
};

export function panelDescription({ context, description }: Example) {
  return context ? `${context.simulated ? 'Simulated data. ' : ''}${context.text}` : description;
}

export function config(i: number) {
  const { kind, workload, options, defaults = {}, colors = {} } = cases[i];
  const overrides = [
    ...Object.entries(colors).map(([name, fixedColor]) => ({
      matcher: { id: 'byName', options: name },
      properties: [{ id: 'color', value: { mode: 'fixed', fixedColor } }],
    })),
    ...Object.entries(cases[i].seriesTypes ?? {}).map(([name, value]) => ({
      matcher: { id: 'byName', options: name },
      properties: [{ id: 'custom.seriesType', value }],
    })),
  ];
  const panel = panels[kind];
  return {
    specVersion: 1,
    panel: {
      type: panel.type,
      description: panelDescription(cases[i]),
      options: { ...panel.options, ...options },
      ...((cases[i].defaults || overrides.length) && { fieldConfig: { defaults, overrides } }),
      ...(workload === 'histogram' && { targets: [{ refId: 'A', format: 'heatmap' }] }),
    },
  };
}

export function snapshot(i: number, rangeEnd?: number) {
  const { workload, startHour } = cases[i];
  const capturedAt = Date.now();
  // Give simulated schedules a complete hour on the previous local day.
  const end = new Date(capturedAt);
  if (startHour !== undefined) {
    end.setDate(end.getDate() - 1);
    end.setHours(startHour + 1, 0, 0, 0);
  }
  const to = rangeEnd ?? end.getTime();
  const from = to - (workload ? 6 : 1) * 3600000;
  if (workload) {
    return {
      range: { from, to },
      capturedAt,
      results: { A: { status: 200, frames: workloads[workload](from, to) } },
    };
  }
  const { columns, nodes, overlay } = cases[i];
  const fields = columns?.(from, to) ?? exampleColumns(i, from);
  const frames = i === 4 ? [] : [frame(fields)];
  if (overlay) {
    frames.push(frame(overlay(fields)));
  }
  if (nodes) {
    frames.push(frame(nodes));
  }
  return { range: { from, to }, capturedAt, results: { A: { status: 200, frames } } };
}

function frame(fields: Column[]) {
  return {
    schema: { refId: 'A', fields: fields.map(({ name, type, config }) => ({ name, type, config })) },
    data: { values: fields.map((field) => field.values) },
  };
}

function exampleColumns(i: number, from: number) {
  const ticks = Array.from({ length: 121 }, (_, n) => from + n * 30000);
  const fields: Column[] = [{ name: 'Time', type: 'time', config: {}, values: ticks }];
  const { unit = 'short', names = [], kind } = cases[i];
  for (const [j, name] of names.entries()) {
    const values = ticks.map((_, n) => seriesValue(i, j, n));
    fields.push({ name, type: 'number', config: {}, values });
  }
  populateFields(kind, fields, ticks);
  for (const field of fields) {
    if (field.type === 'number' && unit !== 'short') {
      field.config = unit === 'percent' ? { unit, min: 0, max: 100 } : { unit };
    }
  }
  return fields;
}

function seriesValue(i: number, j: number, n: number) {
  const { kind } = cases[i];
  const wave = Math.sin(n / 7 + j * 1.6);
  const noise = Math.cos(5 * n + j) * 1.7;
  const peak = Math.exp(-(((n - 76) / 6) ** 2));
  if (kind === 'heatmap') {
    return Math.round(130 * Math.exp(-((j - 1.3 - peak * 2 - wave * 0.4) ** 2)) + Math.abs(noise));
  }
  if (i === 1) {
    return 40 + j * 48 + wave * 7 + noise + peak * (20 + 115 * j);
  }
  if (i === 2) {
    return Math.min(100, 26 + j * 12 + wave * 9 + noise + peak * 52);
  }
  if (i === 3) {
    return n > 38 + j * 28 && n < 60 + j * 28 ? null : 19 + 4 * j + wave * 2 + noise * 0.2;
  }
  return 120 - j * 33 + wave * 14 + noise * 2 + peak * 30 + Math.sin(n / 18) * 15;
}

function populateFields(kind: Example['kind'], fields: Column[], ticks: number[]) {
  const column = (name: string, values: Values, type = 'number') => ({ name, type, config: {}, values });
  const labels = (name: string, values: Values) => column(name, values, 'string');
  switch (kind) {
    case 'pie':
    case 'donut':
    case 'funnel': {
      fields.splice(
        0,
        fields.length,
        labels(
          'Category',
          kind === 'funnel' ? ['Visit', 'Cart', 'Checkout', 'Order'] : ['Web', 'Mobile', 'Store', 'Partner']
        ),
        column('Count', [480, 320, 190, 110])
      );
      break;
    }
    case 'sunburst': {
      fields.splice(
        0,
        fields.length,
        labels('Region', ['West', 'West', 'East', 'East']),
        labels('City', ['Seattle', 'Portland', 'Boston', 'New York']),
        column('Traffic', [50, 26, 39, 72])
      );
      break;
    }
    case 'radar':
    case 'parallel':
    case 'matrix': {
      fields.splice(
        0,
        fields.length,
        labels('Service', ['Search', 'Shop', 'Docs']),
        column('Speed', [95, 73, 58]),
        column('Quality', [68, 93, 82]),
        column('Efficiency', [72, 60, 96]),
        column('Reach', [83, 79, 64])
      );
      break;
    }
    case 'graph':
    case 'sankey':
    case 'chord': {
      fields.splice(
        0,
        fields.length,
        labels('source', ['Web', 'Web', 'App', 'API', 'API']),
        labels('target', ['API', 'CDN', 'API', 'Cache', 'DB']),
        column('value', [45, 30, 35, 59, 21])
      );
      break;
    }
    case 'map': {
      fields.splice(
        0,
        fields.length,
        labels('City', ['London', 'Tokyo', 'Sydney', 'Chicago']),
        column('latitude', [51.5, 35.7, -33.9, 41.9]),
        column('longitude', [-0.12, 139.7, 151.2, -87.6])
      );
      break;
    }
    case 'stateTimeline':
    case 'statusHistory': {
      const times = ticks.filter((_, n) => n % 5 === 0);
      fields.splice(
        0,
        fields.length,
        column('Time', times, 'time'),
        ...['Search', 'Shop', 'Docs'].map((name, j) =>
          labels(
            name,
            times.map((_, n) => ((n + 4 * j) % 11 < 3 ? 'Draining' : 'Ready'))
          )
        )
      );
      break;
    }
    case 'bar': {
      fields.splice(
        0,
        fields.length,
        column('Region', ['East', 'West', 'Central', 'North', 'South'], 'string'),
        column('Web', [32, 54, 71, 39, 49]),
        column('Mobile', [24, 41, 38, 31, 57])
      );
      break;
    }
    case 'histogram': {
      const values = Array.from({ length: 600 }, (_, n) =>
        Math.round(
          90 + 19 * Math.sin(n * 41) + 17 * Math.cos(n * 2) + 12 * Math.sin(n * 0.42) + (n % 13 === 0 ? 53 : 0)
        )
      );
      fields.splice(0, fields.length, column('Latency', values));
      break;
    }
    case 'candlestick': {
      const times = ticks.filter((_, n) => n % 2 === 0);
      const price = (n: number) => 116 + Math.sin(n / 5) * 5 + Math.cos(n * 1.7) * 1.6 + n * 0.16;
      const open = times.map((_, n) => price(n - 1));
      const close = times.map((_, n) => price(n));
      fields.splice(
        0,
        fields.length,
        column('Time', times, 'time'),
        column('open', open),
        column(
          'high',
          open.map((a, n) => Math.max(a, close[n]) + 1.2)
        ),
        column(
          'low',
          open.map((a, n) => Math.min(a, close[n]) - 0.8)
        ),
        column('close', close)
      );
      break;
    }
    case 'boxplot': {
      fields.splice(
        0,
        fields.length,
        column('Service', ['Search', 'Catalog', 'Checkout', 'Auth', 'Orders'], 'string'),
        column('min', [12, 16, 30, 11, 21]),
        column('q1', [24, 20, 52, 16, 33]),
        column('median', [34, 28, 66, 19, 42]),
        column('q3', [42, 46, 83, 23, 56]),
        column('max', [78, 53, 115, 47, 82])
      );
      break;
    }
    case 'gauge': {
      fields[1].values = ticks.map((_, n) => 88 + 6 * Math.sin(n / 9));
      break;
    }
    case 'effectScatter':
    case 'bubble': {
      for (const f of fields) {
        f.values = f.values.filter((_, n) => n % 10 === 0);
      }
    }
  }
}
