# Changelog

## [0.6.0](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.5.0...grafana-relations-panel/v0.6.0) (2026-12-16)


### 🎉 Features

* **echarts:** add Disconnect values to the cartesian panel ([#848](https://github.com/grafana/dataviz/issues/848)) ([fb44f2b](https://github.com/grafana/dataviz/commit/fb44f2b6fbf8305454663034ef486ce8603b768a))
* **echarts:** add the Constant transform to the cartesian panel ([#902](https://github.com/grafana/dataviz/issues/902)) ([d478aab](https://github.com/grafana/dataviz/commit/d478aab0923736e822cd7f35dd2f5ea4493e5a29))
* **echarts:** add the per-field Show values switch to the cartesian panel ([#905](https://github.com/grafana/dataviz/issues/905)) ([9d28c31](https://github.com/grafana/dataviz/commit/9d28c31d04bd7f55720792853a6476853a5ac75c))
* **echarts:** add the series visibility filter to the cartesian legend ([#908](https://github.com/grafana/dataviz/issues/908)) ([cab9047](https://github.com/grafana/dataviz/commit/cab904736b48b69c9dbe2eca3f362351444364c5))
* **echarts:** draw a true symlog axis in the cartesian panel ([#849](https://github.com/grafana/dataviz/issues/849)) ([b164399](https://github.com/grafana/dataviz/commit/b16439969c5e91bfaafb0193dcd06b3cb0510196))
* **echarts:** draw Gradient mode Scheme on cartesian line series ([#914](https://github.com/grafana/dataviz/issues/914)) ([9454be4](https://github.com/grafana/dataviz/commit/9454be4ee3f637ee9af7df9040ba66dc628df25f))
* **echarts:** edit and delete an annotation from the cartesian panel ([#907](https://github.com/grafana/dataviz/issues/907)) ([7742883](https://github.com/grafana/dataviz/commit/7742883228617aeec2561105ec6de653db39d76a))
* **echarts:** per-field bar width factor in the cartesian panel ([#906](https://github.com/grafana/dataviz/issues/906)) ([09cf6f1](https://github.com/grafana/dataviz/commit/09cf6f16ea89bd188eb69b9bb1f5f08dd76e970f))
* **echarts:** publish canvas snapshot PNGs to a shots branch for PR descriptions ([#921](https://github.com/grafana/dataviz/issues/921)) ([ce17c33](https://github.com/grafana/dataviz/commit/ce17c3370c902b315efb6d5511f9a91e376fc08b))
* **relations:** show field options for the active color scheme and layout ([13a274b](https://github.com/grafana/dataviz/commit/13a274bb1459c6ed2cd0b81a1f1f003c0e45e0c0))
* **relations:** show field options for the active color scheme and layout ([cc6fb91](https://github.com/grafana/dataviz/commit/cc6fb91b6490514c35b61f389e4a79fbe3966246))


### 🐛 Bug Fixes

* **echarts:** keep the top-level color on deep sunburst rings ([#841](https://github.com/grafana/dataviz/issues/841)) ([d15d80d](https://github.com/grafana/dataviz/commit/d15d80ddb75ad121563ef00b3d7b65a8b5311495))
* **echarts:** show no Single tooltip on a stacked point with no field value ([#917](https://github.com/grafana/dataviz/issues/917)) ([88b8a11](https://github.com/grafana/dataviz/commit/88b8a117c0d1a8219061ec1785d19ff52b682a53))
* **relations:** give a legend hover the same label highlight as a node hover ([#775](https://github.com/grafana/dataviz/issues/775)) ([c9f4263](https://github.com/grafana/dataviz/commit/c9f42635dff14c6113736e9f005ef4cbb25d922b))

## [0.5.0](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.4.0...grafana-relations-panel/v0.5.0) (2026-12-14)


### 🐛 Bug Fixes

* **relations:** keep pending node positions and view across saves ([#839](https://github.com/grafana/dataviz/issues/839)) ([e03a622](https://github.com/grafana/dataviz/commit/e03a622a9a481bdbfc309dbf12c7af346e3145dc))

## [0.4.0](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.3.0...grafana-relations-panel/v0.4.0) (2026-12-11)


### 🐛 Bug Fixes

* **echarts:** let a touch swipe scroll past heatmap, timeline and parallel charts ([#577](https://github.com/grafana/dataviz/issues/577)) ([a6ffa09](https://github.com/grafana/dataviz/commit/a6ffa098fd9598a594d19fd6f5bba49ffd90d5e2))
* **relations:** color derived nodes by name under the by-name palette ([#766](https://github.com/grafana/dataviz/issues/766)) ([e115cda](https://github.com/grafana/dataviz/commit/e115cda7c181e0d1f06ed394b9f7b1c40836d207))
* **relations:** keep the chord gradient on each ribbon after a resize ([#697](https://github.com/grafana/dataviz/issues/697)) ([999490e](https://github.com/grafana/dataviz/commit/999490e88c4fde8ab7a000bbdc0d0605709e6fc6))
* **relations:** offer filters on a derived node only from the edges that touch it ([#767](https://github.com/grafana/dataviz/issues/767)) ([d3af866](https://github.com/grafana/dataviz/commit/d3af866be4acfd2445d2926fc5a396d319e0cc70))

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
