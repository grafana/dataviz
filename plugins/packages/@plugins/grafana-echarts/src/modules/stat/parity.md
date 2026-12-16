# Stat editor option parity

This document compares the ECharts **Stat** module ([module.tsx](./module.tsx)) with the core Grafana
[Stat panel](https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/stat/).

The option names, values and defaults are the ones of core Stat
([panelcfg.cue](https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/stat/panelcfg.cue)), so a
panel keeps its options when it changes type.

The Renderer draws the panel (`src/renderer/adapters/echarts/index.tsx`). The Renderer keeps the first 50 number fields, and gives
the `series-truncated` notice for more. With a calculation, each number field is one cell, so the Renderer shows
50 cells at most. With all values (`reduceOptions.values`), each row is one cell, and only the `limit` option
sets the number of cells: the Renderer does not cut the rows. With all fields (`reduceOptions.fields`), each text
field is one cell also. A text field is not a series, so the Renderer does not count it and does not cut it,
also when the Renderer cuts each number field of its frame.

Demo dashboard: the [stat basics dashboard][db-basics]. Each row has the ECharts panel at the left and the
core panel at the right, with the same data and options.

How to read the table:

- **Regression test**: `canvas:` names a case in the [canvas snapshot suite][canvas] (recorded draw calls).
  `integration:` names a case in the [integration suite][integration], which reads the drawn texts and
  counts. Other links are unit test files. `src/test/parityCitations.test.ts` fails when a cited case does
  not exist.
- **Demo panel**: the title of the row in the [stat basics dashboard][db-basics].

Layout arithmetic has its own unit tests: [layout.test.ts][layout].

## Status

The module has each option of core Stat. `Planned` rows are not written. The user guide is
[docs/stat.md](../../../docs/stat.md).

