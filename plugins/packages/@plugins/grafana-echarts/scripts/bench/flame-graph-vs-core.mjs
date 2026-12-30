/**
 * Measure the ECharts flame graph (Hierarchy panel) against core Flame graph in a running Grafana.
 * GRAFANA_URL or GRAFANA_PORT selects the instance. An optional argument is a regular expression that selects
 * cases by name, for example `rows-10000$` or `levels`.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import playwright from '@playwright/test';

const { chromium } = playwright;
const grafanaUrl = process.env.GRAFANA_URL || `http://127.0.0.1:${process.env.GRAFANA_PORT || 3020}`;
const outputDirectory = mkdtempSync(path.join(tmpdir(), 'echarts-flame-graph-vs-core-'));
const only = new RegExp(process.argv[2] ?? '');
const DASHBOARD_UID = 'bench-flame-graph-vs-core';
const ITERATIONS = 5;
/** A draw is complete when no canvas draw call occurs for this time. */
const QUIET_MS = 500;
const TIMEOUT_MS = 180_000;
const HOVER_TIMEOUT_MS = 3_000;
const RESPONSE_DELAY_MS = 1_000;
const ROW_HEIGHT = 22;
const VIEWPORTS = [
  { width: 1200, height: 700 },
  { width: 1000, height: 600 },
];
// The tooltip of the ECharts panel, and the portal that holds the tooltip and the menu of core.
const TOOLTIPS = {
  core: '[data-testid="data-testid portal-container"]',
  echarts: '[data-testid="data-testid viz-tooltip-wrapper"]',
};
const panelTypes = { core: 'flamegraph', echarts: 'grafana-echartshierarchy-panel' };

/** A fixed pseudo-random value from 0 to 99, so the two panels and all iterations get the same data. */
const noise = (index) => (Math.imul(index + 1, 2654435761) >>> 16) % 100;
const PACKAGES = ['net/http', 'runtime', 'encoding/json', 'compress/gzip', 'sync', 'io', 'main'];

/**
 * The flame graph frame of each shape, as the column values of a `/api/ds/query` response: the nested set of
 * https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/flame-graph/#supported-data-formats
 */
const shapes = {
  // A CPU profile: a mean of 1.25 children, so mostly chains with some branches. The tree is made level by level,
  // so it is as deep as a real profile: 29 levels at 1k rows, 39 at 10k and 49 at 100k.
  rows: ({ size }) => {
    const nodes = [{ depth: 0, value: 1e9, children: [], label: 'total' }];
    for (let head = 0; nodes.length < size; head++) {
      const parent = nodes[head];
      const roll = noise(head);
      const count = roll < 80 ? 1 : roll < 95 ? 2 : 3;
      for (let child = 0; child < count && nodes.length < size; child++) {
        const share = count === 1 ? 0.9 : (0.9 * (1 + (noise(head * 7 + child) % 5))) / (count * 3);
        const label = `${PACKAGES[noise(nodes.length * 3) % PACKAGES.length]}.(*T${noise(nodes.length) % 17}).f${nodes.length}`;
        const node = {
          depth: parent.depth + 1,
          value: Math.max(1, Math.floor(parent.value * share)),
          children: [],
          label,
        };
        parent.children.push(node);
        nodes.push(node);
      }
    }
    const fields = { level: [], value: [], self: [], label: [] };
    // Depth first, in the order of the children.
    for (const stack = [nodes[0]]; stack.length > 0;) {
      const node = stack.pop();
      fields.level.push(node.depth);
      fields.value.push(node.value);
      fields.self.push(node.value - node.children.reduce((sum, child) => sum + child.value, 0));
      fields.label.push(node.label);
      stack.push(...[...node.children].reverse());
    }
    return fields;
  },
  // One chain of frames with one value, as in grafana/dataviz#711: row i is `i,1000,0,recurse<i>`.
  levels: ({ size }) => ({
    level: Array.from({ length: size }, (_, index) => index),
    value: Array(size).fill(1000),
    self: Array(size).fill(0),
    label: Array.from({ length: size }, (_, index) => `recurse${index}`),
  }),
};

