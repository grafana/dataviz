// `toReport` of the handle, in the sandbox of `renderer.6` (`renderer.102` to `renderer.110`).
import { expect, type Page, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { draw, fixtureSpec, type Message, readMessages, settle } from './harness';
import { FIXTURES_DIR } from '../src/test/rendererFixtures';

const SIZE = { width: 640, height: 400 };

interface ReportMessage extends Message {
  report?: string;
  error?: string;
}

let calls = 0;

/** Calls `toReport` in the iframe and waits for the promise to settle. */
/** `then`: the App calls `update` or `destroy` in the same task as `toReport`. */
async function toReport(page: Page, then?: string): Promise<ReportMessage> {
  const id = ++calls;
  await page.evaluate(
    (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
    { type: 'toReport', id, then }
  );
  const settled = async () => (await readMessages(page)).find((m) => m.type === 'report' && m.id === id);
  await expect.poll(settled).toBeDefined();
  return (await settled()) as ReportMessage;
}

test('toReport gives the lines of report.json in the bundle, and a plot area inside el', async ({ page }) => {
  // contract-rule: fixtures.48
  // contract-rule: renderer.107
  await draw(page, fixtureSpec('report'), { onRefresh: false, size: SIZE });
  const { report, error } = await toReport(page);
  expect(error).toBeUndefined();
  const lines = report!.split('\n');
  const want = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, 'report', 'report.json'), 'utf8'));
  expect(lines.filter((line) => !/^(Options|Plot|Pixels): /.test(line))).toEqual(want);
  const [, width, height] = /^Plot: (\d+)x(\d+)$/.exec(lines.at(-1)!)!.map(Number);
  expect(width).toBeGreaterThan(0);
  expect(width).toBeLessThan(SIZE.width);
  expect(height).toBeGreaterThan(0);
  expect(height).toBeLessThan(SIZE.height);
});

test('toReport rejects when the state is not ready', async ({ page }) => {
  // contract-rule: renderer.110
  await draw(page, fixtureSpec('no-data'), { onRefresh: false, size: SIZE });
  expect((await toReport(page)).error).toMatch(/not in the state ready/);
});

// contract-rule: delivery.38
test('toReport follows a legend hide and a legend color', async ({ page }) => {
  await draw(page, fixtureSpec('report'), { onRefresh: false, size: SIZE });
  const app = page.frameLocator('#app');
  // A click with Ctrl or Cmd hides one item.
  await app
    .getByRole('button', { name: 'All series selected' })
    .first()
    .click({ modifiers: ['ControlOrMeta'] });
  await settle(page);
  await app
    .getByRole('button', { name: /^Edit color for / })
    .nth(1)
    .click();
  await app.getByRole('button', { name: 'purple color', exact: true }).click();
  await page.keyboard.press('Escape');
  await settle(page);
  const lines = (await toReport(page)).report!.split('\n');
  expect(lines).toContain('Series: 2 shown, 1 hidden');
  expect(lines.find((line) => line.endsWith('points: "plain"'))).toMatch(/^hidden /);
  expect(lines.find((line) => line.includes('hostile'))).toMatch(/^shown #B877D9 /);
});

test('toReport gives the range of a zoom with no onRefresh', async ({ page }) => {
  await draw(page, fixtureSpec('report'), { onRefresh: false, size: SIZE });
  const axis = async () => (await toReport(page)).report!.split('\n').find((line) => line.startsWith('Axis x: time'))!;
  const range = (line: string) =>
    /time, (\S+) to (\S+)$/
      .exec(line)!
      .slice(1)
      .map((time) => Date.parse(time));
  const [from, to] = range(await axis());
  const box = (await page.frameLocator('#app').locator('[_echarts_instance_]').boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.4, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, y, { steps: 4 });
  await page.mouse.up();
  await settle(page);
  const [zoomedFrom, zoomedTo] = range(await axis());
  expect(zoomedFrom).toBeGreaterThan(from);
  expect(zoomedTo).toBeLessThan(to);
});

test('toReport settles when no callback of requestAnimationFrame runs', async ({ page }) => {
  await draw(page, fixtureSpec('report'), { onRefresh: false, size: SIZE });
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame())!;
  await frame.evaluate(() => {
    window.requestAnimationFrame = () => 0;
  });
  expect((await toReport(page)).report).toMatch(/^Options: /);
});

test('toReport rejects with error-all-queries-failed, and with update or destroy in the same task', async ({
  page,
}) => {
  // contract-rule: renderer.110
  await draw(page, fixtureSpec('error-all-queries-failed'), { onRefresh: false, size: SIZE });
  expect((await toReport(page)).error).toBeDefined();
  for (const then of ['update', 'destroy']) {
    await draw(page, fixtureSpec('report'), { onRefresh: false, size: SIZE });
    expect((await toReport(page, then)).error).toBeDefined();
  }
});
