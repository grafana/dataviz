// `toReport` of the handle, in the sandbox of `renderer.6` (`renderer.102` to `renderer.110`).
import { expect, type Page, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { draw, fixtureSpec, type Message, readMessages } from './harness';
import { FIXTURES_DIR } from '../src/test/rendererFixtures';

const SIZE = { width: 640, height: 400 };

interface ReportMessage extends Message {
  report?: string;
  error?: string;
}

let calls = 0;

/** Calls `toReport` in the iframe and waits for the promise to settle. */
async function toReport(page: Page): Promise<ReportMessage> {
  const id = ++calls;
  await page.evaluate(
    (message) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(message, '*'),
    { type: 'toReport', id }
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
