# TableNG in the Renderer sandbox

This file records if `TableNG` of `@grafana/table` can draw in the sandbox of the Renderer ([issue 266](https://github.com/grafana/dataviz/issues/266)). The sandbox is `<iframe sandbox="allow-scripts">` with the default content security policy of MCP Apps and no network. [renderer.md](renderer.md#tests) describes it.

The result with `@grafana/ui` 13.3.2: the table draws and its interactions work, if the App does three things first and its build replaces the Monaco code editor. The result with `@grafana/ui` 13.4.0: the App build fails, so the table cannot draw.

## The check

`tests-renderer/table.spec.ts` is the check. `pnpm run test:renderer-sandbox` runs it with the other sandbox tests, and so does the `Renderer` workflow. To run only this file:

```bash
pnpm run build:renderer && pnpm run build:renderer-harness
pnpm exec playwright test -c playwright.renderer.config.ts table.spec
```

The test App is `scripts/renderer-harness/table.mjs`. It draws `TableNG` with the peers of the harness and with no Renderer, because the Renderer has only the Table view spike ([renderer.md](renderer.md#table-view-spike)), which has no filter, no pagination and no cell inspector. The frame has one field of each type: time, string, number, boolean and other (an object).

If a result in this file changes, the test fails. Then change the test and this file together.

## Versions

- `@grafana/table` is the workspace package. It exports `TableNG` of `@grafana/ui/unstable`.
- `@grafana/ui` and `@grafana/data` are 13.3.2, the version that the workspace pins.
- The issue asks for a comparison with Grafana 13.4. The test does not hold this result, because the workspace does not pin 13.4. It comes from one build on 2026-12-11, with a temporary pnpm override of `@grafana/ui`, `@grafana/data`, `@grafana/schema`, `@grafana/i18n` and `@grafana/e2e-selectors` to 13.4.0. See Blockers.

## What works

Each line is an assertion of the test, but the `@grafana/runtime` line. The harness build holds that line: `webpack.renderer-harness.config.ts` fails the build if a module imports `@grafana/runtime`, and `pnpm run test:renderer-sandbox` runs that build.

| Capability         | Result                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| Draw               | A frame of 1000 rows with mixed types draws with no request, no CSP report and no error.          |
| Styles             | The emotion styles and the CSS of `@grafana/react-data-grid` apply (`style-src 'unsafe-inline'`). |
| Virtualization     | The grid has `aria-rowcount` 1001, and the document has fewer than 30 rows.                       |
| Sizing             | The grid fills the `width` and `height` that the App gives.                                       |
| Keyboard           | The arrow keys move the selected cell.                                                            |
| Sorting            | A click on a header sorts the rows.                                                               |
| Filters            | The filter popup opens in a portal in `body`, and a value filter changes the rows.                |
| Pagination         | `enablePagination` shows the pages, and the next page button changes the rows.                    |
| Cell inspection    | The inspector drawer opens in a portal and shows the text of a cell.                              |
| Code editor tab    | The inspector of an object cell shows the value in the Code editor tab, with no error.            |
| `@grafana/runtime` | The bundle of the test App has no `@grafana/runtime` module.                                      |
| Monaco             | The bundle of the test App has no Monaco module.                                                  |

## What the App must do

1. **Replace `localStorage` before the peers load.** The module of `TableNG` imports the sparkline cell, and `components/uPlot/utils` of `@grafana/ui` calls `createLogger` when it loads. `createLogger` reads `window.localStorage` through `store` of `@grafana/data`. In the sandbox this read throws a `SecurityError`, so the App script stops and nothing draws. `scripts/renderer-harness/storageShim.mjs` shows the workaround: a `localStorage` property on `window` that keeps nothing. The Renderer cannot do this, because the peers load before the Renderer. Rule `renderer.112` of the viz contract 1.35.0 gives this step to the App. See Blockers.
2. **Fill the icon cache with the icons of the table.** With no icon, a button that has only an icon has no size, so a person cannot click it. These icons are not in `src/renderer/iconList.json` today:
   - `unicons/arrow-down` and `unicons/arrow-up`: the sort direction.
   - `unicons/ellipsis-v`: the page list.
   - `unicons/eye`: the Inspect value button of a cell.
   - `unicons/filter`: the filter button of a header.
   - `unicons/text-fields`: the Match case button of the filter popup. `@grafana/ui` does not ship this SVG, so `src/renderer/icons/` needs a copy ([renderer.md](renderer.md#icons)).

   The table also uses `angle-down`, `angle-left`, `angle-right`, `copy`, `search` and `times`, which are in the list. The test found the icons of its states only. The header menu, the columns sidebar and the cell types that it does not draw can need more.

3. **Bundle `@grafana/ui/unstable` and its lazy imports into the one file.** The App build must resolve `ol/format/WKT` and `prismjs/components/prism-json`, which the `.mjs` files of `@grafana/ui` import with no file extension. webpack needs `resolve.fullySpecified: false` for `.mjs` files (`webpack.renderer-harness.config.ts`). The App of mcp-grafana uses Vite: this check did not build with Vite.
4. **Replace the Monaco code editor in the build.** `TableNG` imports the cell inspector, and the cell inspector imports `components/Monaco/CodeEditor` of `@grafana/ui`. In the sandbox, Monaco asks for its icon font (a `.ttf` file), which `default-src 'none'` blocks, and it throws two `Unexpected usage` errors, because it cannot start its worker. In a build with one file, Monaco is also 3.5 MB. `webpack.renderer-harness.config.ts` shows the workaround ([issue 831](https://github.com/grafana/dataviz/issues/831)):
   - It replaces `components/Monaco/CodeEditor` with `scripts/renderer-harness/codeEditor.mjs`, which shows the value in a `<pre>` element. The Code editor tab of the inspector then has no line numbers and no colors.

   With the replacement, the minified test App of the table is 2.7 MB. Without it, it is 6.2 MB. This step stays until `@grafana/table` has no Monaco import ([issue 831](https://github.com/grafana/dataviz/issues/831)).

## Blockers

- **`@grafana/ui` 13.4.0 does not build.** In 13.4.0, nine files of `TableNG` import `@grafana/data/internal`, for example `Cells/PillCell.mjs` and `Filter/utils.mjs`. `@grafana/data` 13.4.0 does not export `./internal` and does not ship a file for it. So the App build fails with `"./internal" is not exported`, and an alias cannot repair it. The wrapper of `@grafana/table` over `@grafana/ui/unstable` works only up to 13.3. From 13.4, the table needs the extracted grid ([issue 665](https://github.com/grafana/dataviz/issues/665)).
- **This package does not use the contract version that has the rule for the `localStorage` step.** Rule `renderer.8` of the contract says: "If the browser blocks `localStorage`, the Renderer still works." With a table adapter, the script of an App that does not replace `localStorage` stops at the `SecurityError` and nothing draws. The first test shows this. Rule `renderer.112` of the viz contract 1.35.0 says that the App defines the property before the peers load ([grafana/viz-contract#186](https://github.com/grafana/viz-contract/issues/186)). This package uses contract 1.23.0. So the table adapter needs contract 1.35.0 or later in this package and in the App, or a table that does not read `localStorage` when it loads.
- **The size of the App.** `@grafana/ui` is a peer, so the Renderer bundle does not grow. But the App build keeps only the modules of a peer that some code imports, and the charts import nothing of `TableNG`. `TableNG` imports Monaco, OpenLayers (the geo cell) and uPlot (the sparkline cell). With one file and no chunks, all of them go into the App. Step 4 of the App removes Monaco. OpenLayers and uPlot stay ([issue 667](https://github.com/grafana/dataviz/issues/667)).
- **`@grafana/ui/unstable` is not a stable entry.** It can change in each Grafana release. The pinned version and this check find a break.

## Not checked

- A draw with Grafana 13.4, because the build fails (see Blockers).
- The Copy to Clipboard button of the inspector. The sandbox can block the clipboard.
- The cell types that the frame of the test does not have: sparkline, gauge, image, geo, markdown, pill, data links and actions.
- Nested frames, the footer, the header menu and the columns sidebar.
- The light theme.
