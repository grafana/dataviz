# Align the plots of the ECharts panels

The y axis labels of a panel set where its plot starts. Thus two panels in one column of a dashboard can show
the same time at different screen positions. There are two ways to align the plots.

## Automatic: Shared crosshair or Shared tooltip

Set the dashboard setting **Graph tooltip** to **Shared crosshair** or **Shared tooltip**
(**Settings > General > Panel options**), or press `Ctrl+O` (`Cmd+O` on macOS) to change it. Refer to
[Modify dashboard settings](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/modify-dashboard-settings/).

With one of these settings:

- The ECharts panels with the same left edge start their plots at the same position: the position of the
  panel with the widest y axis.
- The ECharts panels with the same right edge end their plots at the same position.

No label is cut. The panels with the shorter labels get an empty space next to their y axis.

The alignment is for each panel with a plot between axes: the cartesian charts, Heatmap, State timeline,
Status history and the stream charts. The provisioned dashboard `axis-alignment.json` shows it.

Limits:

- A panel reads the dashboard setting when it draws. After you change the setting, refresh the dashboard.
- The plots align to 1 px.
- The panels draw first with their own plot, then move to the aligned position. A panel that Grafana loads later,
  when you scroll to it, can move the plots of the panels above it.
- Only the ECharts panels take part. A core panel, for example Time series, keeps its own plot. Use **Axis > Width**
  to align an ECharts panel with a core panel.
- A panel with a legend on its right has an other right edge than a panel without, so their plots do not end at the
  same position.
- The Renderer has no dashboard, thus no alignment.

## Manual: Axis > Width

Set the field option **Axis > Width** to the same value in each panel. The y axis then has a fixed size, as in
the core Time series panel, and a longer label is cut. The provisioned dashboard `cartesian-axis-width.json`
shows it.

The plot starts at the width plus the space between the labels and the plot, which is not the same number of
pixels as in a core panel with the same width.
