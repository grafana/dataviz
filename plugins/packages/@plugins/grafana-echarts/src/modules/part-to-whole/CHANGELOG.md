# Changelog

## [0.5.0](https://github.com/grafana/dataviz/compare/piechart/v0.4.0...piechart/v0.5.0) (2026-12-18)


### 🎉 Features

* **echarts:** add Disconnect values to the cartesian panel ([#848](https://github.com/grafana/dataviz/issues/848)) ([fb44f2b](https://github.com/grafana/dataviz/commit/fb44f2b6fbf8305454663034ef486ce8603b768a))
* **echarts:** add the Constant transform to the cartesian panel ([#902](https://github.com/grafana/dataviz/issues/902)) ([d478aab](https://github.com/grafana/dataviz/commit/d478aab0923736e822cd7f35dd2f5ea4493e5a29))
* **echarts:** add the Group width option to the cartesian panel ([#973](https://github.com/grafana/dataviz/issues/973)) ([fdf65ba](https://github.com/grafana/dataviz/commit/fdf65baedc3791e8eb112fa6f9ee0c7bf9934494))
* **echarts:** add the per-field Show values switch to the cartesian panel ([#905](https://github.com/grafana/dataviz/issues/905)) ([9d28c31](https://github.com/grafana/dataviz/commit/9d28c31d04bd7f55720792853a6476853a5ac75c))
* **echarts:** add the series visibility filter to the cartesian legend ([#908](https://github.com/grafana/dataviz/issues/908)) ([cab9047](https://github.com/grafana/dataviz/commit/cab904736b48b69c9dbe2eca3f362351444364c5))
* **echarts:** add the X Axis field picker to the cartesian bar panel ([#966](https://github.com/grafana/dataviz/issues/966)) ([369e35a](https://github.com/grafana/dataviz/commit/369e35af0f5fd2d7a7ab1e8638667792be8f340e))
* **echarts:** align the plots of the panels in a dashboard column ([#998](https://github.com/grafana/dataviz/issues/998)) ([07b96c5](https://github.com/grafana/dataviz/commit/07b96c5600ed05be0b806d3bb8cc5b38e9a7958d))
* **echarts:** draw a true symlog axis in the cartesian panel ([#849](https://github.com/grafana/dataviz/issues/849)) ([b164399](https://github.com/grafana/dataviz/commit/b16439969c5e91bfaafb0193dcd06b3cb0510196))
* **echarts:** draw Gradient mode Scheme on cartesian line series ([#914](https://github.com/grafana/dataviz/issues/914)) ([9454be4](https://github.com/grafana/dataviz/commit/9454be4ee3f637ee9af7df9040ba66dc628df25f))
* **echarts:** edit and delete an annotation from the cartesian panel ([#907](https://github.com/grafana/dataviz/issues/907)) ([7742883](https://github.com/grafana/dataviz/commit/7742883228617aeec2561105ec6de653db39d76a))
* **echarts:** Hide in area legend and tooltip toggles on pie, radar, stream, hierarchy and multi-value charts ([#909](https://github.com/grafana/dataviz/issues/909)) ([ce4d59b](https://github.com/grafana/dataviz/commit/ce4d59b9c5e5d75dda1edc0c73be9c7c493edd28))
* **echarts:** pan a y axis with a drag of its labels ([#994](https://github.com/grafana/dataviz/issues/994)) ([d940708](https://github.com/grafana/dataviz/commit/d940708ed5eae5799ffa6da32817a8fa928f90d2))
* **echarts:** per-field bar width factor in the cartesian panel ([#906](https://github.com/grafana/dataviz/issues/906)) ([09cf6f1](https://github.com/grafana/dataviz/commit/09cf6f16ea89bd188eb69b9bb1f5f08dd76e970f))
* **echarts:** publish any image for PR descriptions, comments and reviews ([#972](https://github.com/grafana/dataviz/issues/972)) ([4644c7c](https://github.com/grafana/dataviz/commit/4644c7c0934b9b2c7e12576fb8a64f913afd55ea))
* **echarts:** publish canvas snapshot PNGs to a shots branch for PR descriptions ([#921](https://github.com/grafana/dataviz/issues/921)) ([ce17c33](https://github.com/grafana/dataviz/commit/ce17c3370c902b315efb6d5511f9a91e376fc08b))
* **echarts:** shared crosshair and shared tooltip between panels ([#893](https://github.com/grafana/dataviz/issues/893)) ([b199751](https://github.com/grafana/dataviz/commit/b19975185ab55d411d74aaa205be9d1a1c5f215d))
* **echarts:** shared crosshair for State timeline, Status history and Stream ([6e90de7](https://github.com/grafana/dataviz/commit/6e90de73fc5d60fac87704e35c00be5c48e48dcb))
* **echarts:** shared crosshair for State timeline, Status history and Stream ([3992c4b](https://github.com/grafana/dataviz/commit/3992c4bb7e0999ea7a8df98a694751e3ff25a3ca))


### 🐛 Bug Fixes

* **echarts:** apply soft limits after centered zero on a cartesian value axis ([#965](https://github.com/grafana/dataviz/issues/965)) ([200d262](https://github.com/grafana/dataviz/commit/200d2627e1c9ce0eebc466334a2ee9665229651b))
* **echarts:** draw Show thresholds for each y axis, with the core percentage range and line style ([#986](https://github.com/grafana/dataviz/issues/986)) ([8dc2be8](https://github.com/grafana/dataviz/commit/8dc2be8fb8343354dc5a711051dd33e7d3d1b75b))
* **echarts:** give a Right field its own axis in the cartesian panel ([#933](https://github.com/grafana/dataviz/issues/933)) ([b6f6dd0](https://github.com/grafana/dataviz/commit/b6f6dd02781221073fca5d1bbf8f2e13abce0445))
* **echarts:** keep a series with the Hide in area Legend toggle drawn after a legend click ([#987](https://github.com/grafana/dataviz/issues/987)) ([1535d06](https://github.com/grafana/dataviz/commit/1535d06352a3dcad12e702f3772803f2d8cdbaf7))
* **echarts:** keep the top-level color on deep sunburst rings ([#841](https://github.com/grafana/dataviz/issues/841)) ([d15d80d](https://github.com/grafana/dataviz/commit/d15d80ddb75ad121563ef00b3d7b65a8b5311495))
* **echarts:** no (right y-axis) legend text on the shared percent axis ([#985](https://github.com/grafana/dataviz/issues/985)) ([7891d3d](https://github.com/grafana/dataviz/commit/7891d3daecbd1e4523ef5f8acfc3c9acc84baea6))
* **echarts:** redraw a panel when the document loads a font ([#982](https://github.com/grafana/dataviz/issues/982)) ([4fe3415](https://github.com/grafana/dataviz/commit/4fe3415176260004d079b4838f0237f2a198f5bd))
* **echarts:** show no Single tooltip on a stacked point with no field value ([#917](https://github.com/grafana/dataviz/issues/917)) ([88b8a11](https://github.com/grafana/dataviz/commit/88b8a117c0d1a8219061ec1785d19ff52b682a53))
* **pie:** resolve standalone core identity without changing app metadata ([f8b6935](https://github.com/grafana/dataviz/commit/f8b6935343c134c4b4f35adf5764363f802f8382))

## [0.4.0](https://github.com/grafana/dataviz/compare/grafana-echartsparttowhole-panel/v0.3.0...grafana-echartsparttowhole-panel/v0.4.0) (2026-12-11)


### 🐛 Bug Fixes

* **echarts:** let a touch swipe scroll past heatmap, timeline and parallel charts ([#577](https://github.com/grafana/dataviz/issues/577)) ([a6ffa09](https://github.com/grafana/dataviz/commit/a6ffa098fd9598a594d19fd6f5bba49ffd90d5e2))
* **part-to-whole:** say what Hide in area hides on a pie ([#182](https://github.com/grafana/dataviz/issues/182)) ([#700](https://github.com/grafana/dataviz/issues/700)) ([ad023f3](https://github.com/grafana/dataviz/commit/ad023f3d90b57f7fd3d0f004a8be3f70e70dde00))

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
