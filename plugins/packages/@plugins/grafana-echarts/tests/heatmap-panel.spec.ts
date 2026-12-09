import { expect, test } from '@grafana/plugin-e2e';
import { type Locator } from '@playwright/test';

// The Heatmap panel in a Grafana instance: only the claims that need the host. The built plugin loads, the frames
// of real data sources draw cells, a real pointer opens the Grafana tooltip, a drag changes the dashboard time
// range, and the options pane redraws the chart. The Jest suites own the geometry of the cells, the axes and the
// color scale (`heatmap.canvas.test.tsx`), and the content of the tooltip (`lib/echarts/tooltip`).

const DENSE_CELLS = 'heatmap-core-parity-dense-cells.json';
// The first ECharts panel of the dashboard. Its frame is in the dashboard JSON and its time range is absolute.
const DENSE_CELLS_PANEL = '2';
// The data link that `DENSE_CELLS_PANEL` has in its field config.
const DATA_LINK = 'Sparse cells';
const DASHBOARD_RANGE_MS = 20 * 60 * 1000;

// The color scale has approximately 1 600 pixels with a hue. The panel with the fewest cells has
// approximately 10 000.
const MIN_CELL_PIXELS = 5000;

// One panel for each route of the data into the panel. The Jest suites test the options of each route.
const routes = [
  { name: 'dense cells', fileName: DENSE_CELLS, id: DENSE_CELLS_PANEL },
  { name: 'sparse cells', fileName: 'heatmap-core-parity-sparse-cells.json', id: '2' },
  { name: 'rows', fileName: 'heatmap-core-parity-legacy.json', id: '100' },
  // The transformer of the host calculates the cells, and each Grafana version supplies its own.
  { name: 'calculate from data', fileName: 'heatmap-core-parity-calculate.json', id: '100' },
  { name: 'matrix', fileName: 'heatmap-matrix.json', id: '1' },
];

/**
 * The number of pixels with a hue in all canvas layers of the panel. The axes, the grid and the labels are
 * gray, so only the cells and the color scale have a hue.
 */
function huePixels(panel: Locator): Promise<number> {
  return panel.locator('canvas').evaluateAll((layers: HTMLCanvasElement[]) =>
    layers.reduce((count, layer) => {
      const { data } = layer.getContext('2d')!.getImageData(0, 0, layer.width, layer.height);
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (data[i + 3] > 0 && Math.max(r, g, b) - Math.min(r, g, b) > 40) {
          count++;
        }
      }
      return count;
    }, 0)
  );
}

/** The time range in the URL, in milliseconds. Grafana writes each bound as an ISO time or as epoch milliseconds. */
function urlRangeMs(url: string): number {
  const { searchParams } = new URL(url);
  const ms = (bound: string) => (/^\d+$/.test(bound) ? Number(bound) : Date.parse(bound));
  return ms(searchParams.get('to') ?? '') - ms(searchParams.get('from') ?? '');
}

for (const { name, fileName, id } of routes) {
  test(`${name}: the panel draws cells and shows no error`, async ({ gotoPanelEditPage, readProvisionedDashboard }) => {
    const dashboard = await readProvisionedDashboard({ fileName });
    // The edit page draws the panel at once. In the dashboard, a panel below the window does not draw.
    const { panel } = await gotoPanelEditPage({ dashboard, id });
    await expect.poll(() => huePixels(panel.locator)).toBeGreaterThan(MIN_CELL_PIXELS);
    await expect(panel.getErrorIcon()).toBeHidden();
  });
}

test.describe('dense cells', () => {
  test('a hover shows the time and the value of the cell, and a click pins the tooltip with the data link', async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
    selectors,
    page,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DENSE_CELLS });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: DENSE_CELLS_PANEL });
    const panel = panelEditPage.panel.locator;
    const tooltip = panelEditPage.getByGrafanaSelector(selectors.components.Panels.Visualization.Tooltip.Wrapper);
    await expect.poll(() => huePixels(panel)).toBeGreaterThan(MIN_CELL_PIXELS);

    // The plot has 4 columns and 5 rows of cells. This point is in the second column (00:05) and the middle
    // row (4 to 8), away from the cell borders. The count of that cell in the dashboard JSON is 10.
    const box = (await panel.locator('canvas').first().boundingBox())!;
    const cell = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.5 };
    await page.mouse.move(cell.x, cell.y, { steps: 3 });
    // The time and the count identify the cell: no other cell of the 00:05 column has the count 10. The header
    // is the end of the bucket (00:10), as in core. The test does not read the row labels, because the Jest
    // suites own them.
    const expectCell = async () => {
      await expect(tooltip).toContainText('00:10:00');
      await expect(tooltip.getByText('10', { exact: true })).toBeVisible();
    };
    await expectCell();
    // Grafana shows the data links only in a pinned tooltip.
    await expect(tooltip.getByText(DATA_LINK)).toBeHidden();

    await page.mouse.click(cell.x, cell.y);
    // Move the pointer outside the plot and the tooltip: a pinned tooltip must stay open. Moving the pointer
    // to (0, 0) is how cartesian-proximity-hover.spec.ts leaves the plot.
    await page.mouse.move(0, 0);
    await expect(tooltip.getByText(DATA_LINK)).toBeVisible();
    await expectCell();
  });

  test('a drag on the plot changes the time range of the dashboard', async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
    page,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DENSE_CELLS });
    const { panel } = await gotoPanelEditPage({ dashboard, id: DENSE_CELLS_PANEL });
    await expect.poll(() => huePixels(panel.locator)).toBeGreaterThan(MIN_CELL_PIXELS);

    const box = (await panel.locator.locator('canvas').first().boundingBox())!;
    const y = box.y + box.height * 0.5;
    await page.mouse.move(box.x + box.width * 0.3, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, y, { steps: 5 });
    await page.mouse.up();

    // The drag is 30% of the canvas width, so the new range is less than the range of the dashboard.
    await expect.poll(() => urlRangeMs(page.url())).toBeLessThan(DASHBOARD_RANGE_MS);
    expect(urlRangeMs(page.url())).toBeGreaterThan(0);
  });

  test('an option change in the panel editor redraws the chart', async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: DENSE_CELLS });
    const panelEditPage = await gotoPanelEditPage({ dashboard, id: DENSE_CELLS_PANEL });
    const panel = panelEditPage.panel.locator;
    await expect.poll(() => huePixels(panel)).toBeGreaterThan(MIN_CELL_PIXELS);
    const withColorScale = await huePixels(panel);

    await panelEditPage.getCustomOptions('Heatmap legend').getRadioGroup('Placement').check('None');
    // Without the color scale, the cells use its space, so more pixels have a hue.
    await expect.poll(() => huePixels(panel)).toBeGreaterThan(withColorScale);
  });
});
