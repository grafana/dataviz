import { expect, type Page, test } from '@playwright/test';

import { cases } from '../src/examples/catalog.ts';

const timed = /^Rendered in [\d.]+ ms/;
const withoutWarmup = /^Rendered in [\d.]+ ms$/;

async function select(page: Page, label: string, description?: string) {
  const picker = page.getByRole('combobox', { name: 'Scenario' });
  await picker.click();
  await picker.fill(label);
  const choices = page.getByRole('option').filter({ has: page.getByText(label, { exact: true }) });
  await (description ? choices.filter({ hasText: description }) : choices).click();
}

async function ready(page: Page) {
  await expect(page.locator('[data-viz-state]')).toHaveAttribute('data-viz-state', 'ready');
  await expect(page.getByRole('status')).toHaveText(timed);
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-12T14:00:00Z') });
  await page.goto('./');
  await ready(page);
});

for (const scenario of cases) {
  test(`${scenario.group} / ${scenario.label}`, async ({ page }) => {
    const initial = page.url();
    await select(page, scenario.label, scenario.description);
    if (scenario !== cases[0]) {
      await expect(page).not.toHaveURL(initial);
    }
    await expect(page.getByRole('combobox', { name: 'Scenario' })).toHaveValue(scenario.label);
    if (scenario.label === 'Empty result') {
      await expect(page.getByRole('status')).toHaveText('No data');
    } else {
      await ready(page);
    }
    const info = page.getByRole('button', { name: 'Panel description' });
    await expect(info).toBeVisible();
    if (scenario.context) {
      await expect(page.getByRole('link', { name: scenario.context.source })).toHaveCount(0);
      await info.hover();
      await expect(page.getByRole('tooltip')).toContainText(scenario.context.text);
      await expect(page.getByRole('link', { name: scenario.context.source })).toHaveAttribute(
        'href',
        scenario.context.href
      );
    }
  });
}

test('a compact link opens the edited panel and theme in a fresh tab and resets cleanly', async ({ page, context }) => {
  await select(page, 'Active gateways');
  await expect(page).toHaveURL((url) => url.searchParams.get('scenario') === 'gauge-active-gateways');
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get('theme') === 'light');
  const original = page.url();
  const editor = page.locator('.cm-content');
  await editor.click();
  // biome-ignore lint/security/noSecrets: Playwright keyboard shortcut.
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.press('End');
  await page.keyboard.insertText('"title":"Gateways Δ",');
  await expect(page).toHaveURL((url) => url.hash.startsWith('#edit='));
  expect(page.url().length).toBeLessThan(250);
  const shared = await context.newPage();
  await shared.goto(page.url());
  await ready(shared);
  await expect(shared.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible();
  await expect(shared.locator('.cm-content')).toContainText('Gateways Δ');
  await expect(shared.getByRole('img', { name: 'London: 8 / 8; Tokyo: 7 / 8' })).toBeVisible();
  await shared.getByRole('button', { name: 'Reset example' }).click();
  await expect(shared).toHaveURL(original);
  await expect(shared.locator('.cm-content')).not.toContainText('Gateways Δ');
});

function frame(value: number) {
  return {
    schema: {
      refId: 'A',
      fields: [
        { name: 'Time', type: 'time' },
        { name: 'Queue size', type: 'number' },
      ],
    },
    data: {
      values: [
        [1700000000000, 1700000060000],
        [10, value],
      ],
    },
  };
}

async function openSnapshot(page: Page) {
  await page.getByRole('button', { name: 'Edit or paste data' }).click();
  const input = page.getByRole('textbox', { name: 'Data JSON' });
  await expect(input).toBeVisible();
  return input;
}

