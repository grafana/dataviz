// Generate only the selected workload. Keep samples reproducible across redraws and browsers.
const noise = (index: number) => (Math.imul(index + 1, 2654435761) >>> 16) % 100;
const sequence = (size: number, value: (index: number) => number) => Array.from({ length: size }, (_, i) => value(i));

type Field = {
  name: string;
  type: 'time' | 'number' | 'string';
  labels?: Record<string, string>;
  config?: { interval: number };
  values: number[] | string[];
};

function frame(fields: Field[], type?: string) {
  return {
    schema: {
      refId: 'A',
      ...(type && { meta: { type } }),
      fields: fields.map(({ values, ...field }) => field),
    },
    data: { values: fields.map((field) => field.values) },
  };
}

function timestamps(from: number, to: number, size: number) {
  return sequence(size, (i) => Math.round(from + ((to - from) * i) / size));
}

// Match the wide, deep and LTTB rows in provisioning/dashboards/performance.json.
function series(from: number, to: number, width: number, length: number) {
  const fields: Field[] = [{ name: 'Time', type: 'time', values: timestamps(from, to, length) }];
  for (let j = 0; j < width; j++) {
    fields.push({
      name: `Worker ${j + 1}`,
      type: 'number',
      values: sequence(length, (i) =>
        Math.round(
          120 + j * 4 + 18 * Math.sin((i * 32) / length + j) + noise(i + j * length) / 8 + (i % 997 === 500 ? 80 : 0)
        )
      ),
    });
  }
  return [frame(fields)];
}

// The dense and sparse heatmap-cells shapes from scripts/bench/heatmap-vs-core.mjs.
function dense(from: number, to: number) {
  const times = timestamps(from, to, 1000);
  return [
    frame(
      [
        { name: 'xMin', type: 'time', values: sequence(500_000, (i) => times[Math.floor(i / 500)]) },
        { name: 'yMin', type: 'number', values: sequence(500_000, (i) => i % 500) },
        { name: 'count', type: 'number', values: sequence(500_000, noise) },
      ],
      'heatmap-cells'
    ),
  ];
}

function sparse(from: number, to: number) {
  const x: number[] = [];
  const lower: number[] = [];
  const upper: number[] = [];
  const counts: number[] = [];
  const interval = (to - from) / 720;
  // Grafana #140586: the first gap is wider than the actual cell interval.
  for (let col = 1; col <= 720; col++) {
    if (col === 2 || col % 29 === 0) {
      continue;
    }
    for (let row = 0; row < 200; row++) {
      const count = noise(col * 200 + row);
      if (count % 4 === 0) {
        continue;
      }
      x.push(from + col * interval);
      lower.push(1.02 ** row);
      upper.push(1.02 ** (row + 1));
      counts.push(count);
    }
  }
  return [
    frame(
      [
        { name: 'xMax', type: 'time', config: { interval }, values: x },
        { name: 'yMin', type: 'number', values: lower },
        { name: 'yMax', type: 'number', values: upper },
        { name: 'count', type: 'number', values: counts },
      ],
      'heatmap-cells'
    ),
  ];
}

// viz-contract renderer.116–119: align and difference cumulative Prometheus buckets.
function histogram(from: number, to: number) {
  const time = timestamps(from, to, 1000);
  let totals = time.map(() => 0);
  return Array.from({ length: 64 }, (_, row) => {
    totals = totals.map(
      (n, i) =>
        n + Math.round(60 * Math.exp(-(((row - 20 - 10 * Math.sin(i / 50)) / 8) ** 2))) + (noise(i + row * 1000) % 4)
    );
    const le = row === 63 ? '+Inf' : String((row + 1) / 100);
    return frame(
      [
        { name: 'Time', type: 'time', values: time },
        { name: 'Value', type: 'number', labels: { __name__: 'request_duration_seconds_bucket', le }, values: totals },
      ],
      'timeseries-multi'
    );
  }).reverse();
}

// Deep single-child chain from scripts/bench/flame-graph-vs-core.mjs (dataviz #711).
function stack() {
  const levels = sequence(2500, (i) => i);
  return [
    frame([
      { name: 'level', type: 'number', values: levels },
      { name: 'label', type: 'string', values: levels.map((i) => `recurse${i}`) },
      { name: 'value', type: 'number', values: levels.map(() => 1000) },
      { name: 'self', type: 'number', values: levels.map((i) => (i === levels.length - 1 ? 1000 : 0)) },
    ]),
  ];
}

export const workloads = {
  wide: (from: number, to: number) => series(from, to, 500, 1000),
  deep: (from: number, to: number) => series(from, to, 20, 5000),
  downsample: (from: number, to: number) => series(from, to, 1, 100_000),
  scatter: (from: number, to: number) => series(from, to, 1, 5000),
  dense,
  sparse,
  histogram,
  stack,
};
