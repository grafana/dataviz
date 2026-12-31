import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { join } from 'node:path';
import { expect, test } from '@grafana/plugin-e2e';
import type { CDPSession } from '@playwright/test';
import { cpuStacks, flameGraphColumns, foldedStacks } from '../src/test/foldedStacks';

// Records a CPU profile and a memory profile of each chart type and pushes them to the Pyroscope of the LGTM stack.
// See lgtm/README.md.

// With this directory, only the CPU profile of the refresh phase is recorded. It goes to one JSON file for each chart
// there, and nothing goes to Pyroscope. The renderer playground reads the files (src/examples/profiles.ts).
const PROFILE_DIR = process.env.PROFILE_DIR;
const PYROSCOPE_URL = process.env.PYROSCOPE_URL || `http://127.0.0.1:${process.env.PYROSCOPE_PORT || 4040}`;
const BRANCH =
  process.env.PROFILE_BRANCH || execFileSync('git', ['branch', '--show-current']).toString().trim() || 'detached';
// The start time, the commit and the last part of the branch: the name of the run in the dashboard. The script
// `e2e:profile` sets the time, because each Playwright worker loads this file again.
const RUN = `${process.env.PROFILE_RUN || 'unknown'} ${BRANCH.split('/').at(-1)}`;
const REFRESHES = 10;
const HOVER_STEPS = 60;

// One provisioned panel for each chart type. A different panel breaks the comparison with older profiles.
const charts = [
  { chart: 'bar', fileName: 'dashboard.json', id: '9' },
  { chart: 'boxplot', fileName: 'candlestick-boxplot.json', id: '7' },
  { chart: 'candlestick', fileName: 'candlestick-boxplot.json', id: '3' },
  { chart: 'chord', fileName: 'relations/performance-limits.json', id: '9' },
  { chart: 'effectScatter', fileName: 'cartesian/cartesian-scatter-number-x.json', id: '3' },
  { chart: 'flamegraph', fileName: 'hierarchy.json', id: '31' },
  { chart: 'funnel', fileName: 'part-to-whole/funnel.json', id: '1' },
  { chart: 'gauge', fileName: 'gauge/gauge-basics.json', id: '6' },
  { chart: 'geo', fileName: 'geo/markers.json', id: '11' },
  { chart: 'graph', fileName: 'relations/performance-limits.json', id: '1' },
  { chart: 'heatmap', fileName: 'heatmap-core-parity-dense-cells.json', id: '2' },
  { chart: 'histogram', fileName: 'cartesian/cartesian-histogram-parity.json', id: '8' },
  { chart: 'line', fileName: 'performance.json', id: '4' },
  { chart: 'parallel', fileName: 'multivariate/parallel-basic.json', id: '1' },
  { chart: 'pie', fileName: 'part-to-whole/pie-sort.json', id: '1' },
  { chart: 'radar', fileName: 'multivariate/radar-basic.json', id: '1' },
  { chart: 'sankey', fileName: 'relations/performance-limits.json', id: '7' },
  { chart: 'scatter', fileName: 'performance.json', id: '13' },
  { chart: 'stat', fileName: 'stat/stat-basics.json', id: '5' },
  { chart: 'state-timeline', fileName: 'timeline/timeline-core-parity.json', id: '3' },
  { chart: 'status-history', fileName: 'timeline/status-history-core-parity.json', id: '100' },
  { chart: 'sunburst', fileName: 'hierarchy.json', id: '29' },
  { chart: 'themeRiver', fileName: 'stream/themeriver-basic.json', id: '1' },
  { chart: 'treemap', fileName: 'hierarchy.json', id: '5' },
];

// Grafana serves the source maps of its own scripts and of the plugin. A script without one keeps its minified names.
const maps = new Map<string, Promise<SourceMap | undefined>>();
const loadMap = (url: string) => {
  const mapUrl = `${url.replace(/\?.*$/, '')}.map`;
  if (!maps.has(mapUrl)) {
    maps.set(
      mapUrl,
      fetch(mapUrl)
        .then(async (response) => (response.ok ? new SourceMap(await response.json()) : undefined))
        .catch(() => undefined)
    );
  }
  return maps.get(mapUrl)!;
};