const responses = new Map();
/** The query response body for one case. */
const response = (testCase) => {
  if (!responses.has(testCase.name)) {
    const fields = shapes[testCase.shape](testCase);
    const names = Object.keys(fields);
    const schema = {
      refId: 'A',
      meta: { preferredVisualisationType: 'flamegraph' },
      fields: names.map((name) => ({ name, type: name === 'label' ? 'string' : 'number' })),
    };
    const frame = { schema, data: { values: names.map((name) => fields[name]) } };
    responses.set(testCase.name, JSON.stringify({ results: { A: { status: 200, frames: [frame] } } }));
  }
  return responses.get(testCase.name);
};

const cases = [
  ...[1_000, 10_000, 100_000].map((size) => ({ shape: 'rows', size })),
  ...[50, 800, 2_500].map((size) => ({ shape: 'levels', size })),
]
  .map((testCase) => ({ ...testCase, name: `${testCase.shape}-${testCase.size}` }))
  .filter(({ name }) => only.test(name));

/** One dashboard that has a core panel and an ECharts panel for each case. */
const dashboard = {
  uid: DASHBOARD_UID,
  title: 'Bench: ECharts flame graph against core Flame graph',
  panels: cases.flatMap((testCase, index) =>
    Object.values(panelTypes).map((type, offset) => ({
      id: index * 2 + offset + 1,
      type,
      title: `${type} ${testCase.name}`,
      gridPos: { h: 10, w: 12, x: offset * 12, y: index * 10 },
      // The route below replaces the response of this query.
      datasource: { type: 'grafana-testdata-datasource' },
      targets: [{ refId: 'A', scenarioId: 'random_walk' }],
      options: type === panelTypes.core ? {} : { seriesType: 'flamegraph', legend: { showLegend: false } },
    }))
  ),
};

/** Runs in the page before Grafana: records the query response, canvas draws, tooltip changes and frames. */
const instrument = ({ quietMs, tooltipSelector }) => {
  const bench = (window.__bench = { queryAt: 0, drawAt: 0, resizeAt: 0, moveAt: 0, clickAt: 0, tipAt: 0, frames: [] });
  let dirty = false;
  let tip = '';
  for (const name of ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'drawImage']) {
    const draw = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (...args) {
      dirty = true;
      return draw.apply(this, args);
    };
  }
  let last = performance.now();
  const frame = (now) => {
    bench.frames.push(now - last);
    last = now;
    if (dirty) {
      dirty = false;
      bench.drawAt = now;
    }
    // The text, not the position: the tooltip is complete when it shows the values of the frame. A hidden tooltip
    // has no text: the ECharts panel removes it, and core empties its portal.
    const next = document.querySelector(tooltipSelector)?.textContent ?? '';
    if (next && next !== tip) {
      bench.tipAt = now;
    }
    tip = next;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const fetch = window.fetch;
  window.fetch = async (...args) => {
    const result = await fetch(...args);
    if (String(args[0]?.url ?? args[0]).includes('api/ds/query')) {
      bench.queryAt = performance.now();
    }
    return result;
  };
  window.addEventListener('resize', () => (bench.resizeAt = performance.now()), true);
  window.addEventListener('mousemove', () => (bench.moveAt = performance.now()), true);
  window.addEventListener('click', () => (bench.clickAt = performance.now()), true);
  bench.settled = (since) => !dirty && bench.drawAt > since && performance.now() - bench.drawAt > quietMs;
};

/** Do `action`, wait for the draw after the `start` event to complete, and return the time between them. */
const timeDraw = async (page, start, action) => {
  const since = await page.evaluate(() => performance.now());
  await action();
  await page.waitForFunction(
    ({ since, start }) => window.__bench[start] > since && window.__bench.settled(window.__bench[start]),
    { since, start },
    { timeout: TIMEOUT_MS }
  );
  return page.evaluate((start) => window.__bench.drawAt - window.__bench[start], start);
};

