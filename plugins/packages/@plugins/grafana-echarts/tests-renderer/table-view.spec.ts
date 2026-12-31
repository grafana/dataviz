// The Table view of the Renderer in the sandbox: a chart shows its frames as a table, and the chart again.
// Build first: `pnpm run build:renderer && pnpm run build:renderer-harness`.
// Spike: https://github.com/grafana/dataviz/issues/670
import { expect, type Page, test } from '@playwright/test';
import constants from '@grafana/viz-contract/registry/constants.json';
import { draw, fixtureSpec, type Message, readMessages, settle } from './harness';

/** The App calls the handle, and posts the result with the same `id` (`scripts/renderer-harness/app.mjs`). */
async function call(page: Page, type: 'toImage' | 'toReport', result: 'image' | 'report') {
  await page.evaluate(
    (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
    { type, id: type }
  );
  const settled = async () => (await readMessages(page)).find((m) => m.type === result && m.id === type);
  await expect.poll(settled).toBeDefined();
  return (await settled())!;
}

test('the Table view button shows the frames as a table, and then the chart again', async ({ page }) => {
  // No `localStorage` property from the App: the table also loads with a blocked `localStorage`.
  const { requests } = await draw(page, fixtureSpec('smoke-timeseries'), { storageShim: false });
  const app = page.frameLocator('#app');
  const button = app.getByRole('button', { name: 'Table view' });
  await expect(app.locator('canvas').first()).toBeVisible();

  await button.click();
  await expect(app.getByRole('grid')).toBeVisible();
  await expect(app.getByRole('columnheader').first()).toBeVisible();
  await expect(app.locator('canvas')).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  // The button fits, so there is no second way back.
  await expect(app.getByRole('button', { name: 'Back to chart' })).toHaveCount(0);

  // The set has one frame for each series: the frame picker shows the second one. Its list is in a portal.
  await expect(app.getByRole('columnheader')).toHaveText(['Time', 'api-0']);
  await app.getByRole('button', { name: 'Column options for api-0' }).click();
  await app.getByRole('menuitem', { name: 'Filter values' }).click();
  await app.getByRole('textbox', { name: 'Minimum' }).fill('49');
  await app.getByRole('button', { name: 'Apply' }).click();
  await expect(app.getByRole('gridcell', { name: '40', exact: true })).toHaveCount(0);
  await expect(app.getByRole('gridcell', { name: '49.7' })).toBeVisible();

  await app.getByRole('combobox', { name: 'Frame' }).click();
  await app.getByRole('option').nth(1).click();
  await expect(app.getByRole('columnheader')).toHaveText(['Time', 'api-1']);
  // The table and the picker fit in `el`: a taller view scrolls the document, and the toolbar goes out of view.
  await expect(button).toBeInViewport({ ratio: 1 });

  await button.click();
  await expect(app.locator('canvas').first()).toBeVisible();
  await expect(app.getByRole('grid')).toHaveCount(0);

  await settle(page);
  const messages = await readMessages(page);
  // The toggle asks the App for nothing, and the table needs no network, no blocked resource and no icon request.
  expect(messages.filter((m) => m.type === 'refresh')).toEqual([]);
  expect(requests).toEqual([]);
  // Without the `eval` probe of `@grafana/data` (see `sandbox.spec.ts`).
  expect(messages.filter((m: Message) => (m.type === 'csp' && m.blocked !== 'eval') || m.type === 'error')).toEqual([]);
  expect(messages.filter((m) => m.type === 'state').at(-1)).toMatchObject({ state: { state: 'ready' } });
});

test('the chart comes back when the App empties the toolbar', async ({ page }) => {
  await draw(page, fixtureSpec('smoke-timeseries'), { onRefresh: false, toolbarStart: true });
  const app = page.frameLocator('#app');
  await app.getByRole('button', { name: 'Table view' }).click();
  await expect(app.getByRole('grid')).toBeVisible();

  await app.getByTestId('app-Chart: Time series').evaluate((element) => element.replaceChildren());
  await expect(app.locator('[data-viz-toolbar]')).toHaveCount(0);
  await expect(app.locator('canvas').first()).toBeVisible();
  await expect(app.getByRole('grid')).toHaveCount(0);
  await expect(app.locator('#root')).toHaveAttribute('data-viz-state', 'ready');
});

test('when a wide toolbarEnd cuts the button, the keyboard gets back to the chart', async ({ page }) => {
  await draw(page, fixtureSpec('smoke-timeseries'), { toolbarEnd: 350, size: { width: 900, height: 400 } });
  const app = page.frameLocator('#app');
  const back = app.getByRole('button', { name: 'Back to chart' });
  const slotWidth = async () => (await app.getByTestId('renderer-toolbar-end').boundingBox())!.width;
  const resize = async (width: number) => {
    await page.locator('#app').evaluate((frame, px) => (frame.style.width = `${px}px`), width);
    await app.locator('#root').evaluate((root, px) => (root.style.width = `${px}px`), width);
  };
  await app.getByRole('button', { name: 'Table view' }).click();
  await expect(app.getByRole('grid')).toBeVisible();
  await expect(back).toHaveCount(0);

  await resize(375);
  await expect(back).toBeInViewport({ ratio: 1 });
  // The keyboard does not stop at the button that the toolbar cuts.
  await expect(app.getByRole('button', { name: 'Table view' })).toHaveCount(0);
  const width = await slotWidth();
  // The table and the picker stay in `el`, below the second row.
  await expect(app.getByRole('combobox', { name: 'Frame' })).toBeInViewport({ ratio: 1 });

  await app.getByRole('button', { name: 'Save' }).focus();
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(app.locator('canvas').first()).toBeVisible();
  await expect(app.getByRole('grid')).toHaveCount(0);
  await expect(back).toHaveCount(0);
  // The way back takes no width from the element of the App (`renderer.113`).
  expect(await slotWidth()).toBe(width);

  await resize(900);
  await expect(app.getByRole('button', { name: 'Table view' })).toBeInViewport({ ratio: 1 });
});

test.describe('the image of the Table view', () => {
  // The scale of the image, so a screenshot has the same pixels.
  const scale = constants.imageScale.value;
  test.use({ deviceScaleFactor: scale });

  test('toImage gives a PNG of the table and toReport rejects', async ({ page }) => {
    await draw(page, fixtureSpec('smoke-timeseries'));
    const app = page.frameLocator('#app');
    await app.getByRole('button', { name: 'Table view' }).click();
    await expect(app.getByRole('grid')).toBeVisible();
    await expect(app.locator('#root')).toHaveAttribute('data-viz-state', 'ready');

    const { image, error } = await call(page, 'toImage', 'image');
    expect(error).toBeUndefined();
    // A header of the grid on screen, and the same box of the image, which has no toolbar. The tooltip of the button
    // does not cover the first header.
    const header = app.getByRole('columnheader', { name: 'Time' });
    const box = (await header.boundingBox())!;
    const toolbar = (await app.locator('[data-viz-toolbar]').boundingBox())!;
    const screenshot = await header.screenshot();
    const { ink, same } = await page.evaluate(
      async ({ onScreen, exported, x, y }) => {
        const decode = async (data: string) => {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(img, 0, 0);
          return context;
        };
        const headerContext = await decode(onScreen);
        const { width, height } = headerContext.canvas;
        const a = headerContext.getImageData(0, 0, width, height).data;
        const b = (await decode(exported)).getImageData(x, y, width, height).data;
        // The text of the header: the pixels that do not have the color of the top left pixel.
        const differ = (p: Uint8ClampedArray, i: number, q: Uint8ClampedArray, j: number) =>
          [0, 1, 2].some((channel) => Math.abs(p[i + channel] - q[j + channel]) > 48);
        let ink = 0;
        let same = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (differ(a, i, a, 0)) {
            ink++;
            same += differ(a, i, b, i) ? 0 : 1;
          }
        }
        return { ink, same };
      },
      {
        onScreen: screenshot.toString('base64'),
        exported: (image as { data: string }).data,
        x: Math.round(box.x * scale),
        y: Math.round((box.y - toolbar.height) * scale),
      }
    );
    expect(ink).toBeGreaterThan(100);
    // The edges of the text can differ between the screen and the image: 0.88 on Linux, 1 on macOS. A chart gives 0.05.
    expect(same / ink).toBeGreaterThan(0.5);

    // The table adapter has no chart report.
    expect((await call(page, 'toReport', 'report')).error).toEqual(expect.any(String));
    expect((await readMessages(page)).filter((m: Message) => m.type === 'error')).toEqual([]);
  });
});
