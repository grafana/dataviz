# Render benchmarks

Manual benchmarks for the ECharts render path. **Not wired into CI** — they need a
real browser, take a few minutes, and their absolute numbers are machine-specific.
The one exception is `bench:heatmap`, which a workflow runs on some PRs: see
"The budget check" below.
Run them when you are changing how data reaches ECharts, or re-litigating one of
the decisions in [docs/performance.md](../../docs/performance.md) or
[docs/dataset.md](../../docs/dataset.md).

They drive a real Chromium (via the `@playwright/test` browser already installed
for e2e) against the exact `echarts` version this repo depends on — the dist
bundle is injected from `node_modules`, not vendored, so it cannot drift.

```sh
pnpm run bench:dataset          # tuples vs dataset, and what the perf levers are worth
pnpm run bench:dataset-tooltip  # what params.value contains under a dataset
pnpm run bench:dirty-rect       # why useDirtyRect is off: the artifact + the non-benefit
pnpm run bench:force-resize     # compare force-graph resize paths
pnpm run bench:relations-refresh # measure full Relations data refreshes
pnpm run bench:heatmap-vs-core  # compare the ECharts Heatmap with the core Heatmap (needs a running Grafana)
pnpm run bench:heatmap          # the same, and fail when a measure is over its budget
pnpm run bench:flame-graph-vs-core # compare the ECharts flame graph with core Flame graph (needs a running Grafana)
```

## `bench:heatmap-vs-core`

This benchmark compares the ECharts Heatmap panel with the core Heatmap panel in a running Grafana. It needs
Grafana, because the core panel does not exist outside Grafana. `bench:flame-graph-vs-core` uses the same method.

1. Run `pnpm run build`.
2. Start Grafana: `GRAFANA_PORT=<port> GRAFANA_CONTAINER_NAME=echarts-<task>-<port> pnpm run server`.
3. Run `GRAFANA_PORT=<port> pnpm run bench:heatmap-vs-core`.

The dense cases and the sparse cases take approximately 40 minutes. The calculate cases take approximately
20 minutes. To measure only some cases, give a regular expression for the case name. For example,
`pnpm run bench:heatmap-vs-core 'dense-(1000|10000|100000)$'` takes approximately 10 minutes.

The command saves one temporary dashboard through the Grafana HTTP API and deletes it at the end. The dashboard has a
core panel and an ECharts panel with equal options for each case. A case is one frame shape (dense cells, sparse cells,
or calculate from data) at 1k, 10k, 100k, or 500k cells. The command replaces the response of the panel query with a
generated frame, so the two panels get the same data and Grafana does not generate it.

The command opens each panel alone (`viewPanel`, kiosk mode) in a new page. It does one warmup page and five measured
pages for each panel, and it shows the median of each measure:

| Measure    | Start                              | End                                                 |
| ---------- | ---------------------------------- | --------------------------------------------------- |
| First draw | The query response arrives         | The last animation frame that has a canvas draw call |
| Resize     | The window `resize` event          | The last animation frame that has a canvas draw call |
| Time range | The response for the new range arrives | The last animation frame that has a canvas draw call |
| Hover      | The `mousemove` event              | The first animation frame where the tooltip text is different |
| Heap       |                                    | The JavaScript heap after the first draw and a garbage collection |

Read the results with these limits:

- The times have a resolution of one animation frame, which is approximately 17 ms.
- A draw is complete when no canvas draw call occurs for 500 ms. That wait is not in the result.
- The query response waits 1 s, so the dashboard and the code of each panel load before the data arrives. The first draw time does not include that load.
- A mouse move to a gap or to an empty cell shows no tooltip and gives no sample.
- The heap includes Grafana and the query response. It does not include canvas memory.
- Absolute times depend on the machine. Compare the two panels from the same operation.

The command writes the result table to stdout, and `results.json` and one PNG for each panel to a new
`echarts-heatmap-vs-core-*` directory in the system temporary directory. Look at the PNG files to make sure that each
panel shows the data.

### The budget check