const measures = ['firstDraw', 'resize', 'range', 'hover', 'zoom', 'scroll', 'heapMb', 'canvasMb'];
const emptySamples = () => Object.fromEntries(measures.map((measure) => [measure, []]));

/** Load one panel in a new page and add its measurements to `samples`. */
const measure = async (context, testCase, panel, panelId, samples, screenshotPath) => {
  const page = await context.newPage();
  try {
    await page.addInitScript(instrument, { quietMs: QUIET_MS, tooltipSelector: TOOLTIPS[panel] });
    await page.route('**/api/ds/query*', async (route) => {
      // The delay lets the dashboard and the code of each panel load first.
      await new Promise((resolve) => setTimeout(resolve, RESPONSE_DELAY_MS));
      return route.fulfill({ contentType: 'application/json', body: response(testCase) });
    });
    // Kiosk mode hides the Grafana navigation, so the panel fills the viewport.
    const url = `${grafanaUrl}/d/${DASHBOARD_UID}/bench?orgId=1&viewPanel=${panelId}&kiosk`;
    samples.firstDraw.push(await timeDraw(page, 'queryAt', () => page.goto(url)));

    const session = await context.newCDPSession(page);
    await session.send('HeapProfiler.collectGarbage');
    samples.heapMb.push((await session.send('Runtime.getHeapUsage')).usedSize / 2 ** 20);
    // A canvas has 4 bytes for each pixel. The JavaScript heap does not include them.
    const canvasPixels = await page.evaluate(() =>
      [...document.querySelectorAll('canvas')].reduce((sum, { width, height }) => sum + width * height, 0)
    );
    samples.canvasMb.push((canvasPixels * 4) / 2 ** 20);
    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath });
    }

    // The plot is the largest canvas. Each move comes from outside the chart to the first row, because core
    // draws a chain of frames with one value as one bar in the first row. The first move is a warmup.
    const canvases = await Promise.all((await page.locator('canvas').all()).map((canvas) => canvas.boundingBox()));
    const plot = canvases
      .filter(Boolean)
      .sort((left, right) => right.width * right.height - left.width * left.height)[0];
    for (let move = 0; move < 8; move++) {
      await page.mouse.move(0, 0);
      await page.waitForTimeout(300);
      await page.evaluate(() => (window.__bench.moveAt = 0));
      await page.mouse.move(plot.x + 8 + move * 3, plot.y + ROW_HEIGHT / 2);
      const shown = await page
        .waitForFunction(() => window.__bench.moveAt > 0 && window.__bench.tipAt > window.__bench.moveAt, null, {
          timeout: HOVER_TIMEOUT_MS,
        })
        .catch(() => null);
      if (shown && move > 0) {
        samples.hover.push(await page.evaluate(() => window.__bench.tipAt - window.__bench.moveAt));
      }
      await page.waitForTimeout(200);
    }

    // A scroll of 3,000 px with the pointer on the chart, in 25 wheel events, one for each frame. The result is
    // the longest frame. A chart that is not higher than the panel does not scroll.
    await page.evaluate(() => (window.__bench.frames = []));
    for (let step = 0; step < 25; step++) {
      await page.mouse.wheel(0, 120);
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    await page.waitForTimeout(QUIET_MS);
    samples.scroll.push(await page.evaluate(() => Math.max(...window.__bench.frames)));
    await page.mouse.wheel(0, -1e6);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(QUIET_MS);

    for (const viewport of [VIEWPORTS[1], VIEWPORTS[0]]) {
      samples.resize.push(await timeDraw(page, 'resizeAt', () => page.setViewportSize(viewport)));
    }
    // The `t` `left arrow` shortcut moves the time range back, which starts a new query.
    samples.range.push(
      await timeDraw(page, 'queryAt', async () => {
        await page.keyboard.press('t');
        await page.keyboard.press('ArrowLeft');
      })
    );
    // A zoom into the frame in the second row. Core zooms with "Focus block" in the menu of the frame. Core has
    // no frame in the second row of a chain, so that case gives no core sample.
    const second = { x: plot.x + 8, y: plot.y + ROW_HEIGHT * 1.5 };
    if (panel === 'core') {
      await page.mouse.click(second.x, second.y);
      const focus = page.getByRole('menuitem', { name: 'Focus block' });
      const opened = await focus
        .waitFor({ timeout: HOVER_TIMEOUT_MS })
        .then(() => true)
        .catch(() => false);
      if (opened) {
        samples.zoom.push(await timeDraw(page, 'clickAt', () => focus.click()));
      }
    } else {
      samples.zoom.push(await timeDraw(page, 'clickAt', () => page.mouse.click(second.x, second.y)));
    }
  } finally {
    await page.close();
  }
};