| Core option                                                       | Status      | Regression test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Demo panel                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reduceOptions` (Show, Calculation, Limit, Fields)                | Supported   | [fieldDisplays.test.ts][field-displays], [integration: draws the last value of the series, with its unit][integration], [canvas: All values: one cell for each row, with no sparkline and no percent change][canvas]                                                                                                                                                                                                                                                                                                                                | [all][db-basics]                                                                                                                                                                                                                                           |
| Standard options: unit, decimals, min, max, display name, color   | Supported   | [canvas: one value, stacked with a sparkline][canvas]                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | [One value][db-basics]                                                                                                                                                                                                                                     |
| Standard options: thresholds                                      | Supported   | [canvas: Value, with the color of a threshold][canvas]                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | [Thresholds][db-basics]                                                                                                                                                                                                                                    |
| Standard options: value mappings                                  | Supported   | [canvas: a mapped text in the color of the mapping][canvas]                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | [Value mappings and decimals][db-basics]                                                                                                                                                                                                                   |
| Standard options: No value                                        | Different   | [statIssue.test.ts][issue]                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | [No number field][db-basics]                                                                                                                                                                                                                               |
| Many values in an automatic grid                                  | Supported   | [canvas: four values in a grid][canvas], [canvas: twelve values in a grid, with no space for sparklines][canvas], [integration: draws the name of each value when the panel has more than one value][integration]                                                                                                                                                                                                                                                                                                                                   | [Four values, Eight values][db-basics]                                                                                                                                                                                                                     |
| `textMode` auto, value, value and name, name, none                | Supported   | [canvas: one value with its name, stacked with a sparkline][canvas], [canvas: Value: four values in a grid, with no names][canvas], [canvas: Name: the name as the large text][canvas], [canvas: None: the sparkline only][canvas], [integration: draws no name for one value when the panel has a title][integration], [integration: draws the name of one value when the panel has no title][integration], [integration: draws only the name in the Name text mode][integration], [integration: draws no text in the None text mode][integration] | [Text mode Name, Text mode None][db-basics]                                                                                                                                                                                                                |
| `wideLayout`                                                      | Supported   | [canvas: wide with a sparkline][canvas], [canvas: wide with no sparkline][canvas], [canvas: wide layout off][canvas]                                                                                                                                                                                                                                                                                                                                                                                                                                | [Wide layout, Wide layout off][db-basics]                                                                                                                                                                                                                  |
| `colorMode` none, value                                           | Supported   | [canvas: None][canvas], [canvas: Value, with the color of a threshold][canvas]                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | [Color mode None][db-basics]                                                                                                                                                                                                                               |
| `graphMode` none, area                                            | Supported   | [canvas: None: the value at the center, with no sparkline][canvas], [canvas: a gap for null values][canvas], [canvas: a gap for a missing interval][canvas], [canvas: rows that are not in time order][canvas], [canvas: a series with one row][canvas], [integration: draws one sparkline line for each value][integration], [integration: draws no sparkline when the graph mode is None][integration], [integration: draws no sparkline for a series with one row][integration]                                                                  | [Graph mode None, Sparkline gap for a missing interval, Sparkline rows not in time order][db-basics]                                                                                                                                                       |
| `colorMode` background gradient, background solid                 | Supported   | [canvas: Background Gradient][canvas], [canvas: Background Solid][canvas], [canvas: Background Gradient, four values in a grid][canvas], [colors.test.ts][colors]                                                                                                                                                                                                                                                                                                                                                                                   | [Color mode Background Gradient, Color mode Background Solid][db-basics]                                                                                                                                                                                   |
| `justifyMode` auto, center                                        | Supported   | [canvas: Center, stacked with a sparkline][canvas], [canvas: Center, wide with no sparkline][canvas], [canvas: Center, four values in a grid][canvas], [layout.test.ts][layout]                                                                                                                                                                                                                                                                                                                                                                     | [Text alignment Center, Text alignment Center, wide][db-basics]                                                                                                                                                                                            |
| `orientation` auto, horizontal, vertical                          | Supported   | [canvas: Horizontal: one cell for each row of the panel][canvas], [canvas: Vertical: one cell for each column of the panel][canvas], [repeater/layout.test.ts][repeater]                                                                                                                                                                                                                                                                                                                                                                            | [Orientation Horizontal, Orientation Vertical][db-basics]                                                                                                                                                                                                  |
| `text.titleSize`, `text.valueSize`                                | Supported   | [canvas: a set size for the name and for the value][canvas], [canvas: a set size for the value only, four values in a grid][canvas], [layout.test.ts][layout]                                                                                                                                                                                                                                                                                                                                                                                       | [Text size][db-basics]                                                                                                                                                                                                                                     |
| `showPercentChange`, `percentChangeColorMode`, `text.percentSize` | Supported   | [canvas: an increase, stacked with a sparkline][canvas], [canvas: wide with no sparkline][canvas], [canvas: four values in a grid, with the text alignment Center][canvas], [canvas: the text mode None][canvas], [canvas: the color mode Inverted][canvas], [canvas: the color mode Same as Value, four values in a grid][canvas], [canvas: a set size for the percent change][canvas], [percentChange.test.ts][percent-change], [flow.test.ts][flow]                                                                                              | [Percent change, Percent change centered inverted colors, Percent change no sparkline same color as the value][db-basics]                                                                                                                                  |
| Data links and actions                                            | Supported   | [integration: opens the link of a value with one link on a click][data-links], [integration: opens a menu with each link of a value with two links on a click][data-links], [integration: opens the menu on a click from the keyboard, which has no pointer position][data-links], [integration: gives the title of the link as the tooltip of a value with one link][data-links], [dataLinks.test.ts][data-links-unit]                                                                                                                             | [Data links, one link, Data links, two links][db-basics]                                                                                                                                                                                                   |
| Change of the panel type from core Stat                           | Supported   | [panelChange.test.ts][panel-change], [panelChange/stat.test.ts][import]                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | each core panel of the [dashboard][db-basics]                                                                                                                                                                                                              |
| Change of the panel type from other panel types                   | Supported   | [panelChange.test.ts][panel-change], [panelChange/singleStat.test.ts][single-stat]                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                                                                                                                                                                                                                                                            |
| Presets: the presets of core Stat                                 | Supported   | [presets.test.ts][presets]                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Preset Threshold value, Preset Threshold value with sparkline, Preset Threshold background, Preset Threshold background with sparkline, Preset Wide list, Preset List, Preset Horizontal threshold value, Preset Horizontal threshold value with sparkline |
| Migration of Stat JSON before 8.0                                 | Not planned |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                                                                                                                                                            |

The default color scheme is `thresholds`, as in core Stat, and not `palette-classic` as in the other ECharts
panels ([standardOptions.ts](../../lib/grafana/editor/stat/standardOptions.ts)). A new panel thus draws each
value in the color of its threshold. Regression tests: [standardOptions.test.ts][standard-options],
[canvas: Value, with the default color scheme of the panel][canvas]. Demo panel:
[Thresholds, default color scheme][db-basics].

Data links are as in core: the click, the cursor, the keyboard and the browser tooltip (see "Data links are DOM
elements above the canvas"). Field actions are not a difference: core Stat gives only the links of a value to
its menu, and does not handle actions.

[canvas]: ../../lib/components/stat.canvas.test.tsx
[integration]: ../../lib/components/stat.integration.test.tsx
[data-links]: ../../lib/components/stat-data-links.integration.test.tsx
[data-links-unit]: ../../lib/grafana/dataLinks.test.ts
[layout]: ../../lib/grafana/stat/layout.test.ts
[colors]: ../../lib/grafana/stat/colors.test.ts
[repeater]: ../../lib/grafana/repeater/layout.test.ts
[percent-change]: ../../lib/grafana/stat/percentChange.test.ts
[flow]: ../../lib/grafana/stat/flow.test.ts
[field-displays]: ../../lib/grafana/fieldDisplays.test.ts
[panel-change]: ./panelChange.test.ts
[presets]: ./presets.test.ts
[single-stat]: ../../lib/grafana/panelChange/singleStat.test.ts
[import]: ../../lib/grafana/panelChange/stat.test.ts
[issue]: ../../lib/echarts/charts/statIssue.test.ts
[standard-options]: ../../lib/grafana/editor/stat/standardOptions.test.ts
[db-basics]: ../../../provisioning/dashboards/stat/stat-basics.json

## Many values

The panel draws one cell for each value, with no limit of its own, as core Stat. The limit of "All values" is
the Limit option. All values are data items of one series, so a panel with 200 values has one ECharts series.
Regression tests: [integration: draws the name of each of %s values, and no name is cut][integration],
[layout.test.ts][layout]. Demo panels: [50 values, 200 values][db-basics].

Each value also has one DOM element above the canvas (see "Text for assistive tools"), and each resize of the
panel gives all of them a new position. With 200 values, a resize has no long task. With 2000 values, one
resize blocks the page for 0.8 to 0.9 s with no data link, and for 1.2 to 1.9 s with a data link, in a browser
check in Grafana 13.3.0. The time is the style work of the browser. Core Stat with links is in the same range.

## Text for assistive tools

Core Stat draws each cell as DOM text, which a screen reader reads. A canvas has no text. Each cell of this
panel has a DOM element above the canvas (`lib/components/ChartCells.tsx`). The element paints nothing, and its
text is the name and the value of the cell, with the percent change when the panel shows one:
"cpu: 72%, change 106%" ([accessibleText.ts](../../lib/grafana/stat/accessibleText.ts)). A screen reader moves
from cell to cell, as in core. The name and the value are in the text in each text mode. Regression tests:
[integration: gives each cell the name and the value of its value as text for a screen reader][integration],
[accessibleText.test.ts](../../lib/grafana/stat/accessibleText.test.ts).

A cell has a browser tooltip, as in core: the name or the value that the text mode hides. A cell with data
links has this tooltip also, because core Stat does not give `hasLinks` to `BigValue`. A cell with one link
shows the title of the link only when the text mode hides nothing. Regression tests:
[integration: gives the name that the text mode hides as the tooltip of a value with no link][data-links],
[integration: gives the name that the text mode hides, and not the title of the link, as the tooltip of a value with one link][data-links],
[integration: gives the name that the text mode hides as the tooltip of a value with two links][data-links],
[layout.test.ts][layout].

No check with a real screen reader is recorded. The checks are the tests above and the accessibility tree of
a browser.

## Streaming data

The panel draws each update of a query that streams, as core Stat
([streaming.ts](../../lib/echarts/charts/streaming.ts)). The other ECharts panels draw nothing until the query
is done. A live data source streams with no end, and the panel shows its last value. Regression tests:
[integration: draws the last value of each update while the data streams][integration],
[streaming.test.ts](../../lib/echarts/charts/streaming.test.ts). Demo panel: [Streaming data][db-basics].

## Change from core Stat

A change of the panel type from core Stat to this panel keeps the Stat options, the standard field options and
the overrides ([panelChange.ts](./panelChange.ts)). The option names and values are the ones of core, so the
adapter ([panelChange/stat.ts](../../lib/grafana/panelChange/stat.ts)) copies them and changes no value. The
status of each setting is in
[capabilities/stat.json](../../lib/grafana/panelChange/capabilities/stat.json).

The adapter reads only a core Stat panel that Grafana loaded. Grafana applies the migration of core Stat when
it loads that panel, so the adapter applies no migration.

A change from another panel type keeps `reduceOptions` and `orientation` when the previous panel has them, as
core Stat ([panelChange/singleStat.ts](../../lib/grafana/panelChange/singleStat.ts)). Core Gauge and core Bar
gauge have the two options. Grafana keeps the standard field options. Core Stat has no other rule for a panel
of Grafana 13. Its other rules are for the Angular Singlestat and Graph panels. Grafana 13.3.0 does not have
those panels: it changes them to core Stat and core Time series when it loads the dashboard
(`autoMigrateAngular`), so this panel never gets them as the previous type. This panel does not have those rules.
The result of the change also has the options that Grafana kept for this panel type.

## Migration of the panel JSON

The panel has no migration of its own JSON. The migration of core Stat (`sharedSingleStatMigrationHandler` of
`@grafana/ui`) has rules only for JSON from before Grafana 8.0: `valueOptions` and `fieldOptions` (before 7.0),
the field setting `title` (7.0), and the range of a percent unit (before 8.0). Grafana versions before the LTS
version are not a target of this panel, and this panel did not exist in those versions. The rules of core also
read `pluginVersion` as a Grafana version. The `pluginVersion` of a panel that this plugin saved is not one, so
the rules of core change that panel incorrectly.

To move a core Stat panel with old JSON to this panel, load the dashboard in Grafana and change the panel type.
Grafana applies the migration of core Stat before the change (see "Change from core Stat").

## Design decisions

- **One `custom` series, no coordinate system.** Each value is one data item. `renderItem` returns a group
  with the sparkline, the name and the value at pixel positions. The alternative was the `graphic` component,
  which is a new ECharts module in the bundle and has no data items for a click.
  [series-custom](https://echarts.apache.org/en/option.html#series-custom)
- **The layout is made in `renderItem`.** The panel builds the ECharts option only when the data or the
  options change, and not when the panel size changes. `renderItem` reads the chart size and asks for the
  layout, so the cells follow a resize.
- **`stat` is a routing token, not an ECharts series type.** The timeline family owns the `custom` token in
  `resolveChartModule`.
- **The sparkline is a polyline and a polygon in the same `custom` series.** It is not a `line` series on a
  `grid`. A panel with 50 values then has one series, not 50 grids and 50 series.
- **The font fit measures with the font that ECharts draws with** (`lib/grafana/fitFontSize.ts`). Core measures
  with the fixed family `Inter`. In Grafana the two are equal. In a host with no Inter font, the text fits its
  box in the fallback font, and only the font size differs from core.
- **The background colors are computed, not given to CSS.** Core gives the gradient to the browser as
  `linear-gradient(120deg, …)` with two `hsl(from …)` colors. A canvas has no CSS background, so
  `lib/grafana/stat/colors.ts` does the same arithmetic: the two HSL shifts, and the start and the end of the
  gradient line of CSS. The cell fill is an ECharts linear gradient with those pixel positions.
  [color](https://echarts.apache.org/en/option.html#color)
- **The text positions are pixel arithmetic for a flexbox.** Core gives the name, the value and the percent
  change to a CSS flexbox: a column in a stacked cell, and a row that wraps in a wide cell. The centered text
  alignment adds the gap `0.75ch`. `lib/grafana/stat/flow.ts` does the arithmetic of those flexbox rules, and
  `lib/grafana/stat/layout.ts` measures the texts and gives them to it as items.
- **The arrow of a percent change is an SVG path.** Core shows the `arrow-up` and `arrow-down` icons of Grafana.
  `lib/echarts/options/stat.ts` has the two paths, and draws one as a `path` element in the color of the text.
  In a wide cell, the bottom of the arrow is on the baseline of the text, which the layout gets from the metrics
  of the Inter font.
- **Data links are DOM elements above the canvas.** Core puts a cell with links in a DOM element: an `<a>` for
  one link, and a menu trigger for more. A canvas cell is not a DOM element, so `lib/components/ChartCells.tsx`
  puts the same element above each cell, at the box that the layout gives the cell. The element paints only
  its focus ring. The browser gives the click, the cursor, the keyboard focus, the Enter and Space keys and the
  tooltip, and the link handler of Grafana opens the link. For more links,
  `lib/components/DataLinksMenu.tsx` shows the Grafana context menu. The canvas of the panel gets no pointer
  event.
- **Layout code has no ECharts import** (`lib/grafana/stat/layout.ts`), and the option code has no Grafana UI
  import (`lib/echarts/options/stat.ts`). The `StatCell` model is the only type between them.

## Differences from core

- **Background gradient mix.** The two colors of the gradient are the same as in core, and so is the gradient
  line. The colors between them differ a little: in a browser check against core Stat in Grafana 13.3.0, the
  largest difference was 8 of 255 in one color channel. The canvas mixes the two colors in sRGB. The browser
  mixes the colors of a CSS gradient in Oklab when a color is not in a legacy format, and `hsl(from …)` is not.
  [Interpolation](https://developer.mozilla.org/en-US/docs/Web/CSS/gradient/linear-gradient#interpolation_in_rectangular_color_space)
- **No value.** When the data has no value, core Stat draws the "No value" text (or "No data") as a large
  value. This panel shows the data issue view: the "No value" text if the option is set, else the fix steps
  ("Cannot visualize data. Add a number field. ...").
- **Suffix baseline.** ECharts aligns the parts of a rich text at the bottom of the line. The suffix gets a
  bottom padding of 25% of the difference of the two font sizes, which puts it on the baseline of the value
  within about one pixel.
- **Text position.** CSS and the canvas do not put text at the same position in its line. In a browser check
  against core Stat in Grafana 13.3.0, the font sizes were equal, and a large text was a few pixels higher than
  in core. Parity means the same layout (wide or stacked, with or without a sparkline) and a font size within
  1px.
- **Panels with a `pluginVersion` before 8.0, or with none.** Core Stat runs its migration for a panel saved
  before Grafana 8.0, which sets `min` 0 and `max` 100 for the `percent` unit. The sparkline then has that
  range. This panel has no migration (see "Migration of the panel JSON"), so JSON with the type of this panel
  does not get the range: values from 40 to 45 draw a flat sparkline in core and a zigzag in this panel. The
  core panels of the demo dashboard have a `pluginVersion`,
  so the two columns compare. A change of the panel type from core Stat keeps the range that core added.
- **Sparkline rows out of time order.** Core sorts the rows of a sparkline only when `isLikelyAscendingVector`
  finds them out of order, and that function checks only some of the timestamps. In a long series it can miss
  two rows that are swapped, and the line then has gaps. This panel checks every timestamp, so it sorts those
  rows and draws the line with no gap. Demo panel: [Sparkline rows swapped in a long series][db-basics].
- **A name that is wider than its cell.** Core does not cut a name: a name with a set size that is wider than
  its cell goes out of the cell, or wraps at a space. This panel cuts that name at the width of its box, with
  an ellipsis. A name with no set size is fitted to its cell, and the two panels draw it in full.
- **Focus ring.** The focus ring of a cell with links is 2px in the cell. In core it is 2px out of the cell.
  The panel cuts what is out of the chart, so a ring out of a cell at the edge of the panel does not show.
- **Suggestions: many number fields.** The cards are those of core Stat, with one difference. Core has no limit
  of number fields for the "Stat" and "Stat - color background" cards. This panel gives no card for data with
  more than 50 number fields, because the cells of the card preview are then too small for text and the card
  is empty. Demo panel for the cards with one cell for each row: [Table of text and numbers][db-basics].
