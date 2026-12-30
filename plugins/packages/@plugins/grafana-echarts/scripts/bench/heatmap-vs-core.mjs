/**
 * Measure the ECharts Heatmap against the core Heatmap in a running Grafana.
 * GRAFANA_URL or GRAFANA_PORT selects the instance. An optional argument is a
 * regular expression that selects cases by name, for example `dense-1000$`. Without the `$`, the
 * expression also selects `dense-10000` and `dense-100000`.
 * With `--check`, the exit code is 1 when a measure is over its budget.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import playwright from '@playwright/test';

const { chromium } = playwright;
const grafanaUrl = process.env.GRAFANA_URL || `http://127.0.0.1:${process.env.GRAFANA_PORT || 3020}`;
const outputDirectory = mkdtempSync(path.join(tmpdir(), 'echarts-heatmap-vs-core-'));
const args = process.argv.slice(2);
const check = args.includes('--check');
const only = new RegExp(args.find((arg) => arg !== '--check') ?? '');
/** The budgets of docs/performance.md: 2x core, or for a time, no more than 50 ms longer than core. */
const BUDGET_RATIO = 2;
const BUDGET_SLACK_MS = 50;
/** `--check` fails only when a measure is over its budget by this factor, so runner noise does not fail it. */
const CHECK_MARGIN = 1.5;
const DASHBOARD_UID = 'bench-heatmap-vs-core';
const ITERATIONS = 5;
/** A draw is complete when no canvas draw call occurs for this time. */
const QUIET_MS = 500;
const TIMEOUT_MS = 180_000;
const HOVER_TIMEOUT_MS = 3_000;
const RESPONSE_DELAY_MS = 1_000;
const FROM = Date.UTC(2024, 0, 1);
const TO = FROM + 6 * 3600 * 1000;
const VIEWPORTS = [
  { width: 1200, height: 700 },
  { width: 1000, height: 600 },
];
const TOOLTIP = '[data-testid="data-testid viz-tooltip-wrapper"]';

const sizes = [
  { cells: 1_000, columns: 50, rows: 20 },
  { cells: 10_000, columns: 200, rows: 50 },
  { cells: 100_000, columns: 500, rows: 200 },
  { cells: 500_000, columns: 1000, rows: 500 },
];
const panelTypes = { core: 'heatmap', echarts: 'grafana-echartsheatmap-panel' };

/** A fixed pseudo-random value from 0 to 99, so the two panels and all iterations get the same data. */
const noise = (index) => (Math.imul(index + 1, 2654435761) >>> 16) % 100;

/**
 * The frame of each shape, as the column values of a `/api/ds/query` response.
 * https://grafana.com/developers/dataplane/heatmap
 */
const shapes = {
  // One cell for each column and row.
  dense: ({ columns, rows }, from, to) => {
    const [x, y, count] = [[], [], []];
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) {
        x.push(Math.round(from + (column * (to - from)) / columns));
        y.push(row);
        count.push(noise(column * rows + row));
      }
    }
    return { meta: { type: 'heatmap-cells' }, fields: { xMin: x, yMin: y, count } };
  },
  // Exponential buckets with their own bounds, and one bucket in four is absent.
  sparse: ({ cells, rows }, from, to) => {
    const [x, yMin, yMax, count] = [[], [], [], []];
    const step = (to - from) / (cells / (rows * 0.75));
    for (let column = 0; x.length < cells; column++) {
      for (let row = 0; row < rows && x.length < cells; row++) {
        const value = noise(column * rows + row);
        if (value % 4 !== 0) {
          x.push(Math.round(from + (column + 1) * step));
          yMin.push(1.02 ** row);
          yMax.push(1.02 ** (row + 1));
          count.push(value);
        }
      }
    }
    return { meta: { type: 'heatmap-cells' }, fields: { xMax: x, yMin, yMax, count } };
  },
  // Ten raw series with three points for each cell, so few cells are empty.
  // The panel calculates `columns` x `rows` buckets.
  calculate: ({ cells }, from, to) => {
    const points = (cells * 3) / 10;
    const fields = {
      time: Array.from({ length: points }, (_, index) => Math.round(from + (index * (to - from)) / points)),
    };
    for (let series = 0; series < 10; series++) {
      fields[`series ${series}`] = fields.time.map((_, index) => noise(series * points + index));
    }
    return { fields };
  },
};

