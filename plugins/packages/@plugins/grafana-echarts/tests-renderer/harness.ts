// The page of the Renderer sandbox test: the test App in `<iframe sandbox="allow-scripts" srcdoc>` with the default
// content security policy of MCP Apps (`renderer.6`).
import { expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { sandboxDocument } from '../scripts/renderer-harness/sandbox.mjs';

const PACKAGE_DIR = path.join(__dirname, '..');
const bundleText = (bundle: string) =>
  fs.readFileSync(path.join(PACKAGE_DIR, 'dist-renderer-harness', `${bundle}.js`), 'utf8');

// The Jest tests read the fixture sets with the same functions.
export { fixtureSets, fixtureSpec, fixtureState } from '../src/test/rendererFixtures';

export interface HarnessOptions {
  size?: { width: number; height: number };
  /** `false`: the App gives no `onRefresh` to `render`. */
  onRefresh?: boolean;
  /** Skip host styles to test the renderer reset alone. */
  globalStyles?: boolean;
  onMessage?: boolean;
  /** The App gives `onAnnotate` to `render`. */
  onAnnotate?: boolean;
  /** The App gives `toolbarStart`, an element with one button. */
  toolbarStart?: boolean;
  /** The App gives `toolbarEnd`, an element with one button of this width in px. */
  toolbarEnd?: number;
  /** The test App: `table` is `scripts/renderer-harness/table.mjs`, and `spec` is its options. */
  bundle?: 'app' | 'table';
  /** `false`: the App does not replace `localStorage` (`renderer.112`). */
  storageShim?: boolean;
}

/** The outer page: it records the messages of the iframe in `window.messages`. */
export function harnessPage(
  spec: unknown,
  {
    size = { width: 640, height: 400 },
    onRefresh,
    onMessage,
    onAnnotate,
    toolbarStart,
    toolbarEnd,
    globalStyles,
    bundle = 'app',
    storageShim,
  }: HarnessOptions = {}
) {
  const options = { size, onRefresh, onMessage, onAnnotate, toolbarStart, toolbarEnd, globalStyles, storageShim };
  const inner = sandboxDocument(spec, bundleText(bundle), options);
  const srcdoc = inner.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<script>window.messages = []; addEventListener('message', (e) => window.messages.push(e.data));</script>
<iframe id="app" sandbox="allow-scripts" style="border:0;width:${size.width}px;height:${size.height}px" srcdoc="${srcdoc}"></iframe>
</body></html>`;
}

export type Message = { type: string; [key: string]: unknown };

/**
 * The page has a real https URL, as the sandbox proxy of a Host has, so a relative URL in the iframe resolves to a
 * request (with `setContent`, it resolves against `about:blank` and fails with no request and no CSP report).
 */
export const HOST_URL = 'https://sandbox.host.test/';

/**
 * Draws `spec`, records every request but the page (and blocks it), and waits for `idle` from the App: the first
 * `onState` and the work that it queued are done. A timer that the Renderer sets for later is not included.
 */
export async function draw(page: Page, spec: unknown, options: HarnessOptions = {}) {
  const requests: string[] = [];
  const html = harnessPage(spec, options);
  await page.route('**/*', (route) => {
    if (route.request().url() === HOST_URL) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    }
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto(HOST_URL);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { messages: Message[] }).messages.some((m) => m.type === 'idle'))
    )
    .toBe(true);
  const messages = await readMessages(page);
  const of = (type: string) => messages.filter((m) => m.type === type);
  return { requests, messages, of, states: of('state').map((m) => m.state) };
}

/** All the messages of the iframe up to now. */
export const readMessages = (page: Page): Promise<Message[]> =>
  page.evaluate(() => (window as unknown as { messages: Message[] }).messages);

let pings = 0;

/** Waits until the iframe has no work left in its queue, for example after an interaction: a `ping` and its `pong`. */
export async function settle(page: Page) {
  const id = ++pings;
  await page.evaluate(
    (ping) => document.querySelector<HTMLIFrameElement>('#app')!.contentWindow!.postMessage(ping, '*'),
    { type: 'ping', id }
  );
  await expect.poll(async () => (await readMessages(page)).some((m) => m.type === 'pong' && m.id === id)).toBe(true);
}