`pnpm run bench:heatmap` is `bench:heatmap-vs-core --check`. It takes the same optional regular expression. After the
result table, it compares each measure with its budget in [docs/performance.md](../../docs/performance.md#budgets).
The exit code is 1 when a measure is over its budget by a margin of 1.5x (`CHECK_MARGIN`), or when a measure has no
result. Thus a time fails when it is more than 3x the core time and more than 75 ms longer than the core time. The
heap fails when it is more than 3x the core heap. The margin is there because the times of a shared CI runner
change between runs.

The workflow `.github/workflows/heatmap-bench.yml` runs the check for the dense shape at 1,000 and 100,000 cells.
It runs on a PR that changes `src/modules/heatmap`, the shared code (`src/lib`, `src/editor`, `src/development.ts`,
`src/types.ts`), `package.json`, the benchmark, or the workflow.
It also runs on each release PR of `grafana-echarts-renderer`, which is the release that contains the heatmap.
A change to only tests or Markdown files does not start it. A
change to another module, for example the pie chart module or the renderer, does not start it. Each run keeps `results.json` and the PNG files for seven days as the
artifact `heatmap-bench`.

The check is not a required check. If it fails on a PR that cannot change the speed of the heatmap, run it again.

## `bench:flame-graph-vs-core`

This benchmark compares the flame graph chart type of the ECharts Hierarchy panel with core Flame graph in a running
Grafana (grafana/dataviz#711). It uses the steps, the temporary dashboard, the generated query response, the pages and
the medians of `bench:heatmap-vs-core`. Run it with `GRAFANA_PORT=<port> pnpm run bench:flame-graph-vs-core`.
It takes approximately 15 minutes.

The `rows-*` cases are profiles of 1k, 10k and 100k rows with the shape of a CPU profile, 29 to 49 levels deep. The
`levels-*` cases are chains of 50, 800 and 2,500 levels, as in the issue. The measures of `bench:heatmap-vs-core`
apply, with these changes:

| Measure | Start                                                       | End                                                            |
| ------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| Hover   | The pointer moves from outside the chart to the first row   | The first animation frame where the tooltip text is different |
| Zoom    | The click on a frame in the second row                      | The last animation frame that has a canvas draw call           |
| Scroll  | A scroll of 3,000 px in 25 wheel events, one in each frame  | The result is the longest animation frame                      |
| Canvas  |                                                             | The memory of the canvases, 4 bytes for each pixel             |

- Core zooms with "Focus block" in the menu of a frame. The time starts at the click on that item.
- By default, core draws a chain of frames with one value as one bar, a collapsed group. Thus a chain has no frame in
  the second row of core, and no core zoom sample (`n/a`).
- Core shows the top table next to the flame graph, so its flame graph is about half as wide as the ECharts flame
  graph: 571 px and 1,150 px in a viewport of 1,200 px.
- The canvas memory is not in the heap.

## `bench:relations-refresh`

This benchmark measures full Relations refreshes with `notMerge: true`. It covers force, circular, fixed, Sankey, and Chord near their safety limits.

The command measures two warmups and seven refreshes for each case. It records the synchronous p50, p95, and maximum time, the longest browser task, total time, graphic count, and canvas hash.

The command uses the development and minified ECharts bundles. It writes the JSON results and one PNG for each case to a new temporary directory.

## `bench:dataset`

Compares four variants across five data shapes: inline `[time, value]` tuples vs
a columnar `option.dataset` + `encode`, each with and without the performance
levers. Human-readable log on stderr, JSON on stdout:

```sh
pnpm run bench:dataset > results.json
```

Four properties make it trustworthy. Preserve them if you change it:

1. **The performance levers are held identical on both sides of a pair.** They
   are worth 40–61×; the data path is worth single-digit percent. Vary both at
   once and you measure the levers.
2. **Timing runs to ECharts' `finished` event**, not to `setOption` returning.
   With animation on, most of the work happens after `setOption` returns.
3. **The canvas is hashed and compared** across the two data paths. A variant
   that silently renders less would otherwise look faster.
4. **Frames are generated once per scenario** and shared by every variant, so no
   measurement includes data generation.

The scenario list includes both a wide frame (many value fields, one time column)
and many single-field frames. They behave differently, and the wide case is
simultaneously the dataset's best theoretical case and the one whose tooltips it
breaks.

## `bench:dataset-tooltip`

Not a benchmark — a correctness probe, kept because it is the decisive argument
in `docs/dataset.md` and the kind of claim that is easy to reason about wrongly.
It drives a real axis-triggered tooltip on a real instance and prints what each
series' `params.value` contains under both data paths. Under `dataset` on a wide
frame, every series resolves to the last value column.

The repo's existing tooltip tests construct their `params` object by hand, so
they cannot catch this. If dataset is ever revisited, an instance-driven tooltip
test in `src/` is a prerequisite rather than a follow-up.

## `bench:dirty-rect`

Why `useDirtyRect` is off. Two parts: it reproduces the initial-draw corruption
(init small → `setOption` with animation on → `resize()` mid-animation, which is
the mount sequence `EChart.tsx` produces) and writes PNGs to compare, then times
the flag on and off across initial render, full-option updates and hover.

The artifact only appears with animation enabled. The timing sits inside
run-to-run variance without a stable sign, because `setOption` runs with
`notMerge: true` — every repaint invalidates everything, so there is no partial
repaint for dirty rect to skip.

Run this before proposing the flag again. Rationale:
[docs/performance.md](../../docs/performance.md).

## `bench:force-resize`

This benchmark compares three resize paths for ECharts force graphs:

- A configured full option replacement and a resize at each step.
- The former plugin lifecycle: transient force merges during the burst, then one
  final full option and the no-brush `takeGlobalCursor` action.
- The corrected lifecycle: transient force merges during the burst, then one
  final size-aware force merge.

Both plugin lifecycle paths merge `layoutAnimation: true`, `friction: 0.05`, and
`initLayout: 'none'` before each active resize. The corrected final merge uses
the final automatic repulsion, edge length, and gravity. It keeps asynchronous
layout steps and the existing node positions.

The benchmark uses graphs with 12 nodes and 11 edges, 100 nodes and 200 edges,
and 500 nodes and 499 edges. Each path uses 60 size steps from 400 by 300 to
800 by 500.

Start the benchmark with this command:

```sh
pnpm run bench:force-resize
```

The command shows the p50, p95, and maximum synchronous time for an active resize
step. It also shows the longest synchronous update, total settle time, option and
resize call counts, mark counts, node bounds, and final canvas hashes. The command
writes `results.json` and nine PNG files to a new `echarts-force-resize-*`
directory in the system temporary directory.

Compare the former and corrected plugin lifecycle paths. Their final hashes can
differ because a full replacement starts a new simulation state. Use the mark
counts, finite bounds, and PNG files to make sure each image contains the full
graph.

The benchmark resets a fixed pseudo-random seed before the comparable initial
and final options. Production force layouts remain free to select a new seed.

The `recommendation.path` field selects `animated-option-final-partial` when each
graph is complete and each maximum active step is 50 ms or less. Otherwise, it
selects `current-plugin-lifecycle`.

Node bounds in this synthetic benchmark do not prove plugin containment. The
mounted plugin integration test makes that claim for its 800 by 500 fixture.
Absolute times depend on the machine, browser, and system load. Compare paths
from the same benchmark operation.

## Files

| File                        | Purpose                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| `bench.html`                | The page: frame generation, both option builders, the timing harness |
| `dataset-vs-tuples.mjs`     | Driver for the timing comparison                                     |
| `dataset-tooltip-probe.mjs` | Driver for the `params.value` probe                                  |
| `dirty-rect.mjs`            | Self-contained: `useDirtyRect` artifact repro + timing               |
| `force-resize.mjs`          | Force-graph resize paths, timing, bounds, hashes, and PNG files       |
| `heatmap-vs-core.mjs`       | ECharts Heatmap against core Heatmap in a running Grafana             |
| `flame-graph-vs-core.mjs`   | ECharts flame graph against core Flame graph in a running Grafana     |

`bench.html` builds the option shapes by hand rather than importing the plugin's
converter, so it has no build step. That is a deliberate trade: it measures the
ECharts boundary precisely, and the shapes are small enough to keep in sync by
eye. If the converter's output shape changes materially, update the builders.
