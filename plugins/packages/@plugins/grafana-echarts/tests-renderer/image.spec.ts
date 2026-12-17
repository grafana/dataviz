// `toImage` of the handle, in the sandbox of `renderer.6` (`renderer.90` to `renderer.95`, `delivery.32`).
import { expect, type Page, test } from '@playwright/test';
import constants from '@grafana/viz-contract/registry/constants.json';

import { draw, fixtureSpec, type HarnessOptions, type Message, readMessages } from './harness';

const SCALE = constants.imageScale.value;
const MAX_SIDE = constants.maxImageSidePx.value;
const SIZE = { width: 640, height: 400 };
const NO_TOOLBAR: HarnessOptions = { onRefresh: false, size: SIZE };

interface ImageMessage extends Message {
  image?: { data: string; width: number; height: number };
  error?: string;
}

let calls = 0;

/** Calls `toImage` in the iframe, then `update` or `destroy` in the same task, and waits for the promise to settle. */
async function toImage(page: Page, then?: 'update' | 'update-late' | 'destroy'): Promise<ImageMessage> {
  const id = ++calls;
  await page.evaluate(
    (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
    { type: 'toImage', id, then }
  );
  const settled = async () => (await readMessages(page)).find((m) => m.type === 'image' && m.id === id);
  await expect.poll(settled).toBeDefined();
  return (await settled()) as ImageMessage;
}

/** The size in the header of a PNG. It fails if `data` is not a PNG as base64 with no data URL prefix. */
function pngSize(data: string) {
  expect(data).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
  const bytes = Buffer.from(data, 'base64');
  // https://www.w3.org/TR/png-3/#3PNGsignature, https://www.w3.org/TR/png-3/#11IHDR
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * For each box of the PNG, the count of pixels that do not have the color of the top left pixel (the background).
 * Also that color, and the lowest alpha of the PNG. A box is in CSS pixels of the chart.
 */
const readImage = (page: Page, data: string, boxes: Box[]) =>
  page.evaluate(
    async ({ data, boxes, scale }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const all = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let minAlpha = 255;
      for (let i = 3; i < all.length; i += 4) {
        minAlpha = Math.min(minAlpha, all[i]);
      }
      const ink = boxes.map((box) => {
        const part = context.getImageData(box.x * scale, box.y * scale, box.width * scale, box.height * scale).data;
        let count = 0;
        for (let i = 0; i < part.length; i += 4) {
          if (part[i] !== all[0] || part[i + 1] !== all[1] || part[i + 2] !== all[2]) {
            count++;
          }
        }
        return count;
      });
      return { ink, minAlpha, background: `rgb(${all[0]}, ${all[1]}, ${all[2]})` };
    },
    { data, boxes, scale: SCALE }
  );

/** The mean color of each box of a PNG. `scale` is the count of PNG pixels for each CSS pixel of a box. */
const meanColors = (page: Page, data: string, boxes: Box[], scale: number) =>
  page.evaluate(
    async ({ data, boxes, scale }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      return boxes.map((box) => {
        const part = context.getImageData(box.x * scale, box.y * scale, box.width * scale, box.height * scale).data;
        const sum = [0, 0, 0];
        for (let i = 0; i < part.length; i += 4) {
          sum.forEach((_, channel) => (sum[channel] += part[i + channel]));
        }
        return sum.map((channel) => Math.round(channel / (part.length / 4)));
      });
    },
    { data, boxes, scale }
  );

/** Scrolls the legend to its end, down and sideways. Gives its scroll, and its box on screen without the scrollbars. */
const scrollLegend = (page: Page) =>
  page
    .frameLocator('#app')
    .locator('[data-testid="series-icon"]')
    .first()
    .evaluate((icon) => {
      let legend = icon.parentElement!;
      while (legend.scrollHeight <= legend.clientHeight) {
        legend = legend.parentElement!;
      }
      legend.scrollTo({ left: legend.scrollWidth, top: legend.scrollHeight });
      const { x, y } = legend.getBoundingClientRect();
      const box = { x, y, width: legend.clientWidth, height: legend.clientHeight };
      return { left: legend.scrollLeft, top: legend.scrollTop, box };
    });

test('toImage gives a PNG of the size of el times imageScale', async ({ page }) => {
  // contract-rule: delivery.32
  // contract-rule: renderer.90
  // contract-rule: renderer.93
  await draw(page, fixtureSpec('prometheus-line'), NO_TOOLBAR);
  const { image, error } = await toImage(page);
  expect(error).toBeUndefined();
  expect(image).toMatchObject({ width: SIZE.width * SCALE, height: SIZE.height * SCALE });
  expect(pngSize(image!.data)).toEqual({ width: image!.width, height: image!.height });
});

test('the longer side of the image is not longer than maxImageSidePx', async ({ page }) => {
  // contract-rule: delivery.32
  // contract-rule: renderer.93
  const size = { width: Math.ceil(MAX_SIDE / SCALE) + 200, height: 300 };
  await draw(page, fixtureSpec('prometheus-line'), { onRefresh: false, size });
  const { image } = await toImage(page);
  expect(pngSize(image!.data)).toEqual({ width: image!.width, height: image!.height });
  expect(image!.width).toBeLessThanOrEqual(MAX_SIDE);
  expect(image!.width).toBeGreaterThanOrEqual(MAX_SIDE - 1);
  expect(Math.abs(image!.height - (size.height * MAX_SIDE) / size.width)).toBeLessThanOrEqual(1);
});

for (const set of ['no-data', 'error-all-queries-failed']) {
  test(`${set}: toImage rejects when the state is not ready`, async ({ page }) => {
    // contract-rule: delivery.32
    // contract-rule: renderer.94
    await draw(page, fixtureSpec(set), NO_TOOLBAR);
    expect((await toImage(page)).error).toEqual(expect.any(String));
  });
}

test('toImage rejects with update or destroy in the same task, and after destroy', async ({ page }) => {
  // contract-rule: delivery.32
  // contract-rule: renderer.94
  await draw(page, fixtureSpec('prometheus-line'), NO_TOOLBAR);
  expect((await toImage(page, 'update')).error).toEqual(expect.any(String));
  await expect.poll(async () => (await toImage(page)).image).toBeDefined();
  // An `update` in a later task, while `toImage` makes the image.
  expect((await toImage(page, 'update-late')).error).toEqual(expect.any(String));
  // After the chart of the `update` is ready, `toImage` works again.
  await expect.poll(async () => (await toImage(page)).image).toBeDefined();
  expect((await toImage(page, 'destroy')).error).toEqual(expect.any(String));
  expect((await toImage(page)).error).toEqual(expect.any(String));
});

for (const theme of ['dark', 'light']) {
  test(`${theme}: the image shows the title, the chart, the legend and the notices, and not the toolbar`, async ({
    page,
  }, testInfo) => {
    // contract-rule: renderer.91
    // contract-rule: renderer.92
    const spec = fixtureSpec('prometheus-line');
    (spec.panel as Record<string, unknown>).title = 'Requests';
    Object.assign(spec, { theme, notices: [{ code: 'query-failed', message: 'Query B failed.' }] });
    await draw(page, spec, { size: SIZE, toolbarStart: true });
    const app = page.frameLocator('#app');
    const frame = (await page.locator('#app').boundingBox())!;
    const toolbar = (await app.locator('[data-viz-toolbar]').boundingBox())!;
    const { image } = await toImage(page);
    await testInfo.attach('image.png', { body: Buffer.from(image!.data, 'base64'), contentType: 'image/png' });
    // The part of `el` below the toolbar.
    expect(image!.height).toBe((SIZE.height - toolbar.height) * SCALE);

    // The box of a part of the chart on screen, as a box of the image.
    const inImage = async (selector: string): Promise<Box> => {
      const box = (await app.locator(selector).first().boundingBox())!;
      return { ...box, x: box.x - frame.x, y: box.y - frame.y - toolbar.height };
    };
    // The title, the chart, the legend and the notice.
    const parts = ['h2', 'canvas', 'ul', '[role="note"]'];
    const result = await readImage(page, image!.data, await Promise.all(parts.map(inImage)));
    expect(result.ink.map((count) => count > 0)).toEqual(parts.map(() => true));
    // `renderer.92`: the background of the theme, and not transparent.
    expect(result.minAlpha).toBe(255);
    expect(result.background).toBe(
      await app.locator('#root > div').evaluate((root) => getComputedStyle(root).backgroundColor)
    );
  });
}

test.describe('a table legend that the user scrolled down and sideways', () => {
  // With the pixel ratio of the image, the browser draws a letter on screen almost as in the image.
  test.use({ deviceScaleFactor: SCALE });

  for (const { name, height, limit, stickyNames } of [
    { name: 'the header and the rows of the image are where they are on screen', height: 300 },
    // With a limit, the legend has a button below the table, so the end of the table moves the header up.
    { name: 'the header of the image stops at the end of the table, as on screen', height: 110, limit: 5 },
    // No part of the Renderer is sticky sideways, so the test makes the column of the names sticky.
    { name: 'a sticky column of the image is where it is on screen', height: 300, stickyNames: true },
  ]) {
    test(name, async ({ page }, testInfo) => {
      // contract-rule: renderer.91
      const spec = fixtureSpec('prometheus-line');
      const legend = { displayMode: 'table', placement: 'bottom', showLegend: true, calcs: ['mean', 'max'], limit };
      (spec.panel as Record<string, unknown>).options = { seriesType: 'line', legend };
      await draw(page, spec, { onRefresh: false, size: { width: 200, height } });
      const app = page.frameLocator('#app');
      if (stickyNames) {
        await app
          .locator(':is(th, td):nth-child(2)')
          .evaluateAll((cells) => cells.forEach((cell) => cell.setAttribute('style', 'position:sticky;left:0')));
      }
      const { left, top, box } = await scrollLegend(page);
      expect(left).toBeGreaterThan(0);
      expect(top).toBeGreaterThan(0);
      // On screen, the header is at the top of the legend, or higher if the end of the table moves it.
      const header = (await app.locator('thead').boundingBox())!;
      expect(header.y < box.y).toBe(limit !== undefined);

      const screen = (await page.screenshot()).toString('base64');
      const { image } = await toImage(page);
      await testInfo.attach('image.png', { body: Buffer.from(image!.data, 'base64'), contentType: 'image/png' });
      const side = 8;
      const parts: Box[] = [];
      for (let y = box.y; y + side <= box.y + box.height; y += side) {
        for (let x = box.x; x + side <= box.x + box.width; x += side) {
          parts.push({ x, y, width: side, height: side });
        }
      }
      const onScreen = await meanColors(page, screen, parts, SCALE);
      const inImage = await meanColors(page, image!.data, parts, SCALE);
      // The edges of the letters differ a little, which changes a mean by less than 15. Text at another place changes
      // one by more than 50.
      const different = parts.filter((_, part) =>
        onScreen[part].some((channel, index) => Math.abs(channel - inImage[part][index]) > 30)
      );
      expect(different).toEqual([]);
    });
  }
});

test('each legend item of the image is where it is on screen', async ({ page }, testInfo) => {
  // contract-rule: renderer.91
  // A narrow chart: the legend has more than one row and a scrollbar, so a different text size moves its items.
  await draw(page, fixtureSpec('prometheus-line'), { onRefresh: false, size: { width: 420, height: 300 } });
  // After a scroll of the legend, the image shows the legend items that the user sees, and not the first ones.
  expect((await scrollLegend(page)).top).toBeGreaterThan(0);
  // The center and the color of the icon of each legend item that the user sees.
  const icons = await page
    .frameLocator('#app')
    .locator('[data-testid="series-icon"]')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        const x = Math.round(box.x + box.width / 2);
        const y = Math.round(box.y + box.height / 2);
        const top = document.elementFromPoint(x, y);
        const color = getComputedStyle(top ?? element).backgroundColor;
        return top && element.contains(top) ? [{ x, y, color }] : [];
      })
    );
  expect(icons.length).toBeGreaterThan(8);
  const { image } = await toImage(page);
  await testInfo.attach('image.png', { body: Buffer.from(image!.data, 'base64'), contentType: 'image/png' });
  const colors = await page.evaluate(
    async ({ data, points, scale }) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${data}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.width;
      canvas.height = picture.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(picture, 0, 0);
      return points.map(({ x, y }) => {
        const [r, g, b] = context.getImageData(x * scale, y * scale, 1, 1).data;
        return `rgb(${r}, ${g}, ${b})`;
      });
    },
    { data: image!.data, points: icons, scale: SCALE }
  );
  expect(colors).toEqual(icons.map((icon) => icon.color));
});

