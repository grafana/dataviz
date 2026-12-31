# Changelog

## [0.8.0](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.7.0...grafana-relations-panel/v0.8.0) (2026-12-31)


### 🎉 Features

* **echarts:** attach the panel spec to each panel release ([#1242](https://github.com/grafana/dataviz/issues/1242)) ([d7e4480](https://github.com/grafana/dataviz/commit/d7e44808143be3d5932ad1467fda6ad95804fba1))
* **echarts:** data outside time range message like core ([#1144](https://github.com/grafana/dataviz/issues/1144)) ([b5de741](https://github.com/grafana/dataviz/commit/b5de741ebd8c7c342d5f740d6b68ed353862ef3e))
* **echarts:** generate the panel spec of each ECharts panel ([#1202](https://github.com/grafana/dataviz/issues/1202)) ([cb20e6b](https://github.com/grafana/dataviz/commit/cb20e6b097b7e08224445fd86a28c9788dfd7479))
* **echarts:** generate the panel spec of the stat panel from its options builder ([#1180](https://github.com/grafana/dataviz/issues/1180)) ([3f5c43a](https://github.com/grafana/dataviz/commit/3f5c43a15e1f8f0b75ea5da7daa9078c7343cf81))
* **echarts:** highlight the hovered series in the other panels ([#1132](https://github.com/grafana/dataviz/issues/1132)) ([b5d4cfb](https://github.com/grafana/dataviz/commit/b5d4cfb743a5720aaac0eaae2b3d764a3d0c406c))
* **echarts:** one click data links for timelines and heatmap ([#1149](https://github.com/grafana/dataviz/issues/1149)) ([7464ebb](https://github.com/grafana/dataviz/commit/7464ebbc78e76f7783ce3076d449a0c0a842e5cc))
* **relations:** let a dashboard turn off filters on a derived node by name ([b389060](https://github.com/grafana/dataviz/commit/b3890602f9c3f06a8ac022c6fb3171510f1ed9a2))


### 🐛 Bug Fixes

* **deps:** upgrade Grafana to 13.4.1 and use the upstream time range selector ([#1163](https://github.com/grafana/dataviz/issues/1163)) ([1b43e52](https://github.com/grafana/dataviz/commit/1b43e52413d0c1c34824a34396ee63f41d53c2df))
* **echarts:** draw threshold lines below the bars, as core ([#1176](https://github.com/grafana/dataviz/issues/1176)) ([de46675](https://github.com/grafana/dataviz/commit/de466751c4fe715ae1606fdc7492702f4054e258))
* **echarts:** ignore undrawn NaN bar labels when sizing bar value labels ([#1129](https://github.com/grafana/dataviz/issues/1129)) ([37cb9ee](https://github.com/grafana/dataviz/commit/37cb9eebdaedf43a20683061db27194e4885b19c))
* **echarts:** keep the emphasis of a hovered mark through a refresh ([#1384](https://github.com/grafana/dataviz/issues/1384)) ([9b51f62](https://github.com/grafana/dataviz/commit/9b51f62a5fbc5b5134ae285474d9e531cff4d925))
* **echarts:** keep the shared crosshair while the pointer is on a core panel ([7cbf967](https://github.com/grafana/dataviz/commit/7cbf96760ae03d2e20c8f3dffb71dbd52025efd7))
* **echarts:** make the field options of the panel specs exact ([#1397](https://github.com/grafana/dataviz/issues/1397)) ([2a4efd6](https://github.com/grafana/dataviz/commit/2a4efd6b4ebf68308890c46859fea5f92436eef4))
* **echarts:** patch zrender so labels like __proto__ do not change Object.prototype ([#1167](https://github.com/grafana/dataviz/issues/1167)) ([9bd11d2](https://github.com/grafana/dataviz/commit/9bd11d202e9d93115f475854f2eec1a1ba0b8af8))
* **echarts:** pick new axis ticks when a panel is resized ([#1252](https://github.com/grafana/dataviz/issues/1252)) ([4c3e8f8](https://github.com/grafana/dataviz/commit/4c3e8f81604b30400d301660dfb4d34dc62709f4))
* **echarts:** show a dot in the tooltip for a color from the value ([#1388](https://github.com/grafana/dataviz/issues/1388)) ([6923c4b](https://github.com/grafana/dataviz/commit/6923c4b96a048d6c6cc3383b336b6f69a373b2bb))

## [0.7.0](https://github.com/grafana/dataviz/compare/grafana-relations-panel/v0.6.0...grafana-relations-panel/v0.7.0) (2026-12-18)


### 🎉 Features

* **echarts:** add the Group width option to the cartesian panel ([#973](https://github.com/grafana/dataviz/issues/973)) ([fdf65ba](https://github.com/grafana/dataviz/commit/fdf65baedc3791e8eb112fa6f9ee0c7bf9934494))
* **echarts:** add the X Axis field picker to the cartesian bar panel ([#966](https://github.com/grafana/dataviz/issues/966)) ([369e35a](https://github.com/grafana/dataviz/commit/369e35af0f5fd2d7a7ab1e8638667792be8f340e))
* **echarts:** align the plots of the panels in a dashboard column ([#998](https://github.com/grafana/dataviz/issues/998)) ([07b96c5](https://github.com/grafana/dataviz/commit/07b96c5600ed05be0b806d3bb8cc5b38e9a7958d))
* **echarts:** Hide in area legend and tooltip toggles on pie, radar, stream, hierarchy and multi-value charts ([#909](https://github.com/grafana/dataviz/issues/909)) ([ce4d59b](https://github.com/grafana/dataviz/commit/ce4d59b9c5e5d75dda1edc0c73be9c7c493edd28))
* **echarts:** horizontal line for the shared crosshair ([eb431a0](https://github.com/grafana/dataviz/commit/eb431a0cf3342461a3bf7256b95887aeafb9aba7))
* **echarts:** horizontal line of the shared crosshair ([0b9dd8c](https://github.com/grafana/dataviz/commit/0b9dd8c1d305e173801c2eb9bc637741f67d2515))
* **echarts:** pan a y axis with a drag of its labels ([#994](https://github.com/grafana/dataviz/issues/994)) ([d940708](https://github.com/grafana/dataviz/commit/d940708ed5eae5799ffa6da32817a8fa928f90d2))
* **echarts:** publish any image for PR descriptions, comments and reviews ([#972](https://github.com/grafana/dataviz/issues/972)) ([4644c7c](https://github.com/grafana/dataviz/commit/4644c7c0934b9b2c7e12576fb8a64f913afd55ea))
* **echarts:** shared crosshair and shared tooltip between panels ([#893](https://github.com/grafana/dataviz/issues/893)) ([b199751](https://github.com/grafana/dataviz/commit/b19975185ab55d411d74aaa205be9d1a1c5f215d))
* **echarts:** shared crosshair for State timeline, Status history and Stream ([6e90de7](https://github.com/grafana/dataviz/commit/6e90de73fc5d60fac87704e35c00be5c48e48dcb))
* **echarts:** shared crosshair for State timeline, Status history and Stream ([3992c4b](https://github.com/grafana/dataviz/commit/3992c4bb7e0999ea7a8df98a694751e3ff25a3ca))


### 🐛 Bug Fixes

* **echarts:** apply soft limits after centered zero on a cartesian value axis ([#965](https://github.com/grafana/dataviz/issues/965)) ([200d262](https://github.com/grafana/dataviz/commit/200d2627e1c9ce0eebc466334a2ee9665229651b))
* **echarts:** draw Show thresholds for each y axis, with the core percentage range and line style ([#986](https://github.com/grafana/dataviz/issues/986)) ([8dc2be8](https://github.com/grafana/dataviz/commit/8dc2be8fb8343354dc5a711051dd33e7d3d1b75b))
* **echarts:** give a Right field its own axis in the cartesian panel ([#933](https://github.com/grafana/dataviz/issues/933)) ([b6f6dd0](https://github.com/grafana/dataviz/commit/b6f6dd02781221073fca5d1bbf8f2e13abce0445))
* **echarts:** hold the synced line only while core is locked ([dba2c72](https://github.com/grafana/dataviz/commit/dba2c72a5ffbe871fea8c064224ba60ee99fa8b9))
* **echarts:** keep a series with the Hide in area Legend toggle drawn after a legend click ([#987](https://github.com/grafana/dataviz/issues/987)) ([1535d06](https://github.com/grafana/dataviz/commit/1535d06352a3dcad12e702f3772803f2d8cdbaf7))
* **echarts:** no (right y-axis) legend text on the shared percent axis ([#985](https://github.com/grafana/dataviz/issues/985)) ([7891d3d](https://github.com/grafana/dataviz/commit/7891d3daecbd1e4523ef5f8acfc3c9acc84baea6))
* **echarts:** redraw a panel when the document loads a font ([#982](https://github.com/grafana/dataviz/issues/982)) ([4fe3415](https://github.com/grafana/dataviz/commit/4fe3415176260004d079b4838f0237f2a198f5bd))
* **relations:** accept pre-release Grafana builds in grafanaDependency ([#988](https://github.com/grafana/dataviz/issues/988)) ([f2c57a8](https://github.com/grafana/dataviz/commit/f2c57a88ac6ffcee533c4346689cf131b0b43054))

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
