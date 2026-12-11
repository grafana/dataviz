# Pie Chart

Standalone ECharts panel for Pie, Donut, and Funnel charts. Supports categorical values, reductions, legends, tooltips, and field overrides. Requires Grafana 13.1 or later.

The standalone plugin uses Grafana’s core `piechart` identity for this standalone distribution. The ECharts app retains the module’s original identity. Installing it alone does not select it over Grafana’s built-in Pie chart. To test the external implementation, install its artifact in an isolated instance, explicitly configure `[plugin.piechart] as_external = true`, and restart Grafana. Select **Pie chart** when adding a panel.

See [Grafana configuration](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#as_external). Core option compatibility and release validation remain separate requirements; this identity change does not establish them.

Version: %VERSION%
