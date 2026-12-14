import { expect, test } from '@grafana/plugin-e2e';
import { huePixels } from './canvasPixels';

// The Stat panel in a Grafana instance: only the claim that needs the host. The built plugin loads and draws
// the value of a real data source. The Jest suites own the layout, the text and the colors of the cells.

test('the demo dashboard draws the stat panel and shows no error', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'stat/stat-basics.json' });
  const dashboardPage = await gotoDashboardPage(dashboard);
  // The first panel of the dashboard, so it is in the window and draws.
  const panel = dashboardPage.getPanelByTitle('ECharts: One value');
  // The value and the sparkline have the threshold color. An empty canvas and a canvas with only a gray
  // message have no pixel with a hue.
  await expect.poll(() => huePixels(panel.locator)).toBeGreaterThan(500);
  await expect(panel.getErrorIcon()).toBeHidden();
});
