import { expect, type Page, test } from '@playwright/test';
import { draw, fixtureSpec, readMessages, settle } from './harness';

const fixtureFrom = 1790352577294;
const fixtureTo = 1790353477294;

function controls(page: Page) {
  const app = page.frameLocator('#app');
  return {
    picker: app.getByTestId('data-testid TimePicker Open Button'),
    zoomOut: app.getByRole('button', { name: 'Zoom out time range' }),
    reset: app.getByRole('button', { name: 'Reset time range' }),
    refresh: app.getByRole('button', { name: 'Refresh' }),
    status: app.getByRole('status'),
  };
}

async function gestures(page: Page) {
  const box = (await page.frameLocator('#app').locator('[_echarts_instance_]').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const startZoom = async () => {
    await page.mouse.move(x - box.width * 0.15, y);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 4 });
  };
  const endZoom = async () => {
    await page.mouse.move(x + box.width * 0.15, y, { steps: 4 });
    await page.mouse.up();
  };
  return {
    startZoom,
    endZoom,
    zoomOut: () => page.mouse.dblclick(x, y),
    zoomIn: async () => {
      await startZoom();
      await endZoom();
    },
    /** `widths` is the length of the drag, in widths of the chart. */
    startPan: async (widths = 0.1) => {
      // The last pixels of this time chart's canvas hold the x axis labels.
      await page.mouse.move(x, box.y + box.height - 8);
      await page.mouse.down();
      await page.mouse.move(x + box.width * widths, box.y + box.height - 8, { steps: 4 });
    },
    endPan: () => page.mouse.up(),
  };
}

const refreshes = async (page: Page) =>
  (await readMessages(page)).filter((message) => message.type === 'refresh').map((message) => message.request);

async function answer(page: Page, message: Record<string, unknown>) {
  await page
    .locator('#app')
    .evaluate((iframe: HTMLIFrameElement, data) => iframe.contentWindow!.postMessage(data, '*'), message);
}

async function nextRequest(page: Page, count: number) {
  await expect.poll(() => refreshes(page)).toHaveLength(count);
  await expect(controls(page).refresh).toBeDisabled();
  const request = (await refreshes(page)).at(-1);
  expect(request).toEqual({
    id: expect.any(String),
    cause: 'timeRange',
    from: expect.any(String),
    to: expect.any(String),
  });
  return request as { id: string; from: string; to: string };
}

test('time range actions ask the App once, and a busy chart ignores more actions', async ({ page }) => {
  // contract-rule: renderer.46
  // contract-rule: renderer.78
  // contract-rule: renderer.74
  // contract-rule: renderer.75
  // contract-rule: delivery.30
  const spec = fixtureSpec('prometheus-line');
  const { requests } = await draw(page, spec);
  const ui = controls(page);
  const chart = await gestures(page);
  await expect(ui.reset).toBeDisabled();

  await chart.zoomOut();
  const wide = await nextRequest(page, 1);
  expect([wide.from, wide.to]).toEqual(['1790352127294', '1790353927294']);
  await expect(ui.zoomOut).toHaveCount(0);
  await expect(ui.reset).toBeDisabled();
  await chart.zoomIn();
  await chart.zoomOut();
  await chart.startPan();
  await chart.endPan();
  await settle(page);
  expect(await refreshes(page)).toHaveLength(1);
  await chart.startZoom();
  await answer(page, { type: 'setRefreshed', id: wide.id, ok: true });
  await expect(ui.refresh).toBeEnabled();
  await chart.endZoom();
  await settle(page);
  expect(await refreshes(page)).toHaveLength(1);

  await chart.zoomOut();
  const pickerZoom = await nextRequest(page, 2);
  expect([pickerZoom.from, pickerZoom.to]).toEqual([wide.from, wide.to]);
  await answer(page, { type: 'setRefreshed', id: pickerZoom.id, ok: true });
  await expect(ui.refresh).toBeEnabled();

  await chart.zoomIn();
  const zoomed = await nextRequest(page, 3);
  expect(Number(zoomed.from)).toBeGreaterThan(fixtureFrom);
  expect(Number(zoomed.to)).toBeLessThan(fixtureTo);
  expect(Number(zoomed.from)).toBeLessThan(Number(zoomed.to));
  await answer(page, { type: 'setRefreshed', id: zoomed.id, ok: true });
  await expect(ui.refresh).toBeEnabled();

  await chart.startPan();
  await settle(page);
  expect(await refreshes(page)).toHaveLength(3);
  await chart.endPan();
  const pan = await nextRequest(page, 4);
  expect(pan.from).toMatch(/^\d+$/);
  expect(pan.to).toMatch(/^\d+$/);
  expect(Number(pan.from)).toBeLessThan(fixtureFrom);
  expect(Number(pan.to) - Number(pan.from)).toBe(fixtureTo - fixtureFrom);
  await answer(page, { type: 'setRefreshed', id: pan.id, ok: true });

  expect(requests).toEqual([]);
});

