import { expect, test } from './relationsFixtures';

// The change of the panel type from core Heatmap in a Grafana instance: Grafana calls the panel change handler
// with the options of the core panel, and saves the result. The Jest suite owns the mapping of each option
// (`src/modules/heatmap/panelChange.test.ts`).

// "core: Blues, 8 steps, reverse": the scheme, the steps and the reverse are not the core defaults.
const CORE_PANEL = { fileName: 'heatmap-core-parity-colors.json', panelId: 5 };

test('a change from core Heatmap to ECharts Heatmap saves the core options', async ({
  copyPanel,
  gotoPanelEditPage,
  page,
  selectors,
}) => {
  // Open the visualization picker on "All visualizations" (`VisualizationSelectPaneTab.Visualizations` is 0).
  // The default "Suggestions" tab draws a core Histogram preview. That preview fails on a heatmap-cells frame
  // with no `yMax` field, and the error page replaces the panel editor. Remove this line when the oldest tested
  // Grafana release has the fix: https://github.com/grafana/grafana/pull/137992
  await page.addInitScript(() => sessionStorage.setItem('VisualizationSelectPane.ListMode', '0'));
  const copy = await copyPanel(CORE_PANEL);
  const before = await copy.readSavedVersion();
  const panelEditPage = await gotoPanelEditPage({ dashboard: { uid: copy.uid }, id: copy.panelId });

  await panelEditPage.setVisualization('ECharts Heatmap');
  await expect(panelEditPage.panel.locator.locator('canvas').first()).toBeVisible();
  const { saveButton } = selectors.components.NavToolbar.editDashboard;
  await panelEditPage.getByGrafanaSelector(saveButton).click();
  await panelEditPage.getByGrafanaSelector(selectors.components.Drawer.DashboardSaveDrawer.saveButton).click();
  await expect.poll(() => copy.readSavedVersion()).toBeGreaterThan(before);

  const { type, options } = await copy.readSavedPanel();
  expect(type).toBe('grafana-echartsheatmap-panel');
  expect(options).toMatchObject({
    calculate: false,
    cellGap: 1,
    yAxis: { reverse: false },
    color: { mode: 'scheme', steps: 8, reverse: true, scale: 'exponential', exponent: 0.5 },
    tooltip: { mode: 'single' },
    // The core `color.scheme`.
    heatmapColorScheme: 'Blues',
    // The core legend is on, and it has no placement: core draws it below the chart.
    heatmapColorScale: { placement: 'bottom' },
  });
  // The handler does not copy an option that the panel does not read.
  expect(options?.yAxis).not.toHaveProperty('axisPlacement');
  expect(options?.tooltip).not.toHaveProperty('yHistogram');
  expect(options?.color).not.toHaveProperty('scheme');
});
