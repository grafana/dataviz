// The Renderer in `<iframe sandbox="allow-scripts">` with the default CSP of MCP Apps and the network blocked
// (`renderer.6`, `renderer.7`, `renderer.8`). Build first: `pnpm run build:renderer && pnpm run build:renderer-harness`.
import { expect, type Page, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { draw, fixtureSets, fixtureSpec, fixtureState, type Message, readMessages, settle } from './harness';

/**
 * CSP reports that the Renderer does not cause. The `@grafana/data` bundle of the App tests `new Function('')` in a
 * try/catch to see if eval works (a feature probe of a bundled schema library). The probe is blocked and caught:
 * nothing breaks.
 */
const isPeerEvalProbe = (m: Message) => m.directive === 'script-src' && m.blocked === 'eval';

/**
 * An icon request of `@grafana/ui` `Icon`: `react-inlinesvg` fetches the SVG when the icon cache has no entry for its
 * URL. `connect-src 'none'` blocks the fetch, so it is a CSP report, not a request of the page.
 */
const isIconFetch = (m: Message) =>
  m.type === 'csp' && typeof m.blocked === 'string' && m.blocked.includes('/public/build/img/icons/');

/** The icons that the iframe requested up to now, as `<dir>/<name>`: add each one to `src/renderer/iconList.json`. */
const iconRequests = async (page: Page) =>
  (await readMessages(page)).filter(isIconFetch).map((m) => String(m.blocked).replace(/^.*\/icons\/|\.svg$/g, ''));

for (const set of ['prometheus-line', 'smoke-geomap']) {
  test(`${set}: draws in the sandbox with no request, no CSP violation and no error`, async ({ page }) => {
    // contract-rule: delivery.1
    // contract-rule: renderer.6
    // contract-rule: renderer.7
    const { requests, of, states } = await draw(page, fixtureSpec(set));
    expect(states.at(-1)).toEqual(fixtureState(set));
    expect(requests).toEqual([]);
    expect(of('csp').filter((m) => !isPeerEvalProbe(m))).toEqual([]);
    expect(of('error')).toEqual([]);
  });
}

// `delivery.8`: the harness App fills the icon cache from `icons.json`, as the App does. Then each fixture set draws in
// the states of the rule, with no icon request. The check finds only the icons of these states.
const NARROW = { width: 480, height: 400 };
for (const set of fixtureSets()) {
  test(`${set}: no icon request with no onRefresh, below 769 px wide, and with toolbarStart`, async ({ page }) => {
    // contract-rule: delivery.8
    // Below 769 px, the toolbar buttons of `@grafana/ui` show only their icon.
    const states = [
      { onRefresh: false },
      { size: NARROW },
      { toolbarStart: true },
      { toolbarStart: true, onRefresh: false },
      { toolbarStart: true, size: NARROW },
    ];
    for (const options of states) {
      await page.unrouteAll();
      await draw(page, fixtureSpec(set), options);
      expect(await iconRequests(page), JSON.stringify(options)).toEqual([]);
    }
  });

  test(`${set}: with toolbarStart at 480 px, Refresh is in the frame and the chart fits in el`, async ({ page }) => {
    // contract-rule: renderer.81
    // contract-rule: renderer.83
    // jsdom has no layout, so this checks the toolbar in Chromium.
    await draw(page, fixtureSpec(set), { toolbarStart: true, size: NARROW });
    const frame = (await page.locator('#app').boundingBox())!;
    const refresh = (await page
      .frameLocator('#app')
      .getByRole('button', { name: /refresh/i })
      .boundingBox())!;
    expect(refresh.x).toBeGreaterThanOrEqual(frame.x);
    expect(refresh.x + refresh.width).toBeLessThanOrEqual(frame.x + frame.width);
    const bottoms = await page
      .frameLocator('#app')
      .locator('#root')
      .evaluate((root) => ({
        // In the root of the Renderer, the box of the chart is after the toolbar and the title.
        chart: root.firstElementChild!.lastElementChild!.getBoundingClientRect().bottom,
        root: root.getBoundingClientRect().bottom,
      }));
    expect(bottoms.chart).toBeLessThanOrEqual(bottoms.root);
  });

  test(`${set}: no icon request with onRefresh, a tooltip, a legend menu and the time picker open`, async ({
    page,
  }) => {
    // contract-rule: delivery.8
    // The zoom controls show with no interaction, for the families that have them.
    await draw(page, fixtureSpec(set), { onMessage: true });
    expect(await iconRequests(page)).toEqual([]);
    const app = page.frameLocator('#app');
    const box = (await page.locator('#app').boundingBox())!;
    // A tooltip opens on hover over the middle of the chart, and a click there pins it. Not each chart has a data
    // point in the middle, so not each set gets a tooltip.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await settle(page);
    await page.keyboard.press('Escape');
    // The legend menu: the color picker of a series opens from its color icon.
    const seriesIcon = app.getByTestId('series-icon').first();
    if ((await seriesIcon.count()) > 0) {
      await seriesIcon.click();
      await settle(page);
      await page.keyboard.press('Escape');
    }
    const timePicker = app.getByTestId('data-testid TimePicker Open Button');
    if ((await timePicker.count()) > 0) {
      await timePicker.click();
      // The calendar of the Absolute tab has its own icons.
      await app.getByRole('tab', { name: 'Absolute', exact: true }).click();
      await app.getByRole('button', { name: 'Open calendar' }).first().click();
      await expect(app.getByRole('dialog', { name: 'Calendar' })).toBeVisible();
      await settle(page);
    }
    expect(await iconRequests(page)).toEqual([]);
  });
}

// `delivery.41`: the check of `delivery.31` with `toolbarEnd`, on one set with a time range.
for (const set of ['prometheus-line']) {
  test(`${set}: with a wide toolbarEnd at 480 px, it keeps its width at the end and toolbarStart gives up width`, async ({
    page,
  }) => {
    // contract-rule: renderer.113
    // contract-rule: delivery.41
    await draw(page, fixtureSpec(set), { toolbarStart: true, toolbarEnd: 350, size: NARROW });
    const frame = (await page.locator('#app').boundingBox())!;
    const app = page.frameLocator('#app');
    const refresh = (await app.getByRole('button', { name: /refresh/i }).boundingBox())!;
    const end = (await app.getByTestId('app-Save').boundingBox())!;
    const start = (await app.getByTestId('renderer-toolbar-start').boundingBox())!;
    expect(end.width).toBe(350);
    expect(end.x).toBeGreaterThanOrEqual(refresh.x + refresh.width);
    expect(end.x + end.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(refresh.x).toBeGreaterThanOrEqual(frame.x);
    expect(start.width).toBeLessThan(frame.width - 350);
  });

  test(`${set}: with a toolbarEnd wider than el, the time controls show in full on one row`, async ({ page }) => {
    // contract-rule: renderer.113
    // contract-rule: delivery.41
    await draw(page, fixtureSpec(set), { toolbarStart: true, toolbarEnd: 700, size: NARROW });
    const frame = (await page.locator('#app').boundingBox())!;
    const app = page.frameLocator('#app');
    const refresh = (await app.getByRole('button', { name: /refresh/i }).boundingBox())!;
    const picker = (await app.getByTestId(/TimePicker Open Button/i).boundingBox())!;
    const end = (await app.getByTestId('renderer-toolbar-end').boundingBox())!;
    expect(picker.x).toBeGreaterThanOrEqual(frame.x);
    expect(refresh.x + refresh.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(end.x).toBeGreaterThanOrEqual(refresh.x + refresh.width);
    expect(end.x + end.width).toBeLessThanOrEqual(frame.x + frame.width);
    // One row: the controls and the slot share a line.
    expect(Math.abs(refresh.y + refresh.height / 2 - (end.y + end.height / 2))).toBeLessThan(2);
  });

  test(`${set}: with a wide toolbarEnd, the message of a failed refresh keeps a part of its width`, async ({
    page,
  }) => {
    // contract-rule: renderer.113
    // contract-rule: delivery.41
    await draw(page, fixtureSpec(set), { toolbarStart: true, toolbarEnd: 350, size: NARROW });
    const app = page.frameLocator('#app');
    const status = app.getByRole('status');
    await app.getByRole('button', { name: /refresh/i }).click();
    const refresh = async () => (await readMessages(page)).find((m) => m.type === 'refresh');
    await expect.poll(refresh).toBeDefined();
    const { id } = (await refresh())!.request as { id: string };
    await page.evaluate(
      (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
      { type: 'setRefreshed', id, ok: false, error: 'boom' }
    );
    await expect(status).toHaveText('Refresh failed: boom');
    const message = (await status.boundingBox())!;
    const full = await status.evaluate((node) => node.scrollWidth);
    const end = (await app.getByTestId('renderer-toolbar-end').boundingBox())!;
    // The message gives up width together with `toolbarEnd`, not before it.
    expect(message.width).toBeGreaterThan(full / 2);
    expect(end.width).toBeLessThan(350);
  });
}

test('the delivery.8 interactions reach their states', async ({ page }) => {
  // The test above passes with no icon request if an interaction opens nothing. This set has each control.
  await draw(page, fixtureSpec('prometheus-line'), { onMessage: true });
  const app = page.frameLocator('#app');
  const box = (await page.locator('#app').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  // A count, not a visible check: with no icon, the close button has no size.
  await expect(app.getByRole('button', { name: 'Close' })).toHaveCount(1);
  const askInChat = app.getByRole('button', { name: 'Ask in chat' });
  const widths = await askInChat.evaluate((button) => ({
    button: button.getBoundingClientRect().width,
    footer: button.parentElement!.getBoundingClientRect().width,
  }));
  expect(widths.button).toBeLessThan(widths.footer);
  await expect(askInChat.locator('..')).toHaveCSS('padding', '8px');
  await askInChat.click();
  await settle(page);
  expect((await readMessages(page)).filter((message) => message.type === 'message')).toHaveLength(1);
  expect(await iconRequests(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await app.getByTestId('series-icon').first().click();
  await expect(app.getByTestId('data-testid Tab Colors')).toBeVisible();
  await page.keyboard.press('Escape');
  await app.getByTestId('data-testid TimePicker Open Button').click();
  await app.getByRole('tab', { name: 'Absolute', exact: true }).click();
  await expect(app.getByRole('button', { name: 'Apply time range', exact: true })).toBeVisible();
  await app.getByRole('button', { name: 'Open calendar' }).first().click();
  await expect(app.getByRole('dialog', { name: 'Calendar' })).toBeVisible();
});

test('the manifest gives the version and the specVersions of the built bundle', async ({ page }) => {
  // contract-rule: delivery.2
  const manifestPath = path.join(__dirname, '..', 'dist-renderer', 'renderer.manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const { of } = await draw(page, fixtureSpec('smoke-timeseries'));
  expect(of('module')).toEqual([
    { type: 'module', version: manifest.version, specVersions: manifest.specVersions, optionalControls: [] },
  ]);
});

test('localStorage is blocked in the sandbox, and the chart still draws', async ({ page }) => {
  // contract-rule: renderer.8
  // The probe reads `localStorage` before the App script runs. The test App then defines the property, as
  // `renderer.112` says the App does, because the peers read it when they load.
  const { of, states } = await draw(page, fixtureSpec('smoke-timeseries'));
  expect(of('storage')).toEqual([{ type: 'storage', readable: false, name: 'SecurityError' }]);
  expect(states.at(-1)).toEqual({ state: 'ready', notices: [] });
});

test('with no localStorage property from the App, the Renderer does not load', async ({ page }) => {
  // The limit of the Table view spike: the bundle imports TableNG, and its module reads `localStorage` when it loads.
  // `draw` waits for `idle`, which does not come: the App script stops at the `SecurityError`.
  await expect(draw(page, fixtureSpec('smoke-timeseries'), { storageShim: false })).rejects.toThrow();
  const messages = await readMessages(page);
  expect(messages.filter((m) => m.type === 'state')).toEqual([]);
  expect(messages.filter((m) => m.type === 'error')).toEqual([
    { type: 'error', message: expect.stringContaining("SecurityError: Failed to read the 'localStorage' property") },
  ]);
});

test('a geo layer that needs the network is not fetched, and gives its notice', async ({ page }) => {
  // contract-rule: state.11
  const spec = fixtureSpec('smoke-geomap');
  (spec.panel as Record<string, unknown>).options = {
    basemap: { type: 'default', name: 'Layer 0' },
    layers: [
      { type: 'markers', name: 'Layer 1' },
      { type: 'geojson', name: 'States', config: { src: 'public/maps/usa-states.geojson' } },
    ],
  };
  const { requests, states } = await draw(page, spec);
  expect(requests).toEqual([]);
  expect(states.at(-1)).toEqual({
    state: 'ready',
    notices: [
      {
        code: 'geo-map-tiles',
        message:
          'Map layer Layer 0 (default) needs map tiles from the network. The vector basemap is drawn in its place.',
      },
      {
        code: 'geo-offline-file',
        message: 'Map layer States: public/maps/usa-states.geojson is not available offline.',
      },
    ],
  });
});

test('a refresh asks the App, and the result shows in the sandbox', async ({ page }) => {
  // contract-rule: refresh.2
  const { requests } = await draw(page, fixtureSpec('smoke-timeseries'));
  const app = page.frameLocator('#app');
  await app.getByRole('button', { name: 'Refresh' }).click();
  const refreshes = () =>
    page.evaluate(() => (window as unknown as { messages: Message[] }).messages.filter((m) => m.type === 'refresh'));
  await expect.poll(refreshes).toEqual([{ type: 'refresh', request: { id: expect.any(String), cause: 'refresh' } }]);
  const { id } = (await refreshes())[0].request as { id: string };
  await page.evaluate(
    (refreshId) =>
      document
        .querySelector<HTMLIFrameElement>('#app')!
        .contentWindow!.postMessage({ type: 'setRefreshed', id: refreshId, ok: false, error: 'boom' }, '*'),
    id
  );
  await expect(app.getByRole('status')).toHaveText('Refresh failed: boom');
  expect(requests).toEqual([]);
});

test('the icons load with no network request', async ({ page }) => {
  // contract-rule: renderer.7
  await draw(page, fixtureSpec('smoke-timeseries'));
  expect(await iconRequests(page)).toEqual([]);
  // A filled icon cache draws the SVG, not the empty `loader` element of `Icon`.
  await expect(page.frameLocator('#app').getByTestId('icon-sync').locator('path')).not.toHaveCount(0);
});

test('the icon of a notice of the App loads with no network request', async ({ page }) => {
  // contract-rule: renderer.7
  const spec = fixtureSpec('smoke-timeseries');
  spec.notices = [{ code: 'options-dropped', message: 'Some options were dropped.' }];
  await draw(page, spec);
  await expect(page.frameLocator('#app').getByTestId('icon-info-circle').locator('path')).not.toHaveCount(0);
  expect(await iconRequests(page)).toEqual([]);
});

test('the icon of a busy Refresh button loads with no network request', async ({ page }) => {
  // contract-rule: renderer.7
  await draw(page, fixtureSpec('smoke-timeseries'));
  const app = page.frameLocator('#app');
  // The harness App does not answer the refresh, so the button stays busy.
  await app.getByRole('button', { name: 'Refresh' }).click();
  await expect(app.getByTestId('icon-spinner').locator('path')).not.toHaveCount(0);
  expect(await iconRequests(page)).toEqual([]);
});

test('a label with HTML comment and script markup gets to the Renderer as text', async ({ page }) => {
  // The page puts the spec in a `<script>` element, so its escapes must give back the same JSON.
  const label = '<!-- </script><script>alert(5)</script> -->';
  const spec = JSON.stringify(fixtureSpec('hostile-label')).replaceAll('<img src=x onerror=alert(1)>', label);
  const { of, states } = await draw(page, JSON.parse(spec));
  expect(of('error')).toEqual([]);
  expect(states.at(-1)).toEqual(fixtureState('hostile-label'));
  await expect(page.frameLocator('#app').locator('button', { hasText: label })).toHaveCount(1);
});

test('the text of the panel has the theme color, also in a button (a legend label)', async ({ page }) => {
  // contract-rule: renderer.11
  await draw(page, fixtureSpec('prometheus-line'), { globalStyles: false });
  const app = page.frameLocator('#app');
  // The refreshed dark theme uses ink150 for `text.primary`. A browser gives a button black text with no reset.
  await expect(app.locator('button', { hasText: /^\/api\/annotations$/ })).toHaveCSS('color', 'rgb(201, 206, 212)');
});

test('the panel title uses 14px medium text', async ({ page }) => {
  const spec = fixtureSpec('prometheus-line');
  (spec.panel as Record<string, unknown>).title = 'Panel title';
  await draw(page, spec);
  const title = page.frameLocator('#app').getByRole('heading', { name: 'Panel title' });
  await expect(title).toHaveCSS('font-size', '14px');
  await expect(title).toHaveCSS('font-weight', '500');
});