test('Inspect data survives reload, stays out of requests and clears on scenario change', async ({ page }) => {
  const input = await openSnapshot(page);
  await input.fill(JSON.stringify([frame(72)]));
  await page.getByRole('button', { name: 'Apply data' }).click();
  await expect(page).toHaveURL((url) => url.hash.startsWith('#data='));
  const request = page.waitForRequest((r) => r.isNavigationRequest());
  await page.reload();
  expect(new URL((await request).url()).search).toBe('?scenario=line-service-traffic&theme=dark');
  await ready(page);
  const restored = JSON.parse(await (await openSnapshot(page)).inputValue());
  expect(restored.results.A.frames).toEqual([frame(72)]);
  expect(restored.range).toEqual({ from: 1700000000000, to: 1700000060000 });
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.clock.setFixedTime(new Date('2026-01-12T14:00:00Z'));
  await select(page, '100k points');
  await expect(page).toHaveURL((url) => url.searchParams.get('scenario') === 'line-100k-points');
  await ready(page);
  const link = new URL(page.url());
  expect(link.hash).toBe('');
  expect(link.searchParams.get('to')).toBe(String(Date.parse('2026-01-12T14:00:00Z')));
  await page.clock.setFixedTime(new Date('2026-01-13T14:00:00Z'));
  await page.reload();
  await ready(page);
  await expect(page).toHaveURL(link.href);
});

test('a damaged share link offers a working route back to the default view', async ({ page }) => {
  await page.goto('./#data=invalid');
  await expect(page.getByRole('alert')).toContainText('Could not open');
  await page.getByRole('link', { name: 'Open the default scenario' }).click();
  await ready(page);
  await expect(page).toHaveURL((url) => url.searchParams.get('scenario') === 'line-service-traffic');
});

test('a chart profile loads when it is opened and links its functions to the recorded commit', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.reload();
  await ready(page);
  expect(requests.filter((url) => url.includes('/profiles/'))).toEqual([]);

  await page.route('**/profiles/sankey.json', (route) => route.abort(), { times: 1 });
  await select(page, 'sankey');
  await expect(page.getByRole('alert')).toContainText('Could not load sankey');
  await select(page, 'sankey');
  await expect(page).toHaveURL((url) => url.searchParams.get('scenario') === 'flamegraph-sankey');
  await ready(page);
  await expect(page.getByRole('alert')).toHaveCount(0);

  // The fixture is e2e/profiles/sankey.json.
  const repository = 'https://github.com/grafana/dataviz';
  const commit = '18d6f9cae0000000000000000000000000000000';
  await expect(page.getByText('Recorded 1/11/2026, 5:43:00 AM')).toBeVisible();
  await expect(page.getByRole('link', { name: '18d6f9cae' })).toHaveAttribute('href', `${repository}/commit/${commit}`);
  const source = `${repository}/blob/${commit}/plugins/packages/@plugins/grafana-echarts/src`;
  await expect(page.getByRole('link', { name: 'draw lib/echarts/a.ts:3' })).toHaveAttribute(
    'href',
    `${source}/lib/echarts/a.ts#L3`
  );
  await expect(page.getByRole('link', { name: 'Panel modules/relations/module.tsx:12' })).toHaveAttribute(
    'href',
    `${source}/modules/relations/module.tsx#L12`
  );
  await expect(page.getByRole('link', { name: 'setOption' })).toHaveCount(0);
  // A compiler helper has its time and the time of its callback, but no source.
  await expect(page.getByRole('row').filter({ hasText: 'hierarchy_object_spread_props' })).toContainText('50 µs');
  await expect(page.locator('a[href*="b.ts"]')).toHaveCount(0);

  await page.reload();
  await ready(page);
  await expect(page.getByRole('link', { name: 'draw lib/echarts/a.ts:3' })).toBeVisible();
});

test('a slow chart profile does not replace a later selection', async ({ page }) => {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/profiles/sankey.json', async (route) => {
    await released;
    await route.continue();
  });
  const response = page.waitForResponse('**/profiles/sankey.json');
  await select(page, 'sankey');
  await select(page, 'Latency spike');
  await expect(page).toHaveURL((url) => url.searchParams.get('scenario') === 'line-latency-spike');
  release();
  await (await response).finished();
  // Two frames, so that the page can use the response.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.getByRole('combobox', { name: 'Scenario' })).toHaveValue('Latency spike');
  await expect(page).toHaveURL((url) => url.searchParams.get('scenario') === 'line-latency-spike');
});