test('the chart of the image is a redraw at imageScale, and not the canvas of the screen at a larger size', async ({
  page,
}, testInfo) => {
  // contract-rule: renderer.93
  await draw(page, fixtureSpec('prometheus-line'), NO_TOOLBAR);
  // With a pixel ratio of 1, the canvas of the screen has one pixel for each `imageScale` pixels of the image.
  expect(await page.evaluate(() => devicePixelRatio)).toBe(1);
  const canvas = page.frameLocator('#app').locator('canvas').first();
  const frame = (await page.locator('#app').boundingBox())!;
  const box = (await canvas.boundingBox())!;
  const { image } = await toImage(page);
  await testInfo.attach('image.png', { body: Buffer.from(image!.data, 'base64'), contentType: 'image/png' });
  // The count of pixels of the chart with a hard edge to the next pixel of the row. A canvas at a larger size has
  // almost none: the browser smooths each edge across the added pixels.
  const hardEdges = await page.evaluate(
    async ({ data, box, scale }) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${data}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.width;
      canvas.height = picture.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(picture, 0, 0);
      const part = context.getImageData(box.x * scale, box.y * scale, box.width * scale, box.height * scale).data;
      let count = 0;
      for (let i = 0; i + 4 < part.length; i += 4) {
        if ([0, 1, 2].some((channel) => Math.abs(part[i + channel] - part[i + 4 + channel]) > 128)) {
          count++;
        }
      }
      return count;
    },
    { data: image!.data, box: { ...box, x: box.x - frame.x, y: box.y - frame.y }, scale: SCALE }
  );
  // The redraw has about 4000 of them, and the canvas of the screen at a larger size has 0.
  expect(hardEdges).toBeGreaterThan(1000);
});

