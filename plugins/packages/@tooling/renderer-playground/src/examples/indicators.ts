import type { Example } from './catalog.ts';
import { labels, numbers, samples, time } from './columns.ts';

function gdev(dashboard: string, panel: number, text: string) {
  return {
    text,
    simulated: true,
    source: `Grafana gdev · ${dashboard.split('/')[1]} #${panel}`,
    href: `https://github.com/grafana/grafana/blob/main/devenv/dev-dashboards/${dashboard}.json`,
  };
}

// A repeatable hour of one-minute samples in place of gdev's live TestData walks.
function trends(series: Record<string, [start: number, end: number]>) {
  return (from: number, to: number) => [
    time(from, to, 61),
    ...Object.entries(series).map(([name, [start, end]], j) =>
      numbers(
        name,
        samples(61, (i) => {
          const t = i / 60;
          const variation = Math.sin(Math.PI * t) * (0.12 * Math.sin(i / 6 + j) + 0.04 * Math.cos(i * 2 + j));
          return Math.round((start + (end - start) * t) * (1 + variation));
        })
      )
    ),
  ];
}

function bands(warn: number, critical: number, colors = ['#3675a3', '#be7227', '#bb4354']) {
  return {
    color: { mode: 'thresholds' },
    thresholds: {
      mode: 'absolute',
      steps: [
        { value: null, color: colors[0] },
        { value: warn, color: colors[1] },
        { value: critical, color: colors[2] },
      ],
    },
  };
}

const utilization = { unit: 'percent', min: 0, max: 100, decimals: 0, ...bands(65, 85) };
const gauge = { group: 'Gauge', kind: 'gauge' } as const;
const stat = { group: 'Stat', kind: 'stat' } as const;
const multi = 'panel-gauge/gauge-multi-series';
const gauges = 'panel-gauge/gauge_tests_new';
const stats = 'panel-stat/panel-stat-tests';
const showcase = 'panel-stat/stat-v2-showcase';

