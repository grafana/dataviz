# Gauge editor option parity

This document compares the ECharts **Gauge** module ([module.tsx](./module.tsx)) with the core Grafana **Gauge**
panel
([`public/app/plugins/panel/gauge/module.tsx`](https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/gauge/module.tsx)).

The panel is experimental (`"state": "beta"` in [plugin.json](./plugin.json)). The Renderer draws it (`src/renderer/adapters/echarts/index.tsx`). The Renderer keeps the first 50 number fields, and gives the `series-truncated` notice for more. With a calculation, each number field is one gauge, so the Renderer shows 50 gauges at most. With all values (`reduceOptions.values`), each row is one gauge, and only the `limit` option sets the number of gauges (25 with no `limit`): the Renderer does not cut the rows.

## Design

The panel draws one gauge for each value. Grafana reduces the frames to values with `getFieldDisplayValues`, as core
Gauge does. All gauges are in one ECharts instance: a grid layout gives each gauge a cell, and each gauge is one or
two ECharts `gauge` series.

| Step                       | Code                                                                               | Side                  |
| -------------------------- | ---------------------------------------------------------------------------------- | --------------------- |
| Frames to values           | `resolveFieldDisplays`, `applyPercentUnitRange` ([fieldDisplays.ts][src-displays]) | Grafana               |
| Values to the gauge model  | `resolveGaugeValues` ([converters/gauge.ts][src-conv])                             | Grafana to plain data |
| Panel to cells             | `layoutRepeaterCells` ([repeater/layout.ts][src-repeater])                         | Pixel arithmetic      |
| Cell to arcs and text      | `layoutGaugeGeometry`, `layoutGaugeText` ([gauge/layout.ts][src-layout])           | Pixel arithmetic      |
| Model and layout to series | `getGaugeSeries` ([options/gauge.ts][src-opts])                                    | ECharts               |
| Join of the steps          | `gaugeChartModule` ([charts/gauge.ts][src-chart])                                  | Both                  |

The option names, the option values and the defaults are those of core Gauge, so the options of a core panel keep
their meaning.

## Decisions

- **Two series for each gauge.** The first series is the threshold band: a thin outer ring with the color of each
  threshold step and no data. The second series is the value bar: a grey track and a progress arc in the value
  color. One series cannot do the two jobs, because the threshold colors then replace the grey track and the
  progress arc hides the thresholds below the value.
- **Segments.** A segmented bar has no progress arc: the axis line has one color stop for each segment and a
  transparent stop for each space between the segments (`getGaugeSegmentStops`). A segment that starts before
  the value has the color of its start value, from the display processor of the field, as core. A small gauge
  gets fewer segments than `segmentCount`, with the arithmetic of core `getOptimalSegmentCount`.
- **Text fit.** The font sizes come from `fitFontSize` ([fitFontSize.ts][src-fit]). It measures with the font family
  of the theme, the family that ECharts draws with. All gauges of a panel get the font sizes of the longest value
  and the longest name. The gauge uses normal letter spacing so the dashboard's letter spacing does not make
  the drawn names wider than the names that ECharts measures.
- **Name in small gauges.** The name keeps a font size of at least 10px. On both arcs and circles, the title
  gets the width inside the bar at the height of the name. ECharts adds an ellipsis when the name does not fit.
  Only the drawn title is shortened. The series and the accessible name keep the full name.
  See [canvas: long names in a %s grid][canvas].
- **Angles.** An arc gauge covers 220 degrees with the opening down: ECharts `startAngle: 200`, `endAngle: -20`.
  These are the core constants `ARC_START = 250` and `ARC_END = 110`, changed to the angle convention of ECharts.
- **Color default.** The panel sets no default for the Color option (`useFieldConfig({})`), as core Gauge. Grafana
  colors a field with no color scheme from its thresholds, so the result is the `thresholds` default of the stat
  panel.
- **Shared pieces of the stat panel.** The gauge uses the pieces that have no stat code: the streaming rule
  (`drawsWhileStreaming`), the accessible name (`getStatAccessibleText`), the data link click
  (`useDataLinkClicks`, `getStatHitElement`), and the panel change rule (`keepSingleStatOptions`).
- **Data links are a click on the canvas.** A gauge with links gets one invisible rectangle of the size of its
  cell, in a `custom` series that is the first series and is above the gauges. A panel with no link has no such
  series. The stat parity doc gives the reason and the parts ([stat/parity.md](../stat/parity.md)).
- **Panel change.** A change from each other panel type keeps the reduction of the data and the orientation, as
  the handler of core Gauge (`sharedSingleStatPanelChangedHandler`). The panel does not read the orientation yet.
  The result starts from the options that Grafana kept for this panel type, so a change to another panel type and
  back keeps the gauge options.

## Coverage columns

- **Regression test**: the test that pins the behaviour. `canvas:` is a case of the [canvas suite][canvas].
  `integration:` is a case of the [integration suite][integration]. `unit:` names a unit test file.
  "needs e2e" marks what these tests cannot prove.