test('the image of a chart with two canvases has the colors of the chart on screen', async ({ page }, testInfo) => {
  // contract-rule: renderer.91
  // A heatmap of 3,000 cells has its cells on a canvas of their own. In the opacity mode the cells are partly
  // transparent, so a chart that the image draws two times has stronger colors than the chart on screen.
  const [columns, rows] = [60, 50];
  const spec = fixtureSpec('smoke-heatmap');
  const data = spec.data as { range: { from: number; to: number }; results: Record<string, { frames: unknown[] }> };
  const step = (data.range.to - data.range.from) / columns;
  const cells = Array.from({ length: columns * rows }, (_, index) => [Math.floor(index / rows), index % rows]);
  data.results.A.frames = [
    {
      schema: {
        refId: 'A',
        meta: { type: 'heatmap-cells' },
        fields: [
          { name: 'xMin', type: 'time' },
          { name: 'yMin', type: 'number' },
          { name: 'Count', type: 'number' },
        ],
      },
      data: {
        values: [
          cells.map(([column]) => data.range.from + column * step),
          cells.map(([, row]) => row),
          cells.map(([column, row]) => ((column * 3 + row * 5) % 7) + 1),
        ],
      },
    },
  ];
  (spec.panel as Record<string, unknown>).options = { color: { mode: 'opacity' } };
  await draw(page, spec, NO_TOOLBAR);
  const chart = page.frameLocator('#app').locator('[_echarts_instance_]');
  await expect(chart.locator('canvas')).toHaveCount(2);

  // The middle of the chart, which shows only cells. The iframe is at the top left of the page.
  const { x, y, width, height } = (await chart.boundingBox())!;
  const middle: Box = {
    x: Math.round(x + width / 4),
    y: Math.round(y + height / 4),
    width: Math.round(width / 2),
    height: Math.round(height / 2),
  };
  const [onScreen] = await meanColors(page, (await page.screenshot()).toString('base64'), [middle], 1);
  const { image } = await toImage(page);
  await testInfo.attach('image.png', { body: Buffer.from(image!.data, 'base64'), contentType: 'image/png' });
  const [inImage] = await meanColors(page, image!.data, [middle], SCALE);
  // The image has `imageScale` pixels for each pixel of the screen, so a mean can differ by a rounding step.
  inImage.forEach((channel, index) => expect(Math.abs(channel - onScreen[index])).toBeLessThanOrEqual(3));
});