const median = (values) => {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;
};

const save = await fetch(`${grafanaUrl}/api/dashboards/db`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ dashboard, overwrite: true }),
});
if (!save.ok) {
  throw new Error(`Cannot save the dashboard at ${grafanaUrl}: ${save.status} ${await save.text()}`);
}

const results = [];
const browser = await chromium.launch({ args: ['--disable-gpu'] });
try {
  const context = await browser.newContext({ viewport: VIEWPORTS[0] });
  for (const [index, testCase] of cases.entries()) {
    const result = { name: testCase.name, shape: testCase.shape, size: testCase.size };
    for (const [offset, panel] of Object.keys(panelTypes).entries()) {
      const [warmup, samples] = [emptySamples(), emptySamples()];
      try {
        // Iteration 0 is a warmup. It gives the screenshot, and its samples are not in the result.
        for (let iteration = 0; iteration <= ITERATIONS; iteration++) {
          const screenshot = iteration === 0 && path.join(outputDirectory, `${testCase.name}-${panel}.png`);
          await measure(context, testCase, panel, index * 2 + offset + 1, iteration ? samples : warmup, screenshot);
        }
        result[panel] = Object.fromEntries(measures.map((measure) => [measure, median(samples[measure])]));
      } catch (error) {
        // The samples show which measure did not complete.
        result[panel] = { error: String(error).split('\n')[0], warmup, samples };
      }
      console.error(`${testCase.name} ${panel}: ${JSON.stringify(result[panel])}`);
    }
    results.push(result);
  }
} finally {
  await browser.close();
  await fetch(`${grafanaUrl}/api/dashboards/uid/${DASHBOARD_UID}`, { method: 'DELETE' });
}

writeFileSync(path.join(outputDirectory, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
const cell = (value, digits) => (value === null ? 'n/a' : Number.isFinite(value) ? value.toFixed(digits) : 'failed');
const times = measures.slice(0, 6);
console.log('| Shape | Size | Panel | First draw | Resize | Time range | Hover | Zoom | Scroll | Heap | Canvas |');
console.log('| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const { shape, size, core, echarts } of results) {
  for (const [panel, values] of Object.entries({ Core: core, ECharts: echarts })) {
    const columns = [...times.map((measure) => `${cell(values[measure], 0)} ms`), `${cell(values.heapMb, 0)} MB`];
    console.log(`| ${shape} | ${size} | ${panel} | ${columns.join(' | ')} | ${cell(values.canvasMb, 0)} MB |`);
  }
  const ratios = measures.map((measure) =>
    echarts[measure] === null || core[measure] === null ? 'n/a' : `${cell(echarts[measure] / core[measure], 1)}x`
  );
  console.log(`| ${shape} | ${size} | Ratio | ${ratios.join(' | ')} |`);
}
console.log(`Results and screenshots: ${outputDirectory}`);