// One pass for each type, because the memory profiler adds approximately 20 % to the CPU time.
// The key is the suffix that tells Pyroscope the profile type.
const profilers = {
  // Microseconds.
  cpu: {
    start: async (cdp: CDPSession) => {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
      await cdp.send('Profiler.start');
    },
    stop: async (cdp: CDPSession) => cpuStacks((await cdp.send('Profiler.stop')).profile),
  },
  // Bytes that the phase allocates, also for the objects that the garbage collector removes during the phase.
  alloc_space: {
    start: (cdp: CDPSession) =>
      cdp.send('HeapProfiler.startSampling', {
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      }),
    stop: async (cdp: CDPSession) => (await cdp.send('HeapProfiler.stopSampling')).profile.head,
  },
  // Bytes that the phase allocates and that the page still holds after a garbage collection.
  inuse_space: {
    start: (cdp: CDPSession) => cdp.send('HeapProfiler.startSampling'),
    stop: async (cdp: CDPSession) => {
      await cdp.send('HeapProfiler.collectGarbage');
      return (await cdp.send('HeapProfiler.stopSampling')).profile.head;
    },
  },
};

/** https://grafana.com/docs/pyroscope/latest/reference-server-api/#ingest */
async function push(type: string, folded: string, from: number, until: number, labels: Record<string, string>) {
  const pairs = Object.entries(labels).map(([name, value]) => `${name}=${value}`);
  const query = new URLSearchParams({
    // Pyroscope removes the type from the service name.
    name: `echarts-e2e.${type}{${pairs.join(',')}}`,
    from: String(Math.floor(from / 1000)),
    until: String(Math.ceil(until / 1000)),
    format: 'folded',
    // Pyroscope divides the CPU values by this rate, to get seconds from microseconds. It does not use it for memory.
    sampleRate: '1000000',
  });
  const response = await fetch(`${PYROSCOPE_URL}/ingest?${query}`, { method: 'POST', body: folded });
  expect(response.ok, `Pyroscope: ${response.status} ${await response.text()}`).toBe(true);
}

function writeProfile(dir: string, chart: string, folded: string) {
  const commit = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${chart}.json`),
    JSON.stringify({ commit, date: new Date().toISOString(), ...flameGraphColumns(folded) })
  );
}

const passes = charts.flatMap((chart) =>
  Object.entries(profilers)
    .filter(([type]) => !PROFILE_DIR || type === 'cpu')
    .map(([type, profiler]) => ({ ...chart, type, profiler }))
);

for (const { chart, fileName, id, type, profiler } of passes) {
  test(`${chart} ${type}`, async ({ page, gotoDashboardPage, readProvisionedDashboard }) => {
    const cdp = await page.context().newCDPSession(page);

    const record = async <T>(phase: string, action: () => Promise<T>): Promise<T> => {
      if (PROFILE_DIR && phase !== 'refresh') {
        return action();
      }
      const from = Date.now();
      await profiler.start(cdp);
      const result = await action();
      const stacks = await profiler.stop(cdp);
      const until = Date.now();
      const folded = await foldedStacks(stacks, loadMap);
      if (PROFILE_DIR) {
        writeProfile(PROFILE_DIR, chart, folded);
      } else {
        await push(type, folded, from, until, { chart, phase, branch: BRANCH, run: RUN });
      }
      return result;
    };

    const { uid } = await readProvisionedDashboard({ fileName });
    const { dashboard, canvas } = await record('load', async () => {
      const dashboard = await gotoDashboardPage({ uid, queryParams: new URLSearchParams({ viewPanel: id }) });
      const canvas = dashboard.getPanelById(id).locator.locator('canvas').first();
      await expect(canvas).toBeVisible();
      // The entry animation of ECharts takes one second.
      await page.waitForTimeout(1000);
      return { dashboard, canvas };
    });

    await record('refresh', async () => {
      for (let count = 0; count < REFRESHES; count++) {
        await dashboard.refreshDashboard();
        // Not a wait for the query: TestData makes some frames in the browser. The profile does not contain the idle time.
        await page.waitForTimeout(300);
      }
    });

    await record('hover', async () => {
      const box = (await canvas.boundingBox())!;
      for (let step = 0; step < HOVER_STEPS; step++) {
        const part = (step + 0.5) / HOVER_STEPS;
        await page.mouse.move(box.x + box.width * part, box.y + box.height * part);
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
    });
  });
}
