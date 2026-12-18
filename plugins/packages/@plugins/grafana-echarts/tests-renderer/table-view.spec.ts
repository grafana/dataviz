// The Table view of the Renderer in the sandbox: a chart shows its frames as a table, and the chart again.
// Build first: `pnpm run build:renderer && pnpm run build:renderer-harness`.
// Spike: https://github.com/grafana/dataviz/issues/670
import { expect, test } from '@playwright/test';
import { draw, fixtureSpec, type Message, readMessages, settle } from './harness';

test('the Table view button shows the frames as a table, and then the chart again', async ({ page }) => {
  const { requests } = await draw(page, fixtureSpec('smoke-timeseries'));
  const app = page.frameLocator('#app');
  const button = app.getByRole('button', { name: 'Table view' });
  await expect(app.locator('canvas').first()).toBeVisible();

  await button.click();
  await expect(app.getByRole('grid')).toBeVisible();
  await expect(app.getByRole('columnheader').first()).toBeVisible();
  await expect(app.locator('canvas')).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-pressed', 'true');

  // The set has one frame for each series: the frame picker shows the second one. Its list is in a portal.
  await expect(app.getByRole('columnheader')).toHaveText(['Time', 'api-0']);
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

test('in the Table view, toImage gives a PNG of the table and toReport rejects', async ({ page }) => {
  await draw(page, fixtureSpec('smoke-timeseries'));
  const app = page.frameLocator('#app');
  await app.getByRole('button', { name: 'Table view' }).click();
  await expect(app.getByRole('grid')).toBeVisible();

  // The App calls the handle, and posts the result with the same `id` (`scripts/renderer-harness/app.mjs`).
  const call = async (type: 'toImage' | 'toReport', result: 'image' | 'report') => {
    await page.evaluate(
      (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
      { type, id: type }
    );
    const settled = async () => (await readMessages(page)).find((m) => m.type === result && m.id === type);
    await expect.poll(settled).toBeDefined();
    return (await settled())!;
  };
  const image = await call('toImage', 'image');
  expect(image.error).toBeUndefined();
  // The table adapter has no canvas: the image is the DOM of the table, as a PNG in base64.
  expect((image.image as { data: string }).data).toMatch(/^iVBOR/);
  // The table adapter has no chart report.
  expect((await call('toReport', 'report')).error).toEqual(expect.any(String));
  expect((await readMessages(page)).filter((m: Message) => m.type === 'error')).toEqual([]);
});