- **Demo panel**: the provisioned dashboard panel that shows the option. Live links assume the package stack on
  port 3020.

## Core options

| Core option                                                  | ECharts gauge                                             | Status    | Regression test                                                                                                                                                                                                                                                     | Demo panel                                                                 |
| ------------------------------------------------------------ | --------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Value options (`reduceOptions`)                              | `addStandardDataReduceOptions`, default `lastNotNull`     | Supported | [unit: resolveFieldDisplays][t-displays], [unit: resolveGaugeModel][t-chart]                                                                                                                                                                                        | [gauge-basics.json][db-basics] · [#8 live][live-8]                         |
| Standard options: min, max                                   | Range of the bar; equal limits move apart                 | Supported | [canvas: percentage thresholds on a range that is not 0 to 100][canvas], [unit: resolveGaugeRange][t-conv]                                                                                                                                                          | [gauge-basics.json][db-basics] · [#2 live][live-2]                         |
| Standard options: unit, decimals, mappings, no value         | From the Grafana display processor                        | Supported | [canvas: percent unit uses the range 0 to 100][canvas], [canvas: no value draws the track only][canvas]                                                                                                                                                             | [gauge-basics.json][db-basics] · [#8 live][live-8]                         |
| Standard options: color                                      | Color of the progress arc                                 | Supported | [unit: resolveGaugeModel][t-chart]                                                                                                                                                                                                                                  | [gauge-basics.json][db-basics] · [#2 live][live-2]                         |
| Standard options: thresholds (absolute and percentage)       | Threshold band and value color                            | Supported | [canvas: arc (the default)][canvas], [canvas: percentage thresholds on a range that is not 0 to 100][canvas], [unit: resolveGaugeThresholds][t-conv]                                                                                                                | [gauge-basics.json][db-basics] · [#8 live][live-8]                         |
| Percent units get the range 0 to 100 / 0 to 1                | `applyPercentUnitRange`                                   | Supported | [canvas: percent unit uses the range 0 to 100][canvas], [unit: applyPercentUnitRange][t-displays]                                                                                                                                                                   | [gauge-basics.json][db-basics] · [#8 live][live-8]                         |
| Prefix and suffix of the value at 70% of the value font size | `getGaugeValueText`, rich text of `detail`                | Supported | [canvas: percent unit uses the range 0 to 100][canvas], [canvas: a currency prefix draws smaller than the value][canvas], [unit: getGaugeValueText][t-options]                                                                                                      | [gauge-basics.json][db-basics] · [#8 live][live-8]                         |
| Style (`shape`): Circle / Arc                                | `shape`; `getGaugeAngles`                                 | Supported | [canvas: arc (the default)][canvas], [canvas: circle][canvas]                                                                                                                                                                                                       | [gauge-basics.json][db-basics] · [#4 live][live-4]                         |
| Bar width factor (`barWidthFactor`)                          | `barWidthFactor`; `layoutGaugeGeometry`                   | Supported | [canvas: thin bar][canvas], [canvas: wide bar][canvas]                                                                                                                                                                                                              | [gauge-basics.json][db-basics] · [#9 live][live-9]                         |
| Text mode (`textMode`)                                       | `textMode`; `resolveGaugeTextParts`                       | Supported | [canvas: value and name][canvas], [canvas: name][canvas], [canvas: none][canvas], [integration: draws the value of one gauge and no name][integration]                                                                                                              | [gauge-basics.json][db-basics] · [#10 live][live-10]                       |
| Show thresholds (`showThresholdMarkers`)                     | `showThresholdMarkers`; `getGaugeBandSeries`              | Supported | [canvas: no threshold band][canvas], [integration: draws fewer shapes with no threshold band][integration]                                                                                                                                                          | [gauge-basics.json][db-basics] · [#9 live][live-9]                         |
| Many values, automatic grid                                  | `layoutRepeaterCells`                                     | Supported | [canvas: four gauges in a grid, with names][canvas], [canvas: four circles in a grid][canvas], [unit: layoutRepeaterCells][t-repeater]                                                                                                                              | [gauge-basics.json][db-basics] · [#6 live][live-6]                         |
| Light and dark theme                                         | Track and text colors from the theme; `resolveGaugeStyle` | Supported | [canvas: light theme draws a light track and dark text][canvas], [unit: resolveGaugeModel][t-chart]                                                                                                                                                                 | —                                                                          |
| Value outside the range                                      | Bar at the nearest limit; the text shows the real value   | Supported | [canvas: above the maximum draws a full bar][canvas], [canvas: below the minimum draws an empty bar][canvas]                                                                                                                                                        | —                                                                          |
| Suggestions (Gauge, Circular gauge)                          | `gaugeSuggestionsSupplier`                                | Supported | [unit: gaugeSuggestionsSupplier][t-suggest]; the cards need e2e                                                                                                                                                                                                     | —                                                                          |
| Orientation (`orientation`)                                  | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Gauge size (`sizing`, `minVizWidth`, `minVizHeight`)         | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Segments (`segmentCount`, `segmentSpacing`)                  | `segmentCount`, `segmentSpacing`; `getGaugeSegmentStops`  | Supported | [canvas: segments with a small spacing][canvas], [canvas: segments with a large spacing][canvas], [unit: getGaugeSegmentStops][t-options]                                                                                                                           | [gauge-basics.json][db-basics] · [#18 live][live-18] · [#20 live][live-20] |
| Bar style (`barShape`)                                       | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Endpoint marker (`endpointMarker`)                           | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Neutral value (`neutral`)                                    | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Show sparkline (`sparkline`)                                 | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Show labels (`showThresholdLabels`)                          | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Effects (`effects.gradient`, `barGlow`, `centerGlow`)        | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Text size (`text.titleSize`, `text.valueSize`)               | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Data links and actions menu                                  | `getDataLinks`; `getGaugeHitSeries`                       | Partial   | [integration: opens the link of a value with one link on a click][links], [integration: opens a menu with each link of a value with two links on a click][links], [integration: opens the links of the clicked value when the panel has more than one value][links] | [gauge-basics.json][db-basics] · [#12 live][live-12] · [#14 live][live-14] |
| Streaming data                                               | `drawsWhileStreaming`                                     | Supported | [integration: draws the last value of each update while the data streams][integration], [unit: drawsWhileStreaming][t-streaming]                                                                                                                                    | [gauge-basics.json][db-basics] · [#16 live][live-16]                       |
| Text for assistive tools                                     | `getAccessibleText`                                       | Supported | [integration: gives the chart the name and the value of each gauge as its accessible name][integration]                                                                                                                                                             | —                                                                          |
| Presets                                                      | —                                                         | Not yet   | —                                                                                                                                                                                                                                                                   | —                                                                          |
| Migration and panel change handlers                          | `keepSingleStatOptions`                                   | Partial   | [unit: module][t-module], [unit: keepSingleStatOptions][t-single-stat]                                                                                                                                                                                              | —                                                                          |

## Known differences from core

- A gauge of a field with no threshold step draws no threshold band.
- The panel has no legend or panel tooltip. Core shows the full name on hover over a shortened name. The canvas
  has no separate hover target for the name. To read the field names, open **Inspect > Data** in the panel menu.
  Screen readers get the full display name and value of each gauge from the chart's accessible name.
- Data links open only with the pointer. In core, a gauge with links takes the keyboard focus and opens its link
  or its menu with Enter or Space. Field actions are not in the menu
  ([#541](https://github.com/grafana/dataViz/issues/541)).
- A change from core Gauge keeps the reduction of the data and the standard field options, and not the gauge
  options (`shape`, `barWidthFactor`, `segmentCount`, `segmentSpacing`, `textMode`, `showThresholdMarkers`): Grafana does not keep the options in a
  change of panel type ([#544](https://github.com/grafana/dataViz/issues/544)).
- A value text with the rich text syntax of ECharts (`{name|text}`), or a prefix or a suffix with `}`, draws at one
  font size.
- When no field gives a value and the "No value" option is set, core draws one empty gauge with the text of the
  option. The ECharts gauge shows its message view, because the message tells the user how to correct the data.
- A suggestion has the options, the field config and the score of the core suggestion, without `sparkline`: this
  panel does not have that option yet. A preview card uses the shared card options of this package
  (`previewCardOptions`), not the card options of core (unit `short`, a limit of 4 values).

[canvas]: ../../lib/components/gauge.canvas.test.tsx
[integration]: ../../lib/components/gauge.integration.test.tsx
[t-displays]: ../../lib/grafana/fieldDisplays.test.ts
[t-conv]: ../../lib/echarts/converters/gauge.test.ts
[t-options]: ../../lib/echarts/options/gauge.test.ts
[t-chart]: ../../lib/echarts/charts/gauge.test.ts
[t-repeater]: ../../lib/grafana/repeater/layout.test.ts
[t-suggest]: ./suggestions.test.ts
[links]: ../../lib/components/gauge-data-links.integration.test.tsx
[t-streaming]: ../../lib/echarts/charts/streaming.test.ts
[t-module]: ./module.test.ts
[t-single-stat]: ../../lib/grafana/panelChange/singleStat.test.ts
[src-displays]: ../../lib/grafana/fieldDisplays.ts
[src-conv]: ../../lib/echarts/converters/gauge.ts
[src-repeater]: ../../lib/grafana/repeater/layout.ts
[src-layout]: ../../lib/grafana/gauge/layout.ts
[src-opts]: ../../lib/echarts/options/gauge.ts
[src-chart]: ../../lib/echarts/charts/gauge.ts
[src-fit]: ../../lib/grafana/fitFontSize.ts
[db-basics]: ../../../provisioning/dashboards/gauge/gauge-basics.json
[live-2]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=2
[live-4]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=4
[live-6]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=6
[live-8]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=8
[live-9]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=9
[live-10]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=10
[live-12]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=12
[live-14]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=14
[live-16]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=16
[live-18]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=18
[live-20]: http://localhost:3020/d/b7c1d2e3-f4a5-4b60-9c71-d8e9f0a1b2c3?viewPanel=20
