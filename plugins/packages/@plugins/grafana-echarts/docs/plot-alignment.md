# Align the plots of the ECharts panels

The y axis labels of a panel set where its plot starts. Thus two panels in one column of a dashboard can show
the same time at different screen positions. There are two ways to align the plots.

## Automatic: Shared crosshair or Shared tooltip

Set the dashboard setting **Graph tooltip** to **Shared crosshair** or **Shared tooltip**
(**Settings > General > Panel options**), or press `Ctrl+O` (`Cmd+O` on macOS) to change it. Refer to
[Modify dashboard settings](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/modify-dashboard-settings/).

With one of these settings, the ECharts panels of a column start and end their plots at the same positions. A
column is the panels with the same left edge and the same width, to 1 px. The plots start at the position of the panel
with the widest y axis, and end at the position of the panel with the widest space on its right. Thus the plots
of a column have one width, and you can compare them.

No label is cut. The panels with the shorter labels get an empty space next to their y axis.

A legend on the right of a chart is a part of the space on its right. The other panels of the column then end
their plots where that legend starts.

The alignment is for each panel with a plot between axes: the cartesian charts, Heatmap, State timeline,
Status history and the stream charts. The provisioned dashboard `axis-alignment.json` shows it.

Limits:

- A panel with an other width, or an other left edge, keeps its own plot.
- A plot keeps one half of the width of its panel, or more. A panel whose aligned plot would be smaller keeps its
  own plot. A panel whose own plot is smaller than one half does not move the plots of the other panels.
- A panel reads the dashboard setting and its position when it draws. After you change the setting, refresh the
  dashboard. Do the same after you move a panel to an other column in edit mode and do not change its size: until
  then, the panel and the panels of the two columns can keep the old alignment.
- The plots align to 1 px.
- The panels draw first with their own plot, then move to the aligned position. A panel that Grafana loads later,
  when you scroll to it, can move the plots of the panels above it.
- Only the ECharts panels take part. A core panel, for example Time series, keeps its own plot. Use **Axis > Width**
  to align an ECharts panel with a core panel.
- The Renderer has no dashboard, thus no alignment.

## Manual: Axis > Width

Set the field option **Axis > Width** to the same value in each panel. The y axis then has a fixed size, as in
the core Time series panel, and a longer label is cut. The provisioned dashboard `cartesian-axis-width.json`
shows it, with a core Time series panel.

With the same width, the plot of an ECharts panel starts where the plot of a core Time series panel starts. This
is also true for an axis on the right and for an axis with a label (**Axis > Label**).
