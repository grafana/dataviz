import { expect, test } from '@grafana/plugin-e2e';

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
  await expect
    .poll(() =>
      panel.locator.locator('canvas').evaluateAll((layers: HTMLCanvasElement[]) =>
        layers.reduce((count, layer) => {
          const { data } = layer.getContext('2d')!.getImageData(0, 0, layer.width, layer.height);
          for (let i = 0; i < data.length; i += 4) {
            if (
              data[i + 3] > 0 &&
              Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 40
            ) {
              count++;
            }
          }
          return count;
        }, 0)
      )
    )
    .toBeGreaterThan(500);
  await expect(panel.getErrorIcon()).toBeHidden();
});