test('a control character in the title does not stop the image', async ({ page }) => {
  // contract-rule: renderer.90
  // XML does not allow U+000B. A label of a data source can have one.
  const spec = fixtureSpec('prometheus-line');
  (spec.panel as Record<string, unknown>).title = 'Req\u000buests';
  await draw(page, spec, NO_TOOLBAR);
  const { image, error } = await toImage(page);
  expect(error).toBeUndefined();
  expect(pngSize(image!.data)).toEqual({ width: image!.width, height: image!.height });
});

test('a lone surrogate in the title does not stop the image', async ({ page }) => {
  // contract-rule: renderer.90
  // The first half of 😀 (U+1F600) without the second half, for example in a label that a data source cut in the
  // middle of an emoji. `encodeURIComponent` throws a `URIError` for it.
  const spec = fixtureSpec('prometheus-line');
  (spec.panel as Record<string, unknown>).title = 'Requests \uD83D';
  await draw(page, spec, NO_TOOLBAR);
  // The title on screen has the lone surrogate. Thus the test does not pass because the page removed it.
  const title = await page
    .frameLocator('#app')
    .locator('h2')
    .first()
    .evaluate((element) => element.textContent);
  expect(title).toContain('\uD83D');
  const { image, error } = await toImage(page);
  expect(error).toBeUndefined();
  expect(pngSize(image!.data)).toEqual({ width: image!.width, height: image!.height });
});

