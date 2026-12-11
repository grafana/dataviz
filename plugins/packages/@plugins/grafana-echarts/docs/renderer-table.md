# TableNG in the Renderer sandbox

This file records if `TableNG` of `@grafana/table` can draw in the sandbox of the Renderer ([issue 266](https://github.com/grafana/dataviz/issues/266)). The sandbox is `<iframe sandbox="allow-scripts">` with the default content security policy of MCP Apps and no network. [renderer.md](renderer.md#tests) describes it.

The result: the table draws and its interactions work, if the App does two things first. The code editor of the cell inspector does not work correctly.

## The check

`tests-renderer/table.spec.ts` is the check. `pnpm run test:renderer-sandbox` runs it with the other sandbox tests, and so does the `Renderer` workflow. To run only this file:

```bash
pnpm run build:renderer && pnpm run build:renderer-harness
pnpm exec playwright test -c playwright.renderer.config.ts table.spec
```

The test App is `scripts/renderer-harness/table.mjs`. It draws `TableNG` with the peers of the harness and with no Renderer, because the Renderer has no table adapter. The frame has one field of each type: time, string, number, boolean and other (an object).

If a result in this file changes, the test fails. Then change the test and this file together.

## Versions

- `@grafana/table` is the workspace package. It exports `TableNG` of `@grafana/ui/unstable`.
- `@grafana/ui` and `@grafana/data` are 13.3.2, the version that the workspace pins.
- The issue asks for a comparison with Grafana 13.4. This check does not do it: npm has no 13.4 release of `@grafana/ui`. Do the check again when the workspace pins 13.4.

## What works

Each line is an assertion of the test.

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
| `@grafana/runtime` | The bundle of the test App has no `@grafana/runtime` module.                                      |

## What the App must do

1. **Replace `localStorage` before the peers load.** The module of `TableNG` imports the sparkline cell, and `components/uPlot/utils` of `@grafana/ui` calls `createLogger` when it loads. `createLogger` reads `window.localStorage` through `store` of `@grafana/data`. In the sandbox this read throws a `SecurityError`, so the App script stops and nothing draws. `scripts/renderer-harness/storageShim.mjs` shows the workaround: a `localStorage` property on `window` that keeps nothing. The Renderer cannot do this, because the peers load before the Renderer.
2. **Fill the icon cache with the icons of the table.** With no icon, a button that has only an icon has no size, so a person cannot click it. These icons are not in `src/renderer/iconList.json` today:
   - `unicons/arrow-down` and `unicons/arrow-up`: the sort direction.
   - `unicons/ellipsis-v`: the page list.
   - `unicons/eye`: the Inspect value button of a cell.
   - `unicons/filter`: the filter button of a header.
   - `unicons/text-fields`: the Match case button of the filter popup. `@grafana/ui` does not ship this SVG, so `src/renderer/icons/` needs a copy ([renderer.md](renderer.md#icons)).

   The table also uses `angle-down`, `angle-left`, `angle-right`, `copy`, `search` and `times`, which are in the list. The test found the icons of its states only. The header menu, the columns sidebar and the cell types that it does not draw can need more.

3. **Bundle `@grafana/ui/unstable` and its lazy imports into the one file.** The App build must resolve `ol/format/WKT` and `prismjs/components/prism-json`, which the `.mjs` files of `@grafana/ui` import with no file extension. webpack needs `resolve.fullySpecified: false` for `.mjs` files (`webpack.renderer-harness.config.ts`). The App of mcp-grafana uses Vite: this check did not build with Vite.

## Blockers

- **The code editor of the cell inspector.** The inspector of an object cell opens on its Code editor tab, which is Monaco. Monaco asks for its icon font (a `.ttf` file), and `default-src 'none'` blocks it. Monaco also throws two `Unexpected usage` errors, because it cannot start its worker. The text shows, but the errors are not caught. The adapter must not show this tab: for example, it can set no `inspect` option on a field, or the extracted grid ([issue 665](https://github.com/grafana/dataviz/issues/665)) can leave the code editor out.
- **The size of the entry.** `@grafana/ui/unstable` also exports CodeMirror, and `TableNG` imports Monaco, OpenLayers (the geo cell) and uPlot (the sparkline cell). With one file and no chunks, all of them are in the App. The minified test App of the table is 6.2 MB. The test App of all the charts is 4.4 MB.
- **`@grafana/ui/unstable` is not a stable entry.** It can change in each Grafana release. The pinned version and this check find a break.

## Not checked

- The comparison with Grafana 13.4 (see Versions).
- The Copy to Clipboard button of the inspector. The sandbox can block the clipboard.
- The cell types that the frame of the test does not have: sparkline, gauge, image, geo, markdown, pill, data links and actions.
- Nested frames, the footer, the header menu and the columns sidebar.
- The light theme.
