import { type DashboardPage, expect, test } from '@grafana/plugin-e2e';
import { readdirSync } from 'node:fs';
import { huePixels, landShare } from './canvasPixels';
import { tooltipDataLink } from './relationsFixtures';
import type { DashboardJson } from './relationsTypes';

const GEO_PANEL = 'grafana-echartsgeo-panel';
const GEO_DASHBOARDS = readdirSync('provisioning/dashboards/geo').filter((name) => name.endsWith('.json'));
const PANELS_WITH_MESSAGE: Record<string, string> = {
  'No data': 'No data',
  'Invalid frame: no location fields': 'Unable to find location fields.',
  'Invalid frame: swapped coordinates': 'Latitude must be between -90 and 90',
  'Invalid frame: layer filter matches no frame': 'The query refId filter matches no frame.',
};

const ZOOM_PANEL = '2';
const DATA_LINK_PANEL = '5';
const US_STATES_PANEL = '40';

const MIN_LAND_SHARE = 0.05;
const MIN_US_STATES_PIXELS = 5000;

const VIEW_CENTER = { lat: 46, lon: 14 };
const ROME = { lat: 41.9028, lon: 12.4964 };

const mercatorY = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);

async function openMap(dashboardPage: DashboardPage, panelId: string) {
  const { page, selectors } = dashboardPage.ctx;
  const panel = dashboardPage.getPanelById(panelId);
  const tooltip = dashboardPage.getByGrafanaSelector(selectors.components.Panels.Visualization.Tooltip.Wrapper);
  const center = async () => {
    const box = (await panel.locator.locator('canvas').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  await panel.scrollIntoView();
  await expect.poll(() => landShare(panel.locator)).toBeGreaterThan(MIN_LAND_SHARE);

  return {
    panel,
    tooltip,
    center,
    button: (name: string) => panel.locator.getByRole('button', { name }),
    expectRome: ({ zoom, panX = 0, panY = 0 }: { zoom: number; panX?: number; panY?: number }) =>
      expect(async () => {
        await page.mouse.move(0, 0);
        await expect(tooltip).toBeHidden({ timeout: 1000 });
        const middle = await center();
        const worldSize = 256 * 2 ** zoom;
        await page.mouse.move(
          middle.x + panX + ((ROME.lon - VIEW_CENTER.lon) / 360) * worldSize,
          middle.y + panY + (mercatorY(VIEW_CENTER.lat) - mercatorY(ROME.lat)) * worldSize
        );
        await expect(tooltip).toContainText('Rome', { timeout: 1000 });
      }).toPass({ timeout: 10_000 }),
  };
}

test.beforeEach('block all hosts but Grafana', async ({ page, baseURL }) => {
  const grafana = new URL(baseURL!).origin;
  await page.route(
    ({ origin }) => origin !== grafana,
    (route) => route.abort()
  );
});

for (const fileName of GEO_DASHBOARDS) {
  test(`${fileName}: each Geo panel draws its map or its intended message`, async ({
    gotoDashboardPage,
    readProvisionedDashboard,
    selectors,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: `geo/${fileName}` });
    const dashboardPage = await gotoDashboardPage(dashboard);
    const { panels = [] }: DashboardJson = { ...dashboard };
    const geoPanels = panels.filter(({ type }) => type === GEO_PANEL);
    expect(geoPanels).not.toHaveLength(0);

    for (const { id, title = '' } of geoPanels) {
      const panel = dashboardPage.getPanelById(String(id));
      await panel.scrollIntoView();
      if (title in PANELS_WITH_MESSAGE) {
        const message = panel.getByGrafanaSelector(selectors.components.Panels.Panel.PanelDataErrorMessage, {
          root: panel.locator,
        });
        await expect(message, title).toContainText(PANELS_WITH_MESSAGE[title]);
      } else {
        await expect.poll(() => landShare(panel.locator), title).toBeGreaterThan(MIN_LAND_SHARE);
      }
      await expect(panel.getErrorIcon(), title).toBeHidden();
    }
  });
}

test('a GeoJSON layer draws a file that Grafana serves', async ({ gotoDashboardPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'geo/geo-core-parity.json' });
  const { panel } = await openMap(await gotoDashboardPage(dashboard), US_STATES_PANEL);

  await expect.poll(() => huePixels(panel.locator)).toBeGreaterThan(MIN_US_STATES_PIXELS);
});

test('a hover on a marker shows its tooltip, and a click pins it', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'geo/legend-tooltip.json' });
  const { expectRome, tooltip } = await openMap(await gotoDashboardPage(dashboard), DATA_LINK_PANEL);
  const dataLink = tooltipDataLink(tooltip, 'Search Rome');

  await expectRome({ zoom: 4 });
  await expect(dataLink).toBeHidden();

  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(0, 0);
  await expect(dataLink).toHaveAttribute('href', 'https://duckduckgo.com/?q=Rome');
});

test('the zoom buttons change the zoom', async ({ gotoDashboardPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'geo/controls-and-view.json' });
  const { button, expectRome } = await openMap(await gotoDashboardPage(dashboard), ZOOM_PANEL);
  await expectRome({ zoom: 4 });

  await button('Zoom in').click();
  await expectRome({ zoom: 5 });

  await button('Zoom out').click();
  await button('Zoom out').click();
  await expectRome({ zoom: 3 });

  await button('Reset zoom').click();
  await expectRome({ zoom: 4 });
});

test('a drag moves the map, and Reset zoom moves it back', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'geo/controls-and-view.json' });
  const { button, center, expectRome } = await openMap(await gotoDashboardPage(dashboard), ZOOM_PANEL);
  const { x, y } = await center();

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 80, y - 60, { steps: 5 });
  await page.mouse.up();
  await expectRome({ zoom: 4, panX: 80, panY: -60 });

  await button('Reset zoom').click();
  await expectRome({ zoom: 4 });
});