test('toImage rejects for an el with no size', async ({ page }) => {
  // contract-rule: renderer.90
  await draw(page, fixtureSpec('prometheus-line'), { onRefresh: false, size: { width: 0, height: 0 } });
  expect((await toImage(page)).error).toEqual(expect.any(String));
});

test('after a refresh that fails, the image shows the message of the toolbar', async ({ page }) => {
  // contract-rule: renderer.91
  await draw(page, fixtureSpec('prometheus-line'), { size: SIZE });
  const app = page.frameLocator('#app');
  // The top of the chart, where the image shows the message.
  const top: Box = { x: 100, y: 0, width: 440, height: 16 };
  const inkAtTop = async () => (await readImage(page, (await toImage(page)).image!.data, [top])).ink[0];
  const before = await inkAtTop();

  await app.getByRole('button', { name: 'Refresh' }).click();
  const refresh = async () => (await readMessages(page)).find((m) => m.type === 'refresh');
  await expect.poll(refresh).toBeDefined();
  const { id } = (await refresh())!.request as { id: string };
  await page.evaluate(
    (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
    { type: 'setRefreshed', id, ok: false, error: 'boom' }
  );
  await expect(app.getByRole('status')).toHaveText('Refresh failed: boom');
  expect(await inkAtTop()).toBeGreaterThan(before);
});

test('the image shows a saved annotation, and not the Add annotation form', async ({ page }) => {
  // contract-rule: renderer.91
  await draw(page, fixtureSpec('prometheus-line'), { onRefresh: false, onAnnotate: true, size: SIZE });
  const app = page.frameLocator('#app');
  const form = app.locator('[data-echarts-annotation-editor]');
  const chart = (await app.locator('[_echarts_instance_]').boundingBox())!;
  const y = chart.y + chart.height / 2;
  /** The count of pixels of the image that are not as in `first`. */
  const changed = (first: string, second: string) =>
    page.evaluate(
      async ([a, b]) => {
        const pixels = async (data: string) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${data}`;
          await picture.decode();
          const canvas = document.createElement('canvas');
          canvas.width = picture.width;
          canvas.height = picture.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(picture, 0, 0);
          return context.getImageData(0, 0, canvas.width, canvas.height).data;
        };
        const [one, two] = [await pixels(a), await pixels(b)];
        let count = 0;
        for (let i = 0; i < one.length; i += 4) {
          if (one[i] !== two[i] || one[i + 1] !== two[i + 1] || one[i + 2] !== two[i + 2]) {
            count++;
          }
        }
        return count;
      },
      [first, second]
    );
  const before = (await toImage(page)).image!.data;

  // A Ctrl drag opens the form for a range.
  await page.keyboard.down('Control');
  await page.mouse.move(chart.x + chart.width * 0.3, y);
  await page.mouse.down();
  await page.mouse.move(chart.x + chart.width * 0.5, y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  await expect(form).toBeVisible();
  await page.keyboard.type('Incident');
  // The pointer goes off the chart, as on a control of the App, so the chart has no crosshair.
  await page.mouse.move(chart.x + 2, chart.y + chart.height + 40);
  // With the form open, the image is the image of the chart with no form.
  expect(await changed(before, (await toImage(page)).image!.data)).toBe(0);

  await form.getByRole('button', { name: 'Save' }).click();
  const request = async () => (await readMessages(page)).find((m) => m.type === 'annotate');
  await expect.poll(request).toBeDefined();
  const { id } = (await request())!.request as { id: string };
  await page.evaluate(
    (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
    { type: 'setAnnotated', id, ok: true }
  );
  await expect(form).toHaveCount(0);
  await page.mouse.move(chart.x + 2, chart.y + chart.height + 40);
  await expect.poll(async () => changed(before, (await toImage(page)).image!.data)).toBeGreaterThan(0);
});

test('toImage does not change the chart on screen, and makes no request', async ({ page }) => {
  // contract-rule: renderer.95
  const { requests } = await draw(page, fixtureSpec('prometheus-line'), NO_TOOLBAR);
  const reports = async () => (await readMessages(page)).filter((m) => m.type === 'csp' || m.type === 'error');
  const before = { screen: await page.screenshot(), reports: await reports() };
  expect((await toImage(page)).image).toBeDefined();
  expect(await reports()).toEqual(before.reports);
  expect(requests).toEqual([]);
  expect((await page.screenshot()).equals(before.screen)).toBe(true);
});
