import { test, expect } from '@playwright/test';
import { draw, fixtureSpec, readMessages } from './harness';

for (const theme of ['dark', 'light']) {
  for (const width of [375, 1280]) {
    test(`standalone time selector at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await draw(
        page,
        { ...fixtureSpec('prometheus-line'), theme },
        { size: { width, height: 600 }, storageShim: false }
      );
      const app = page.frameLocator('#app');
      const trigger = app.getByTestId('data-testid TimePicker Open Button');
      await expect(trigger).toBeVisible();
      await expect(trigger).toHaveCSS('border-radius', '8px');
      await expect(trigger).toHaveCSS('font-weight', '500');
      await expect(app.getByRole('button', { name: 'Move time range backwards' })).toHaveCount(0);
      await expect(app.getByRole('button', { name: 'Move time range forwards' })).toHaveCount(0);
      await expect(app.getByRole('button', { name: 'Zoom out time range' })).toHaveCount(0);
      await trigger.click();
      await expect(app.getByRole('dialog', { name: 'Time range picker' })).toBeVisible();
      const base = await trigger.evaluate((el) => {
        const style = getComputedStyle(el);
        return { color: style.color, font: style.fontFamily };
      });
      await expect(app.getByText('5 minutes', { exact: true })).toHaveCSS('color', base.color);
      await expect(app.getByText('5 minutes', { exact: true })).toHaveCSS('font-family', base.font);
      const search = app.getByRole('textbox', { name: 'Search quick ranges' });
      await search.press('Enter');
      await expect(search).toBeVisible();
      expect((await readMessages(page)).filter((m) => m.type === 'refresh')).toHaveLength(0);
      await search.fill('3h');
      await search.press('Enter');
      await expect.poll(async () => (await readMessages(page)).filter((m) => m.type === 'refresh').length).toBe(1);
      expect((await readMessages(page)).filter((m) => m.type === 'error')).toEqual([]);
    });
  }
}

test('outside click closes the picker on a wide viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await draw(page, fixtureSpec('prometheus-line'), { size: { width: 1280, height: 600 } });
  const app = page.frameLocator('#app');
  await app.getByTestId('data-testid TimePicker Open Button').click();
  const dialog = app.getByRole('dialog', { name: 'Time range picker' });
  await expect(dialog).toBeVisible();
  await app.locator('body').click({ position: { x: 10, y: 590 } });
  await expect(dialog).toBeHidden();
});

test('the picker keeps its place and fits a short frame on both tabs', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await draw(page, fixtureSpec('prometheus-line'), { size: { width: 800, height: 360 } });
  const app = page.frameLocator('#app');
  await app.getByTestId('data-testid TimePicker Open Button').click();
  const dialog = app.getByRole('dialog', { name: 'Time range picker' });
  await expect(dialog).toBeVisible();
  const box = () =>
    dialog.evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { left, right, top, fits: bottom <= innerHeight };
    });
  const relative = await box();
  await app.getByRole('tab', { name: 'Absolute', exact: true }).click();
  await expect(app.getByTestId('data-testid Time Range from field')).toBeVisible();
  const absolute = await box();
  expect(relative.fits).toBe(true);
  expect(absolute).toEqual(relative);
});

test('the picker opens above its button when the space below is too small', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await draw(page, fixtureSpec('prometheus-line'), { size: { width: 800, height: 600 } });
  const app = page.frameLocator('#app');
  const trigger = app.getByTestId('data-testid TimePicker Open Button');
  // move the button group, which anchors the picker, near the bottom of the frame.
  await trigger.evaluate((el) => {
    const group = el.parentElement!;
    group.style.position = 'fixed';
    group.style.bottom = '120px';
    group.style.zIndex = '1';
  });
  await trigger.click();
  const dialog = app.getByRole('dialog', { name: 'Time range picker' });
  await expect(dialog).toBeVisible();
  const [button, picker] = await Promise.all([trigger.boundingBox(), dialog.boundingBox()]);
  expect(picker!.y + picker!.height).toBeLessThanOrEqual(button!.y);
  expect(picker!.y).toBeGreaterThanOrEqual(0);
});

test('Tab and Shift+Tab leave the relative range list', async ({ page }) => {
  await draw(page, fixtureSpec('prometheus-line'));
  const app = page.frameLocator('#app');
  await app.getByTestId('data-testid TimePicker Open Button').click();
  const search = app.getByRole('textbox', { name: 'Search quick ranges' });
  await search.focus();
  await page.keyboard.press('Tab');
  const preset = app.locator('[data-role="item"][tabindex="0"]');
  await expect(preset).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(search).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(preset).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(app.getByRole('tab', { name: 'Relative', exact: true })).toBeFocused();
});

test.describe('absolute calendar selection', () => {
  test.use({ timezoneId: 'UTC' });

  test('updates inputs and submits the selected dates in the renderer timezone', async ({ page }) => {
    await draw(page, { ...fixtureSpec('prometheus-line'), timeZone: 'America/New_York' });
    const app = page.frameLocator('#app');
    await app.getByTestId('data-testid TimePicker Open Button').click();
    await app.getByRole('tab', { name: 'Absolute', exact: true }).click();
    await expect(app.getByTestId('data-testid TimePicker copy button')).toBeHidden();
    await expect(app.getByTestId('data-testid TimePicker paste button')).toBeHidden();
    const from = app.getByTestId('data-testid Time Range from field');
    const to = app.getByTestId('data-testid Time Range to field');
    await from.fill('2026-11-01 10:00:00');
    await to.fill('2026-11-02 11:00:00');
    await app.getByRole('button', { name: 'Open calendar', exact: true }).first().click();
    const calendar = app.getByRole('dialog', { name: 'Calendar', exact: true });
    await calendar.getByRole('button', { name: 'November 5, 2026', exact: true }).click();
    await calendar.getByRole('button', { name: 'November 7, 2026', exact: true }).click();
    await calendar.getByRole('button', { name: 'Update inputs', exact: true }).click();
    await expect(from).toHaveValue('2026-11-05 00:00:00');
    await expect(to).toHaveValue('2026-11-07 23:59:59');
    expect((await readMessages(page)).filter((m) => m.type === 'refresh')).toEqual([]);
    await app.getByRole('button', { name: 'Apply time range', exact: true }).click();
    await expect
      .poll(async () => (await readMessages(page)).filter((m) => m.type === 'refresh'))
      .toEqual([
        {
          type: 'refresh',
          request: {
            id: expect.any(String),
            cause: 'timeRange',
            from: String(Date.parse('2026-11-05T00:00:00-05:00')),
            to: String(Date.parse('2026-11-07T23:59:59-05:00')),
          },
        },
      ]);
    await expect(app.getByRole('dialog', { name: 'Time range picker' })).toBeHidden();
    expect((await readMessages(page)).filter((m) => m.type === 'error')).toEqual([]);
  });
});