const responses = new Map();
/** The query response body for one case and time range. */
const response = (testCase, from, to) => {
  const key = `${testCase.name}:${from}:${to}`;
  if (!responses.has(key)) {
    const { meta, fields } = shapes[testCase.shape](testCase, from, to);
    const names = Object.keys(fields);
    const schema = {
      refId: 'A',
      meta,
      fields: names.map((name) => ({ name, type: name.startsWith('x') || name === 'time' ? 'time' : 'number' })),
    };
    const frame = { schema, data: { values: names.map((name) => fields[name]) } };
    responses.set(key, JSON.stringify({ results: { A: { status: 200, frames: [frame] } } }));
  }
  return responses.get(key);
};

const cases = Object.keys(shapes)
  .flatMap((shape) => sizes.map((size) => ({ ...size, shape, name: `${shape}-${size.cells}` })))
  .filter(({ name }) => only.test(name));

/** One dashboard that has a core panel and an ECharts panel with equal options for each case. */
const dashboard = {
  uid: DASHBOARD_UID,
  title: 'Bench: ECharts Heatmap against core Heatmap',
  panels: cases.flatMap((testCase, index) =>
    Object.values(panelTypes).map((type, offset) => ({
      id: index * 2 + offset + 1,
      type,
      title: `${type} ${testCase.name}`,
      gridPos: { h: 10, w: 12, x: offset * 12, y: index * 10 },
      // The route below replaces the response of this query.
      datasource: { type: 'grafana-testdata-datasource' },
      targets: [{ refId: 'A', scenarioId: 'random_walk' }],
      options: {
        calculate: testCase.shape === 'calculate',
        calculation: {
          xBuckets: { mode: 'count', value: String(testCase.columns) },
          yBuckets: { mode: 'count', value: String(testCase.rows) },
        },
        cellGap: 1,
        color: { mode: 'scheme', scheme: 'Spectral', steps: 64 },
        tooltip: { mode: 'single', yHistogram: false },
        legend: { show: true },
      },
    }))
  ),
};

/** Runs in the page before Grafana: records the time of the query response, canvas draws, and tooltip changes. */
const instrument = ({ quietMs, tooltipSelector }) => {
  const bench = (window.__bench = { queryAt: 0, drawAt: 0, resizeAt: 0, moveAt: 0, tipAt: 0 });
  let dirty = false;
  let tip = '';
  // Only a flag for each draw call, because a 500k-cell draw makes 500k calls.
  for (const name of ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'drawImage']) {
    const draw = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (...args) {
      dirty = true;
      return draw.apply(this, args);
    };
  }
  const frame = () => {
    const now = performance.now();
    if (dirty) {
      dirty = false;
      bench.drawAt = now;
    }
    // The text, not the position: the tooltip is complete when it shows the values of the new cell.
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

const measures = ['firstDraw', 'resize', 'range', 'hover', 'heapMb'];
const emptySamples = () => Object.fromEntries(measures.map((measure) => [measure, []]));

/** Load one panel in a new page and add its measurements to `samples`. */
const measure = async (context, testCase, panelId, samples, screenshotPath) => {
  const page = await context.newPage();
  try {
    await page.addInitScript(instrument, { quietMs: QUIET_MS, tooltipSelector: TOOLTIP });
    await page.route('**/api/ds/query*', async (route) => {
      const { from, to } = route.request().postDataJSON();
      const body = response(testCase, Number(from), Number(to));
      // The delay lets the dashboard and the code of each panel load first.
      await new Promise((resolve) => setTimeout(resolve, RESPONSE_DELAY_MS));
      return route.fulfill({ contentType: 'application/json', body });
    });
    // Kiosk mode hides the Grafana navigation, so the panel fills the viewport.
    const url = `${grafanaUrl}/d/${DASHBOARD_UID}/bench?orgId=1&from=${FROM}&to=${TO}&viewPanel=${panelId}&kiosk`;
    samples.firstDraw.push(await timeDraw(page, 'queryAt', () => page.goto(url)));

    const session = await context.newCDPSession(page);
    await session.send('HeapProfiler.collectGarbage');
    samples.heapMb.push((await session.send('Runtime.getHeapUsage')).usedSize / 2 ** 20);
    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath });
    }

    // The plot is the largest canvas. The first move is a warmup.
    const canvases = await Promise.all((await page.locator('canvas').all()).map((canvas) => canvas.boundingBox()));
    const plot = canvases
      .filter(Boolean)
      .sort((left, right) => right.width * right.height - left.width * left.height)[0];
    for (let move = 0; move < 8; move++) {
      await page.evaluate(() => (window.__bench.moveAt = 0));
      await page.mouse.move(plot.x + plot.width * (0.31 + move * 0.047), plot.y + plot.height * (0.33 + move * 0.043));
      // A move to a gap between cells shows no tooltip. It gives no sample.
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
    await page.mouse.move(0, 0);

    for (const viewport of [VIEWPORTS[1], VIEWPORTS[0]]) {
      samples.resize.push(await timeDraw(page, 'resizeAt', () => page.setViewportSize(viewport)));
    }
    // The `t` `left arrow` shortcut moves the time range back, which starts a new query.
    // Grafana ignores a second shortcut that follows immediately, so there is one sample for each page.
    samples.range.push(
      await timeDraw(page, 'queryAt', async () => {
        await page.keyboard.press('t');
        await page.keyboard.press('ArrowLeft');
      })
    );
  } finally {
    await page.close();
  }
};

