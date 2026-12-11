# Changelog

## [0.4.0](https://github.com/grafana/dataviz/compare/grafana-echartsparttowhole-panel/v0.3.0...grafana-echartsparttowhole-panel/v0.4.0) (2026-12-11)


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

## [0.3.0](https://github.com/grafana/dataviz/compare/grafana-echartsparttowhole-panel/v0.2.0...grafana-echartsparttowhole-panel/v0.3.0) (2026-12-09)


### 🎉 Features

* **build:** provide generic standalone plugin commands and metadata ([8872bbe](https://github.com/grafana/dataviz/commit/8872bbef4c22e6258a119453c332f78d1f580f3d))
* **cartesian:** keep the Time series options on a switch to the cartesian panel ([9ee2916](https://github.com/grafana/dataviz/commit/9ee291607ff0ecc44d3d898e05c42abeda14833c))
* **ECharts:** Gauge panel (beta) ([#240](https://github.com/grafana/dataviz/issues/240)) ([8e86401](https://github.com/grafana/dataviz/commit/8e86401293cfab7148d88326d11da4bf56d8c884))
* **pie:** add standalone build packaging and release configuration ([0fb70f5](https://github.com/grafana/dataviz/commit/0fb70f59b11d6509bc9173f8e5eb43b800644aaa))
* **pie:** add standalone build, packaging, and release configuration ([5ddfba1](https://github.com/grafana/dataviz/commit/5ddfba11782138fa614688918bc2f42840b17d6a))
* **standalone:** add viz-options.json to the viz drop (contract 12, 24, revision 21) ([#550](https://github.com/grafana/dataviz/issues/550)) ([#556](https://github.com/grafana/dataviz/issues/556)) ([ebd90d2](https://github.com/grafana/dataviz/commit/ebd90d2886feb3ffb90f83bc14b486ef03544d61))


### 🐛 Bug Fixes

* **echarts:** allow Grafana prereleases in grafanaDependency ([#48](https://github.com/grafana/dataviz/issues/48)) ([9a340f5](https://github.com/grafana/dataviz/commit/9a340f5025374283a4fa8dfa337d92637e6c6caa))
* **part-to-whole:** show the Animation switch for the funnel ([#845](https://github.com/grafana/dataviz/issues/845)) ([6a1b2aa](https://github.com/grafana/dataviz/commit/6a1b2aacd74cc4b8a80881ec5023ea35e5221c37))

## [0.2.0](https://github.com/grafana/dataviz/compare/grafana-echartsparttowhole-panel/v0.1.0...grafana-echartsparttowhole-panel/v0.2.0) (2026-12-03)


### 🎉 Features

* **pie:** add standalone build packaging and release configuration ([0fb70f5](https://github.com/grafana/dataviz/commit/0fb70f59b11d6509bc9173f8e5eb43b800644aaa))
* **pie:** add standalone build, packaging, and release configuration ([5ddfba1](https://github.com/grafana/dataviz/commit/5ddfba11782138fa614688918bc2f42840b17d6a))

## 0.1.0

Initial standalone Pie panel packaging.