test('time range gestures stay local without onRefresh', async ({ page }) => {
  // contract-rule: renderer.73
  const { requests } = await draw(page, fixtureSpec('prometheus-line'), { onRefresh: false });
  const ui = controls(page);
  const chart = await gestures(page);
  await chart.zoomIn();
  await expect(ui.reset).toHaveCount(0);
  await chart.startPan();
  await chart.endPan();
  await chart.zoomOut();
  await expect(ui.reset).toHaveCount(0);
  await settle(page);
  const messages = await readMessages(page);
  expect(messages.filter((m) => m.type === 'refresh' || m.type === 'error' || m.directive === 'connect-src')).toEqual(
    []
  );
  expect(requests).toEqual([]);
});

/**
 * The width of the text in the row of the x axis labels, the last 12 CSS px of the chart canvases: the count of
 * pixel columns with 4 or more drawn pixels. With no x axis label, the plot grows down into the row. A grid line or
 * a series line there is thinner than 4 pixels, and the lowest y axis label is in the first 15% of the width, which
 * is not in the count.
 */
const labelInk = (page: Page) =>
  page
    .frameLocator('#app')
    .locator('[_echarts_instance_] canvas')
    .evaluateAll((canvases: HTMLCanvasElement[]) =>
      canvases.reduce((ink, canvas) => {
        const band = Math.round((12 * canvas.height) / canvas.clientHeight);
        const left = Math.round(canvas.width * 0.15);
        const width = canvas.width - left;
        const { data } = canvas.getContext('2d')!.getImageData(left, canvas.height - band, width, band);
        const drawn = new Array<number>(width).fill(0);
        data.forEach((value, index) => {
          if (index % 4 === 3 && value > 0) {
            drawn[((index - 3) / 4) % width]++;
          }
        });
        return ink + drawn.filter((count) => count >= 4).length;
      }, 0)
    );

for (const onRefresh of [true, false]) {
  test(`the time axis keeps its labels during a pan with onRefresh=${onRefresh}`, async ({ page }) => {
    await draw(page, fixtureSpec('prometheus-line'), { onRefresh });
    const chart = await gestures(page);
    if (!onRefresh) {
      // A zoomed range has the old tick list farthest from the moved range.
      await chart.zoomIn();
      await settle(page);
    }
    const before = await labelInk(page);
    expect(before).toBeGreaterThan(0);
    // Past the last range, so no tick of that range is in the moved range.
    await chart.startPan(1);
    await settle(page);
    expect(await labelInk(page)).toBeGreaterThan(before / 2);
    // The cursor is on a time label. ECharts shows no tooltip of its own with the text of the label.
    await expect(page.frameLocator('#app').locator('[_echarts_instance_] div', { hasText: /^\d\d:\d\d$/ })).toHaveCount(
      0
    );
    await chart.endPan();
  });
}

for (const onRefresh of [true, false]) {
  test(`optional controls match the module export with onRefresh=${onRefresh}`, async ({ page }) => {
    // contract-rule: renderer.71
    // contract-rule: renderer.72
    // contract-rule: delivery.29
    await draw(page, fixtureSpec('prometheus-line'), { onRefresh });
    const module = (await readMessages(page)).find((message) => message.type === 'module');
    expect(module?.optionalControls).toEqual(['reset-with-refresh']);
    const chart = await gestures(page);
    await chart.zoomIn();
    if (onRefresh) {
      const request = await nextRequest(page, 1);
      await answer(page, { type: 'setRefreshed', id: request.id, ok: true });
      await expect(controls(page).refresh).toBeEnabled();
    }
    await expect(page.frameLocator('#app').locator('[data-viz-control]')).toHaveCount(onRefresh ? 1 : 0);
    await expect(controls(page).reset).toHaveCount(onRefresh ? 1 : 0);
    await expect(controls(page).zoomOut).toHaveCount(0);
  });
}
