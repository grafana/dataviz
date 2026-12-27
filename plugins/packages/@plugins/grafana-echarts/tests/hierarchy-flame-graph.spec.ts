import { expect, test } from '@grafana/plugin-e2e';
import { type Locator } from '@playwright/test';
import { huePixels } from './canvasPixels';

const ROW_HEIGHT = 22;
const ROOT = 'total';
const FIRST_CHILD = 'test/pkg/agent.(*Target).start.func1';
const PANELS = { 'Root at top': '31', 'Root at bottom': '34' };
type Direction = keyof typeof PANELS;

const pointOf = async (panel: Locator, direction: Direction, row: number, part: number) => {
  const box = (await panel.locator('canvas').first().boundingBox())!;
  const fromRoot = (row + 0.5) * ROW_HEIGHT;
  const y = direction === 'Root at bottom' ? box.y + box.height - fromRoot : box.y + fromRoot;
  return [box.x + box.width * part, y] as const;
};

for (const direction of ['Root at top', 'Root at bottom'] as const) {
  test(`${direction}: a profile deeper than the panel opens at its root, and a click focuses a frame`, async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
    selectors,
    page,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: 'hierarchy.json' });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANELS[direction] });
    const panel = panelEditPage.panel.locator;
    const tooltip = panelEditPage.getByGrafanaSelector(selectors.components.Panels.Visualization.Tooltip.Wrapper);
    const resetZoom = panel.getByRole('button', { name: 'Reset zoom' });
    await expect.poll(() => huePixels(panel)).toBeGreaterThan(5000);
    const [canvasBox, panelBox] = [await panel.locator('canvas').first().boundingBox(), await panel.boundingBox()];
    expect(canvasBox!.height).toBeGreaterThan(panelBox!.height);

    await page.mouse.move(...(await pointOf(panel, direction, 0, 0.5)), { steps: 3 });
    await expect(tooltip).toContainText(ROOT);

    await page.mouse.click(...(await pointOf(panel, direction, 1, 0.1)));
    await expect(resetZoom).toBeVisible();
    await page.mouse.move(...(await pointOf(panel, direction, 1, 0.95)), { steps: 5 });
    await expect(tooltip).toContainText(FIRST_CHILD);

    await page.mouse.click(...(await pointOf(panel, direction, 0, 0.5)));
    await expect(resetZoom).toBeHidden();
  });
}

test('the Direction option turns a scrolled chart over and shows its root', async ({
  gotoPanelEditPage,
  readProvisionedDashboard,
  selectors,
  page,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'hierarchy.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: PANELS['Root at top'] });
  const panel = panelEditPage.panel.locator;
  const tooltip = panelEditPage.getByGrafanaSelector(selectors.components.Panels.Visualization.Tooltip.Wrapper);
  await expect.poll(() => huePixels(panel)).toBeGreaterThan(5000);

  const rootRow = await pointOf(panel, 'Root at top', 0, 0.5);
  await page.mouse.move(...rootRow, { steps: 3 });
  await expect(tooltip).toContainText(ROOT);
  await page.mouse.wheel(0, 400);
  await expect.poll(async () => (await pointOf(panel, 'Root at top', 0, 0.5))[1]).toBeLessThan(rootRow[1]);

  await panelEditPage.getCustomOptions('Hierarchy').getRadioGroup('Direction').check('Root at bottom');
  await expect(async () => {
    const { y, height } = (await panel.boundingBox())!;
    expect((await pointOf(panel, 'Root at bottom', 0, 0.5))[1]).toBeLessThan(y + height);
  }).toPass();
  await page.mouse.move(...(await pointOf(panel, 'Root at bottom', 0, 0.5)), { steps: 3 });
  await expect(tooltip).toContainText(ROOT);
});
