# Changelog

## [0.4.0](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.3.0...grafana-relations-panel/v0.4.0) (2026-12-11)


### 🎉 Features

* **boxplot:** draw several boxplot series side by side ([#495](https://github.com/grafana/dataviz/issues/495)) ([#507](https://github.com/grafana/dataviz/issues/507)) ([ec89906](https://github.com/grafana/dataviz/commit/ec89906ccb8e1774b28e45c673b042671804a8d3))
* **heatmap:** draw dashboard annotations and add them from the chart ([#602](https://github.com/grafana/dataviz/issues/602)) ([650e9b6](https://github.com/grafana/dataviz/commit/650e9b6c92b9ef7b339131dd05c23a343a8990df))
* **multivariate:** use field Min and Max for the axis range ([#695](https://github.com/grafana/dataviz/issues/695)) ([de16f9f](https://github.com/grafana/dataviz/commit/de16f9f043ec3862e1066ea9fcd4d35ce49c56b1))


### 🐛 Bug Fixes

* **echarts:** let a touch swipe scroll past heatmap, timeline and parallel charts ([#577](https://github.com/grafana/dataviz/issues/577)) ([a6ffa09](https://github.com/grafana/dataviz/commit/a6ffa098fd9598a594d19fd6f5bba49ffd90d5e2))
* **gauge:** fit the gauges to the new size after a panel resize ([#696](https://github.com/grafana/dataviz/issues/696)) ([fb9e402](https://github.com/grafana/dataviz/commit/fb9e4024cab86d7c73b60b4ba31b98f62dae11c6))
* **histogram:** draw zero and negative native histogram buckets on a symlog x axis ([#716](https://github.com/grafana/dataviz/issues/716)) ([be17199](https://github.com/grafana/dataviz/commit/be17199d436588473243732239121ffcaa091e12))
* **histogram:** keep hidden axis overrides from splitting stacks ([#618](https://github.com/grafana/dataviz/issues/618)) ([19acf3d](https://github.com/grafana/dataviz/commit/19acf3d3c0055a9ca501a2f3adc4ad9210d7abc0))
* **part-to-whole:** say what Hide in area hides on a pie ([#182](https://github.com/grafana/dataviz/issues/182)) ([#700](https://github.com/grafana/dataviz/issues/700)) ([ad023f3](https://github.com/grafana/dataviz/commit/ad023f3d90b57f7fd3d0f004a8be3f70e70dde00))
* **relations:** color derived nodes by name under the by-name palette ([#766](https://github.com/grafana/dataviz/issues/766)) ([e115cda](https://github.com/grafana/dataviz/commit/e115cda7c181e0d1f06ed394b9f7b1c40836d207))
* **relations:** keep the chord gradient on each ribbon after a resize ([#697](https://github.com/grafana/dataviz/issues/697)) ([999490e](https://github.com/grafana/dataviz/commit/999490e88c4fde8ab7a000bbdc0d0605709e6fc6))
* **relations:** offer filters on a derived node only from the edges that touch it ([#767](https://github.com/grafana/dataviz/issues/767)) ([d3af866](https://github.com/grafana/dataviz/commit/d3af866be4acfd2445d2926fc5a396d319e0cc70))
* **stat:** sort the sparkline rows when two timestamps are swapped ([#701](https://github.com/grafana/dataviz/issues/701)) ([f78dfc0](https://github.com/grafana/dataviz/commit/f78dfc0c28b6a3c27093d800162a846b2459ef5e))

## [0.3.0](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.2.1...grafana-relations-panel/v0.3.0) (2026-12-09)


### 🎉 Features

* **build:** provide generic standalone plugin commands and metadata ([8872bbe](https://github.com/grafana/dataviz/commit/8872bbef4c22e6258a119453c332f78d1f580f3d))

## [0.2.1](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.2.0...grafana-relations-panel/v0.2.1) (2026-12-03)


### 🐛 Bug Fixes

* **relations:** remove Wrap from Label overflow until it wraps ([#183](https://github.com/grafana/dataviz/issues/183)) ([#383](https://github.com/grafana/dataviz/issues/383)) ([2132970](https://github.com/grafana/dataviz/commit/21329702b2829e70bedfe68557567ae867648852))

## [0.2.0](https://github.com/grafana/dataViz/compare/grafana-relations-panel/v0.1.2...grafana-relations-panel/v0.2.0) (2026-10-15)


### 🎉 Features

* **relations:** describe options for Grafana Assistant ([#53](https://github.com/grafana/dataViz/issues/53)) ([2b94ff6](https://github.com/grafana/dataViz/commit/2b94ff668bdbfd7eac899d0dc22acc6b1164b60a))
* **relations:** release the panel with release-please ([#22](https://github.com/grafana/dataViz/issues/22)) ([54d4d11](https://github.com/grafana/dataViz/commit/54d4d11e5298263c16d0b94cc7b14396b840eb42))


### 🐛 Bug Fixes

* **relations:** allow Grafana prereleases in grafanaDependency ([#45](https://github.com/grafana/dataViz/issues/45)) ([3566f8e](https://github.com/grafana/dataViz/commit/3566f8ef5a7752f1a0de39ceb1ceb0539f1460c4))

## [0.1.2](https://github.com/grafana/dataViz/compare/grafana-relations-panel/v0.1.1...grafana-relations-panel/v0.1.2) (2026-10-14)


### 🐛 Bug Fixes

* **relations:** load README images from the plugin, not the internal repo

## [0.1.1](https://github.com/grafana/dataViz/compare/grafana-relations-panel/v0.1.0...grafana-relations-panel/v0.1.1) (2026-10-13)


### 🐛 Bug Fixes

* **relations:** allow Grafana prereleases in grafanaDependency ([#45](https://github.com/grafana/dataViz/issues/45)) ([3566f8e](https://github.com/grafana/dataViz/commit/3566f8ef5a7752f1a0de39ceb1ceb0539f1460c4))

## [0.1.0](https://github.com/grafana/dataViz/compare/grafana-relations-panel/v0.0.1...grafana-relations-panel/v0.1.0) (2026-10-13)


### 🎉 Features

* **relations:** release the panel with release-please ([#22](https://github.com/grafana/dataViz/issues/22)) ([54d4d11](https://github.com/grafana/dataViz/commit/54d4d11e5298263c16d0b94cc7b14396b840eb42))

## 0.0.1

- The panel adds graph, Sankey, and chord visualizations for connected data.
- Presets provide starting points for service maps, circular networks, weighted flows, mutual relations, and time networks.
- Grafana field configuration controls value mappings, tooltips, data links, legends, and colors.
- Panel configuration controls graph layouts, labels, time navigation, interactions, and data safety limits.