export const indicators: Example[] = [
  {
    ...gauge,
    label: 'Worker utilization',
    description: 'Five workers · hourly means',
    context: gdev(multi, 2, 'Compare mean CPU use across five workers. Orange starts at 65% and red at 85%.'),
    options: {
      orientation: 'horizontal',
      textMode: 'value_and_name',
      reduceOptions: { calcs: ['mean'] },
      showThresholdMarkers: true,
    },
    defaults: utilization,
    columns: trends({
      'Node 1': [22, 42],
      'Node 2': [51, 43],
      'Node 3': [64, 76],
      'Node 4': [87, 92],
      'Node 5': [41, 33],
    }),
  },
  {
    ...gauge,
    label: 'Peak queue depth',
    description: 'Three queues · maximum pending jobs',
    context: gdev(multi, 4, 'Each queue shows its busiest minute in the last hour. All three share a 200-job scale.'),
    options: {
      orientation: 'vertical',
      textMode: 'value_and_name',
      barWidthFactor: 0.32,
      reduceOptions: { calcs: ['max'] },
    },
    defaults: { min: 0, max: 200, decimals: 0, ...bands(100, 160) },
    columns: trends({ Mail: [40, 68], Images: [115, 72], Exports: [172, 124] }),
  },
  {
    ...gauge,
    label: 'Active gateways',
    description: 'Six circular gauges · one per region',
    context: gdev(
      gauges,
      13,
      'Each region has eight gateways. A full ring means all eight are online. Each row supplies one gauge.'
    ),
    options: {
      shape: 'circle',
      textMode: 'value_and_name',
      barWidthFactor: 0.45,
      showThresholdMarkers: false,
      reduceOptions: { values: true, calcs: [] },
    },
    defaults: {
      min: 0,
      max: 8,
      unit: 'suffix:/ 8',
      decimals: 0,
      color: { mode: 'thresholds' },
      thresholds: {
        mode: 'absolute',
        steps: [
          { value: null, color: 'red' },
          { value: 6, color: 'orange' },
          { value: 8, color: 'green' },
        ],
      },
    },
    columns: () => [
      labels('Region', ['London', 'Tokyo', 'Sydney', 'Paris', 'Berlin', 'Mumbai']),
      numbers('Online', [8, 7, 8, 5, 6, 8]),
    ],
  },
  {
    ...gauge,
    label: 'Grid power balance',
    description: 'Signed range · three microgrids',
    context: gdev(
      gauges,
      42,
      'Negative readings mean imports. Positive readings mean exports. Each dial spans −100 to +100 kW.'
    ),
    options: {
      orientation: 'horizontal',
      textMode: 'value_and_name',
      barWidthFactor: 0.72,
      reduceOptions: { calcs: ['lastNotNull'] },
    },
    defaults: { min: -100, max: 100, unit: 'kwatt', decimals: 0, ...bands(-10, 10, ['#3984ce', '#8795a6', '#269e95']) },
    columns: trends({ Harbor: [-32, -64], Campus: [15, 0], Ridge: [42, 73] }),
  },
  {
    ...stat,
    label: 'Server load grid',
    description: 'Ten CPU stats · sparklines and change',
    context: gdev(
      stats,
      24,
      'Compare the latest CPU reading with the start of the hour. A falling load is shown as an improvement.'
    ),
    options: {
      orientation: 'auto',
      colorMode: 'background',
      graphMode: 'line',
      showPercentChange: true,
      percentChangeColorMode: 'inverted',
      textMode: 'value_and_name',
      wideLayout: false,
    },
    defaults: utilization,
    columns: trends({
      'Web 1': [42, 35],
      'Web 2': [36, 46],
      'Web 3': [33, 38],
      'API 1': [56, 74],
      'API 2': [62, 93],
      'API 3': [68, 58],
      'DB 1': [28, 34],
      'DB 2': [39, 39],
      'DB 3': [40, 32],
      Cache: [59, 71],
    }),
  },
  {
    ...stat,
    label: 'Regional throughput',
    description: 'Three request rates · area sparklines',
    context: gdev(
      showcase,
      26,
      'Compare the latest requests per second across three regions. The area behind each value traces the preceding hour.'
    ),
    options: {
      graphMode: 'area',
      colorMode: 'value',
      wideLayout: false,
      textMode: 'value_and_name',
      justifyMode: 'center',
    },
    colors: { Americas: '#3984ce', Europe: '#269e95', Asia: '#a777cc' },
    defaults: { unit: 'reqps', decimals: 2, min: 0, max: 1600 },
    columns: trends({ Americas: [620, 1310], Europe: [1150, 820], Asia: [480, 500] }),
  },
  {
    ...stat,
    label: 'Checkout latency',
    description: 'Three percentiles · relative change',
    context: gdev(
      showcase,
      34,
      'Median latency falls while the slowest requests get slower. The arrows compare the first and last samples.'
    ),
    options: {
      orientation: 'vertical',
      graphMode: 'area',
      colorMode: 'value',
      showPercentChange: true,
      percentChangeColorMode: 'inverted',
      textMode: 'value_and_name',
    },
    defaults: { unit: 'ms', decimals: 0, ...bands(200, 500) },
    columns: trends({ p50: [120, 84], p95: [230, 276], p99: [400, 720] }),
  },
  {
    ...stat,
    label: 'Disk space used',
    description: 'Six mount points · one stat per table row',
    context: gdev(
      stats,
      31,
      'Each row pairs a mount point with its usage. Solid backgrounds flag volumes at 65% and 85% capacity.'
    ),
    options: {
      reduceOptions: { values: true, calcs: [] },
      colorMode: 'background_solid',
      graphMode: 'none',
      textMode: 'value_and_name',
      wideLayout: false,
      justifyMode: 'center',
    },
    defaults: utilization,
    columns: () => [
      labels('Mount', ['/', '/var', '/logs', '/data', '/tmp', '/backup']),
      numbers('Used', [42, 61, 93, 72, 18, 68]),
    ],
  },
];
