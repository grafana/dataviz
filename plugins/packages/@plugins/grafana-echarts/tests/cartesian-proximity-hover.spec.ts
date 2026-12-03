import { expect, test } from '@grafana/plugin-e2e';

// The proximity hover of a time axis (`lib/echarts/tooltip/proximity`) in tooltip mode Single: the tooltip shows
// the series that draws nearest to the cursor. Each panel has the fields `a` and `b` in one stack or on one axis.
// The cursor moves down a column of the plot, and the test reads the series of each tooltip in that order.

// The step is less than the focus band (30 px), so the cursor does not go past a line with no tooltip.
const STEP_PX = 12;

// With unequal timestamps, a field has a point near the cursor (15 px) only in some columns, and the plot width
// changes with the Grafana version. The column moves right until the scan sees each series.
// shortcut: no column has the two fields when the points are more than 30 px apart, then use a smaller viewport.
// shortcut: with unequal timestamps, a build that reads the raw frames also has a column that passes. The cases
// with one time field find that regression. Use one known column when the test can read the plot geometry.
const COLUMN_STEP_PX = 5;
const COLUMNS = 5;

const FIELD_VALUES: Record<string, number[]> = {
  a: [10, 15, 18, 20, 22, 24, 25],
  b: [5, 6, 7, 8, 9],
};

const cases = [
  // `b` draws at the top of the stack, above `a`.
  { id: '1', title: 'Stacked lines', order: ['b', 'a'] },
  { id: '3', title: '100% stack', order: ['b', 'a'] },
  // No timestamp has the two fields. At a timestamp of `b`, `a` adds 0, so the points of `b` draw below `a`.
  { id: '9', title: 'Two stacked queries, unequal timestamps', order: ['a', 'b'] },
  // `b` draws below zero.
  { id: '5', title: 'Negative Y', order: ['a', 'b'] },
];

for (const { id, title, order } of cases) {
  test(`${title}: the tooltip shows the series that draws at the cursor`, async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
    selectors,
    page,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: 'cartesian/cartesian-proximity-hover.json' });
    // The edit page draws the panel at once. In the dashboard, a panel below the window does not draw.
    const panelEditPage = await gotoPanelEditPage({ dashboard, id });
    const canvas = panelEditPage.panel.locator.locator('canvas').first();
    const tooltip = panelEditPage.getByGrafanaSelector(selectors.components.Panels.Visualization.Tooltip.Wrapper);
    await canvas.waitFor();

    // The chart draws its lines after the canvas is in the page, so the scan runs again until it sees the lines.
    await expect(async () => {
      const box = (await canvas.boundingBox())!;
      let seen: string[] = [];
      for (let column = 0; column < COLUMNS && seen.length < order.length; column++) {
        const x = box.x + box.width * 0.15 + column * COLUMN_STEP_PX;
        seen = [];
        for (let y = box.y; y < box.y + box.height; y += STEP_PX) {
          await page.mouse.move(x, y);
          // The tooltip state updates in the frame after the mouse event.
          await page.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          );
          const text = (await tooltip.count()) > 0 ? await tooltip.first().innerText() : '';
          // The last two lines of the tooltip are the series label and the value.
          const [name, value] = text.split('\n').slice(-2);
          // `-` is the tooltip of a point with no field value. The column is then not valid, and the next one runs.
          if (value === '-') {
            seen = [];
            break;
          }
          if (name in FIELD_VALUES && seen.at(-1) !== name) {
            // The tooltip shows the field value, not the drawn value.
            expect(FIELD_VALUES[name]).toContain(Number(value));
            seen.push(name);
          }
        }
      }
      expect(seen).toEqual(order);
    }).toPass();
  });
}
