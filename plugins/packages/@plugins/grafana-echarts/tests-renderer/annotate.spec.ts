// The Add annotation UI in the sandbox, with a real pointer and a real keyboard. The Jest test of `delivery.14`
// (`src/renderer/annotate.integration.test.tsx`) has the full list of cases.
import { expect, type Page, test } from '@playwright/test';
import { draw, fixtureSpec, readMessages, settle } from './harness';

const annotateRequests = async (page: Page) =>
  (await readMessages(page)).filter((message) => message.type === 'annotate').map((message) => message.request);

const answer = (page: Page, message: Record<string, unknown>) =>
  page
    .locator('#app')
    .evaluate((iframe: HTMLIFrameElement, data) => iframe.contentWindow!.postMessage(data, '*'), message);

/** With `RENDERER_SHOTS` set, as the screenshot spec, the test writes a PNG of each step to `work/annotate-shots`. */
const shot = async (page: Page, name: string) => {
  if (process.env.RENDERER_SHOTS) {
    await page.screenshot({ path: `work/annotate-shots/${name}.png` });
  }
};

test('the user adds a point and a range annotation, and the chart keeps them', async ({ page }) => {
  // contract-rule: renderer.66
  // contract-rule: renderer.50
  const { requests } = await draw(page, fixtureSpec('prometheus-line'), { onAnnotate: true });
  const app = page.frameLocator('#app');
  const form = app.locator('[data-echarts-annotation-editor]');
  const box = (await app.locator('[_echarts_instance_]').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  // The Add annotation button of the pinned tooltip opens the form, and the tooltip closes. The middle of the iframe
  // is near a data point of this set.
  const frame = (await page.locator('#app').boundingBox())!;
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await page.mouse.click(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await expect(app.getByRole('button', { name: 'Add annotation' })).toBeVisible();
  await shot(page, '1-pinned-tooltip');
  await app.getByRole('button', { name: 'Add annotation' }).click();
  await expect(form).toBeVisible();
  await expect(app.getByRole('button', { name: 'Add annotation' })).toHaveCount(0);
  // The text field has the focus, so the user can type at once. A press out of the form does not close it.
  await page.keyboard.type('Deploy');
  await page.mouse.click(box.x + 5, box.y + 5);
  await expect(form.getByRole('textbox', { name: 'Description' })).toHaveValue('Deploy');
  await shot(page, '2-form-open');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => annotateRequests(page)).toHaveLength(1);
  const [point] = (await annotateRequests(page)) as Array<{ id: string; time: number; timeEnd?: number }>;
  expect(point).toEqual({ id: expect.any(String), time: expect.any(Number), text: 'Deploy', tags: [] });

  // While the form is busy, Escape does not close it. A failed save shows its message, and the text stays.
  await expect(form.getByRole('button', { name: 'Saving' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(form).toBeVisible();
  await shot(page, '3-form-busy');
  await answer(page, { type: 'setAnnotated', id: point.id, ok: false, error: 'No permission' });
  await expect(form.getByRole('alert')).toHaveText('Annotation not saved: No permission');
  await shot(page, '4-save-failed');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => annotateRequests(page)).toHaveLength(2);
  const retry = (await annotateRequests(page))[1] as { id: string };
  await answer(page, { type: 'setAnnotated', id: retry.id, ok: true });
  await expect(form).toHaveCount(0);
  await settle(page);
  await shot(page, '5-point-saved');

  // A Ctrl drag opens the form for a range, and does not zoom.
  await page.keyboard.down('Control');
  await page.mouse.move(x - box.width * 0.3, y);
  await page.mouse.down();
  await page.mouse.move(x - box.width * 0.1, y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  await expect(form).toBeVisible();
  await page.keyboard.type('Incident');
  await shot(page, '6-range-form');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => annotateRequests(page)).toHaveLength(3);
  const range = (await annotateRequests(page))[2] as { id: string; time: number; timeEnd: number };
  expect(range.timeEnd).toBeGreaterThan(range.time);
  await answer(page, { type: 'setAnnotated', id: range.id, ok: true });
  await expect(form).toHaveCount(0);
  await settle(page);
  await shot(page, '7-range-saved');

  // A Cmd click opens the form, and Escape closes a form that is not busy, with no save. Not a Ctrl click: on
  // macOS, that is a secondary click and gives no `click` event.
  await page.keyboard.down('Meta');
  await page.mouse.click(x + box.width * 0.2, y);
  await page.keyboard.up('Meta');
  await expect(form).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  expect(await annotateRequests(page)).toHaveLength(3);
  expect((await readMessages(page)).filter((message) => message.type === 'refresh')).toEqual([]);
  expect(requests).toEqual([]);
});
