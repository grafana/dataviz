// `TableNG` of `@grafana/table` in the Renderer sandbox: `<iframe sandbox="allow-scripts">`, the default CSP of MCP Apps
// and the network blocked. The findings are in docs/renderer-table.md: if a test here changes, change that file.
// Build first: `pnpm run build:renderer && pnpm run build:renderer-harness`.
// https://github.com/grafana/dataviz/issues/266
import { expect, type Page, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { draw, type HarnessOptions, type Message, readMessages, settle } from './harness';

/**
 * The icons that the table shows in the states of this file, as `iconList.json` has them. `@grafana/ui` ships their SVG.
 * The filter popup also shows `unicons/text-fields` (the Match case button), which `@grafana/ui` does not ship.
 */
const TABLE_ICONS = [
  'unicons/angle-down',
  'unicons/angle-left',
  'unicons/angle-right',
  'unicons/arrow-down',
  'unicons/arrow-up',
  'unicons/copy',
  'unicons/ellipsis-v',
  'unicons/eye',
  'unicons/filter',
  'unicons/search',
  'unicons/times',
];
const ICONS_DIR = path.join(path.dirname(require.resolve('@grafana/ui/package.json')), 'dist/public/img/icons');
const icons = Object.fromEntries(
  TABLE_ICONS.map((key) => [key, fs.readFileSync(path.join(ICONS_DIR, `${key}.svg`), 'utf8')])
);

const SIZE = { width: 800, height: 400 };
const drawTable = (page: Page, props: object, options: HarnessOptions = {}) =>
  draw(page, { icons, ...props }, { bundle: 'table', size: SIZE, ...options });

/** The CSP reports and errors up to now, without the `eval` probe of `@grafana/data` (see `sandbox.spec.ts`). */
const problems = async (page: Page) => {
  await settle(page);
  return (await readMessages(page))
    .filter((m: Message) => (m.type === 'csp' && m.blocked !== 'eval') || m.type === 'error')
    .map((m) => String(m.blocked ?? m.message));
};

test('with no localStorage shim, the module of TableNG does not load', async ({ page }) => {
  // `draw` waits for `idle`, which does not come: the App script stops at the `SecurityError`.
  await expect(drawTable(page, {}, { storageShim: false })).rejects.toThrow();
  expect((await readMessages(page)).filter((m) => m.type === 'error')).toEqual([
    { type: 'error', message: expect.stringContaining("SecurityError: Failed to read the 'localStorage' property") },
  ]);
});

test('1000 rows of mixed types draw with no request, no CSP report and no error', async ({ page }) => {
  const { requests } = await drawTable(page, { rows: 1000 });
  const app = page.frameLocator('#app');
  const grid = app.getByRole('grid').first();
  await expect(app.getByRole('columnheader')).toHaveText(['Time', 'Service', 'Errors', 'Healthy', 'Labels']);
  const cells = (await app.getByRole('gridcell').allTextContents()).slice(0, 4);
  expect(cells).toEqual(['2026-01-02 03:04:00', 'service-0', '0.500%', 'true']);
  // Virtualization: the grid knows each row, and the document has only the rows in view.
  await expect(grid).toHaveAttribute('aria-rowcount', '1001');
  expect(await app.getByRole('row').count()).toBeLessThan(30);
  // Sizing: the grid fills the box of the App.
  expect(await grid.boundingBox()).toEqual({ x: 0, y: 0, ...SIZE });
  // Styles: the header text has `text.secondary` of the dark theme, so the emotion styles are in the document.
  await expect(app.getByRole('button', { name: 'Service', exact: true })).toHaveCSS('color', 'rgb(146, 153, 162)');
  expect(requests).toEqual([]);
  expect(await problems(page)).toEqual([]);
});

// Three short tests, not one: each locator action in the sandbox iframe takes about 200 ms, and a click is three of
// them. A slow CI runner multiplies that, and one test with each interaction came near the 30 s limit.
test('the keyboard and a sort work with the listed icons', async ({ page }) => {
  const { requests } = await drawTable(page, { rows: 1000 });
  const app = page.frameLocator('#app');
  const cell = (index: number) => app.getByRole('gridcell').nth(index);

  // Keyboard: the arrow keys move the selected cell.
  await cell(0).click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(app.locator('[role=gridcell][aria-selected=true]')).toHaveText('service-1');

  // Sort: the second click on a header sorts descending.
  const errors = app.getByRole('columnheader', { name: 'Errors' });
  await errors.getByRole('button', { name: 'Errors', exact: true }).click();
  await errors.getByRole('button', { name: 'Errors', exact: true }).click();
  await expect(errors).toHaveAttribute('aria-sort', 'descending');
  await expect(cell(2)).toHaveText('1000%');

  expect(requests).toEqual([]);
  expect(await problems(page)).toEqual([]);
});

test('a filter and the pagination work with the listed icons', async ({ page }) => {
  const { requests } = await drawTable(page, { rows: 1000, enablePagination: true });
  const app = page.frameLocator('#app');

  // Filter: the popup is a portal in `body`.
  await app.getByRole('button', { name: 'Filter Service' }).click();
  await app.getByTestId('data-testid tablenf filter container').getByText('service-1', { exact: true }).click();
  await app.getByRole('button', { name: 'Ok' }).click();
  await expect(app.getByText('1 - 9 of 333 rows')).toBeVisible();

  // Pagination.
  await app.getByRole('button', { name: 'next page' }).click();
  await expect(app.getByText('10 - 18 of 333 rows')).toBeVisible();

  expect(requests).toEqual([]);
  // The one CSP report is the icon that `@grafana/ui` does not ship. With no icon, the Match case button has no size.
  expect(await problems(page)).toEqual([expect.stringMatching(/\/unicons\/text-fields\.svg$/)]);
});

test('the inspector of a text cell works with the listed icons', async ({ page }) => {
  const { requests } = await drawTable(page, {});
  const app = page.frameLocator('#app');
  // A drawer, also a portal in `body`.
  const service = app.getByRole('gridcell').nth(1);
  await service.hover();
  await service.getByRole('button', { name: 'Inspect value' }).click();
  await expect(app.getByRole('dialog', { name: 'Inspect value' }).locator('pre')).toHaveText('service-0');

  expect(requests).toEqual([]);
  expect(await problems(page)).toEqual([]);
});

test('the Code editor tab of the cell inspector shows the value with no Monaco', async ({ page }) => {
  // The inspector of an object cell opens on its Code editor tab. The App build replaces the Monaco code editor
  // (`webpack.renderer-harness.config.ts`): Monaco asks for a blocked font and throws worker errors in the sandbox.
  const { requests } = await drawTable(page, {});
  const app = page.frameLocator('#app');
  await app.getByRole('gridcell').nth(4).hover();
  await app.getByRole('gridcell').nth(4).getByRole('button', { name: 'Inspect value' }).click();
  await expect(app.getByRole('tab', { name: 'Code editor' })).toHaveAttribute('aria-selected', 'true');
  await expect(app.getByRole('dialog', { name: 'Inspect value' }).locator('pre')).toContainText('pod-0');

  expect(requests).toEqual([]);
  expect(await problems(page)).toEqual([]);
});

test('the bundle of the test App has no Monaco module', () => {
  // Each Monaco module has this text, in a CSS class or a path. https://github.com/grafana/dataviz/issues/831
  const bundle = fs.readFileSync(path.join(__dirname, '..', 'dist-renderer-harness', 'table.js'), 'utf8');
  expect(bundle).not.toContain('monaco-editor');
});
