export const cases = [
  ['Service traffic', 'reqps', ['Search', 'Catalog', 'Checkout']],
  ['Latency spike', 'ms', ['p50', 'p95', 'p99']],
  ['CPU saturation', 'percent', ['Worker 01', 'Worker 02', 'Worker 03', 'Worker 04']],
  ['Missing samples', 'celsius', ['North', 'South']],
  ['Empty result', 'short', []],
  ['Bar · Regional orders', 'short', [], 'bar'],
  ['Scatter · Request latency', 'ms', ['API', 'Edge'], 'scatter'],
  ['Effect scatter · Events', 'short', ['Events'], 'effectScatter'],
  ['Histogram · Duration', 'ms', [], 'histogram'],
  ['Candlestick · OHLC', 'short', [], 'candlestick'],
  ['Box plot · Distribution', 'ms', [], 'boxplot'],
  ['Pie · Orders by channel', 'short', [], 'pie'],
  ['Donut · Orders by channel', 'short', [], 'donut'],
  ['Funnel · Conversion stages', 'short', [], 'funnel'],
  ['Treemap · Regional traffic', 'short', [], 'treemap'],
  ['Sunburst · Regional traffic', 'short', [], 'sunburst'],
  ['Flame graph · CPU samples', 'short', [], 'flamegraph'],
  ['Radar · Service scores', 'short', [], 'radar'],
  ['Parallel coordinates · Service scores', 'short', [], 'parallel'],
  ['Node graph · Dependencies', 'short', [], 'graph'],
  ['Sankey · Traffic flows', 'short', [], 'sankey'],
  ['Chord · Traffic flows', 'short', [], 'chord'],
  ['Heatmap · Latency buckets', 'short', ['10', '20', '30', '40', '50'], 'heatmap'],
  ['Matrix · Service scores', 'short', [], 'matrix'],
  ['Map · Edge locations', 'short', [], 'map'],
  ['Streamgraph · Service traffic', 'short', ['Search', 'Shop', 'Docs'], 'streamgraph'],
  ['Bubble · Service traffic', 'short', ['Search', 'Shop', 'Docs'], 'bubble'],
  ['Gauge · Cache hit rate', 'percent', ['Cache'], 'gauge'],
  ['Stat · Throughput', 'short', ['Requests'], 'stat'],
  ['State timeline · Deployments', 'short', [], 'stateTimeline'],
  ['Status history · Health checks', 'short', [], 'statusHistory'],
  ['Grafana · TestData', 'short', []],
];
export const live = cases.length - 1;
export function resource(i) {
  return {
    apiVersion: 'visualization.grafana.app/v0alpha0',
    kind: 'Visualization',
    spec: { vizType: cases[i][3] ?? 'line' },
  };
}
export function snapshot(i) {
  const to = Date.now(),
    from = to - 3600000;
  const ticks = Array.from({ length: 121 }, (_, n) => from + n * 30000);
  const fields = [{ name: 'Time', type: 'time', config: {}, values: ticks }];
  const [, unit, names, kind] = cases[i];
  names.forEach((name, j) => {
    const values = ticks.map((_, n) => {
      const wave = Math.sin(n / 7 + j * 1.6),
        noise = Math.cos(5 * n + j) * 1.7,
        peak = Math.exp(-(((n - 76) / 6) ** 2));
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
    });
    fields.push({ name, type: 'number', config: {}, values });
  });
  const column = (name, values, type = 'number') => ({ name, type, config: {}, values });
  const labels = (name, values) => column(name, values, 'string');
  if (['pie', 'donut', 'funnel'].includes(kind)) {
    fields.splice(
      0,
      fields.length,
      labels(
        'Category',
        kind === 'funnel' ? ['Visit', 'Cart', 'Checkout', 'Order'] : ['Web', 'Mobile', 'Store', 'Partner']
      ),
      column('Count', [480, 320, 190, 110])
    );
  } else if (['treemap', 'sunburst'].includes(kind)) {
    fields.splice(
      0,
      fields.length,
      labels('Region', ['West', 'West', 'East', 'East']),
      labels('City', ['Seattle', 'Portland', 'Boston', 'New York']),
      column('Traffic', [50, 26, 39, 72])
    );
  } else if (kind === 'flamegraph') {
    fields.splice(
      0,
      fields.length,
      column('level', [0, 1, 2, 2, 1]),
      labels('label', ['main', 'render', 'layout', 'paint', 'fetch']),
      column('value', [100, 65, 27, 32, 30]),
      column('self', [5, 6, 27, 32, 30])
    );
  } else if (['radar', 'parallel', 'matrix'].includes(kind)) {
    fields.splice(
      0,
      fields.length,
      labels('Service', ['Search', 'Shop', 'Docs']),
      column('Speed', [95, 73, 58]),
      column('Quality', [68, 93, 82]),
      column('Efficiency', [72, 60, 96]),
      column('Reach', [83, 79, 64])
    );
  } else if (['graph', 'sankey', 'chord'].includes(kind)) {
    fields.splice(
      0,
      fields.length,
      labels('source', ['Web', 'Web', 'App', 'API', 'API']),
      labels('target', ['API', 'CDN', 'API', 'Cache', 'DB']),
      column('value', [45, 30, 35, 59, 21])
    );
  } else if (kind === 'map') {
    fields.splice(
      0,
      fields.length,
      labels('City', ['London', 'Tokyo', 'Sydney', 'Chicago']),
      column('latitude', [51.5, 35.7, -33.9, 41.9]),
      column('longitude', [-0.12, 139.7, 151.2, -87.6])
    );
  } else if (['stateTimeline', 'statusHistory'].includes(kind)) {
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
  } else if (kind === 'bar') {
    fields.splice(
      0,
      fields.length,
      column('Region', ['East', 'West', 'Central', 'North', 'South'], 'string'),
      column('Web', [32, 54, 71, 39, 49]),
      column('Mobile', [24, 41, 38, 31, 57])
    );
  } else if (kind === 'histogram') {
    const values = Array.from({ length: 600 }, (_, n) =>
      Math.round(90 + 19 * Math.sin(n * 41) + 17 * Math.cos(n * 2) + 12 * Math.sin(n * 0.42) + (n % 13 === 0 ? 53 : 0))
    );
    fields.splice(0, fields.length, column('Latency', values));
  } else if (kind === 'candlestick') {
    const times = ticks.filter((_, n) => n % 2 === 0);
    const price = (n) => 116 + Math.sin(n / 5) * 5 + Math.cos(n * 1.7) * 1.6 + n * 0.16;
    const open = times.map((_, n) => price(n - 1)),
      close = times.map((_, n) => price(n));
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
  } else if (kind === 'boxplot') {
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
  } else if (kind === 'gauge') {
    fields[1].values = ticks.map((_, n) => 88 + 6 * Math.sin(n / 9));
  } else if (kind === 'effectScatter' || kind === 'bubble') {
    for (const f of fields) {
      f.values = f.values.filter((_, n) => n % 10 === 0);
    }
  }
  for (const field of fields) {
    if (field.type === 'number' && unit !== 'short') {
      field.config = unit === 'percent' ? { unit, min: 0, max: 100 } : { unit };
    }
  }
  return {
    timeRange: { from, to },
    capturedAt: to,
    data: i === 4 ? [] : [{ refId: 'A', length: fields[0].values.length, fields }],
  };
}