test('reset discards pasted data after reopening a shared link', async ({ page }) => {
  const original = JSON.parse(await (await openSnapshot(page)).inputValue());
  await page.locator('#data').fill(JSON.stringify(frame(72)));
  await page.getByRole('button', { name: 'Apply data' }).click();
  await expect(page).toHaveURL((url) => url.hash.startsWith('#data='));
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Reset example' }).click();
  await expect(page).toHaveURL((url) => !url.hash);
  await ready(page);
  const restored = JSON.parse(await (await openSnapshot(page)).inputValue());
  expect(restored.results.A.frames[0].schema).toEqual(original.results.A.frames[0].schema);
  await expect(page).toHaveURL((url) => !url.hash);
});

test('large snapshots open empty and still accept pasted frames', async ({ page }) => {
  await select(page, '500k dense cells');
  await ready(page);
  const input = await openSnapshot(page);
  await expect(input).toHaveValue('');
  await expect(page.getByText('This snapshot is too large', { exact: false })).toBeVisible();
  await input.fill(JSON.stringify(frame(72)));
  await page.getByRole('button', { name: 'Apply data' }).click();
  await expect(page).toHaveURL((url) => url.hash.startsWith('#data='));
  expect(JSON.parse(await (await openSnapshot(page)).inputValue()).results.A.frames).toEqual([frame(72)]);
});

test('only the first successful draw of each visualization reports a warm-up', async ({ page }) => {
  const status = page.getByRole('status');
  await expect(status).toContainText('ms warm-up');
  await select(page, 'Latency spike');
  await expect(page).toHaveURL((url) => url.searchParams.get('scenario') === 'line-latency-spike');
  await expect(status).toHaveText(withoutWarmup);
  await select(page, 'Regional orders');
  await expect(status).toContainText('ms warm-up');
});

test('the preview tooltip follows panel.description through edits and reloads', async ({ page }) => {
  const editor = page.locator('.cm-content');
  const info = page.getByRole('button', { name: 'Panel description' });
  const panel = { type: 'grafana-echartscartesian-panel', options: { seriesType: 'line' } };
  const edit = async (description?: string) => {
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(JSON.stringify({ specVersion: 1, panel: { ...panel, description } }));
  };
  await edit('Peak traffic <b>at noon</b>');
  await expect(page).toHaveURL((url) => url.hash.startsWith('#edit='));
  await page.reload();
  await ready(page);
  await info.focus();
  await expect(page.getByRole('tooltip')).toHaveText('Peak traffic <b>at noon</b>');
  await edit();
  await expect(info).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset example' }).click();
  await info.hover();
  await expect(page.getByRole('tooltip')).toContainText('Requests per second by service');
});

test('resize panes, restore sizes on reload and reset with double-click', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const editor = page.getByRole('separator', { name: 'Resize editor' });
  const preview = page.getByRole('separator', { name: 'Resize preview' });
  const bounds = async () =>
    page.locator('[data-viz-state]').evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const before = await bounds();
  await editor.hover();
  await page.mouse.down();
  const rect = await editor.boundingBox();
  if (!rect) {
    throw new Error('Missing editor handle');
  }
  await page.mouse.move(rect.x + 90, rect.y + 60);
  await page.mouse.up();
  await preview.focus();
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => (await bounds()).width).toBeLessThan(before.width - 60);
  await expect.poll(async () => (await bounds()).height).toBeLessThan(before.height);
  await page.keyboard.up('ArrowUp');
  const resized = await bounds();
  await page.reload();
  await ready(page);
  await expect.poll(bounds).toEqual(resized);
  await editor.dblclick();
  await preview.dblclick();
  await expect.poll(bounds).toEqual(before);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(editor).toBeHidden();
  await expect(preview).toBeHidden();
  await expect(page.locator('[data-viz-state]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