const median = (values) => {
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
    const result = { name: testCase.name, shape: testCase.shape, cells: testCase.cells };
    for (const [offset, panel] of Object.keys(panelTypes).entries()) {
      const [warmup, samples] = [emptySamples(), emptySamples()];
      try {
        // Iteration 0 is a warmup. It gives the screenshot, and its samples are not in the result.
        for (let iteration = 0; iteration <= ITERATIONS; iteration++) {
          const screenshot = iteration === 0 && path.join(outputDirectory, `${testCase.name}-${panel}.png`);
          await measure(context, testCase, index * 2 + offset + 1, iteration ? samples : warmup, screenshot);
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
const cell = (value, digits) => (Number.isFinite(value) ? value.toFixed(digits) : 'failed');
console.log('| Shape | Cells | Panel | First draw | Resize | Time range | Hover | Heap |');
console.log('| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |');
for (const { shape, cells, core, echarts } of results) {
  for (const [panel, values] of Object.entries({ Core: core, ECharts: echarts })) {
    const times = measures.slice(0, 4).map((measure) => `${cell(values[measure], 0)} ms`);
    console.log(`| ${shape} | ${cells} | ${panel} | ${times.join(' | ')} | ${cell(values.heapMb, 0)} MB |`);
  }
  const ratios = measures.map((measure) => `${cell(echarts[measure] / core[measure], 1)}x`);
  console.log(`| ${shape} | ${cells} | Ratio | ${ratios.join(' | ')} |`);
}
console.log(`Results and screenshots: ${outputDirectory}`);

if (check) {
  // Written as "not in budget", so a measure with no result (NaN) fails.
  const over = (measure, core, echarts) =>
    !(
      echarts <= core * BUDGET_RATIO * CHECK_MARGIN ||
      (measure !== 'heapMb' && echarts - core <= BUDGET_SLACK_MS * CHECK_MARGIN)
    );
  const failures = results.flatMap(({ name, core, echarts }) =>
    measures
      .filter((measure) => over(measure, core[measure], echarts[measure]))
      .map((measure) => `${name} ${measure}: ECharts ${cell(echarts[measure], 0)}, core ${cell(core[measure], 0)}`)
  );
  if (failures.length > 0 || results.length === 0) {
    console.error(`Over budget (${BUDGET_RATIO}x core, with a margin of ${CHECK_MARGIN}x), or no result:`);
    console.error(failures.join('\n') || 'No case has this name.');
    process.exitCode = 1;
  }
}
