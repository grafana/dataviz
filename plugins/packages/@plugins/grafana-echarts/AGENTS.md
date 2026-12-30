## Project knowledge

This repository contains a **Grafana plugin**. You must Read @./.config/AGENTS/instructions.md before doing changes.

## Guiding principles

1. **Parity with core panels.** Give the user a simple experience that aligns with the core Grafana panel. Before you
   change an option, read the parity document of the panel (`parity.md` or `parity/*.md` in `src/modules/<module>/`).
   Update it in the same change. Test each capability that the package offers from end to end: keep the schemas,
   suggestions, rendering, saved dashboards and documented contracts aligned.
2. **Represent data faithfully.** Preserve the relationship between visual elements and their source data through
   sorting, filtering, aggregation and transformation. Tooltips, data links and interactions must agree with what the
   user sees.
3. **Quality code and high test coverage.** Simple, clean, idiomatic, and maintainable code is the top priority. Add
   tests for each new behavior and each fix. Test the behavior that the user observes, and make sure that the test
   fails if that behavior breaks. For a visual or interaction change, check the rendered result or the action that the
   user triggers.
4. **Performance.** Before you change code that runs on each render, refresh, resize or hover, read
   [docs/performance.md](docs/performance.md). Measure a change that can make one of these slower.
5. **Preserve user intent.** Keep selections, zoom, visibility and other interaction state consistent across refreshes,
   resizes and redraws. Reset state deliberately when it no longer applies.
6. **Fail fast and loud.** Core panels accept incorrect frames and options with no message. Do not copy that behavior.
   A model that writes a panel or a viz spec needs the error to correct its mistake. If the contract specifies a
   notice instead of an error, follow the contract. See [Error handling](#error-handling).

## Error handling

- If an option value or a frame is not valid, give an error. Do not ignore it, and do not replace it with a default.
  A missing option is valid and gets its default.
- If a contract rule gives a notice for an incorrect value, follow the contract. For example, `state.9` draws the
  chart and gives a notice for an unknown unit.
- If an option name is unknown, draw the chart and report the name. The name must not stop the chart, because a saved
  dashboard can have such names, for example the options of a core panel. The report must reach the model, so that the
  model does not assume that the option is set. In the Renderer, the report is a notice: `onState` gives it to the
  App, and the App sends it to the model (contract rules `state.12`, `state.14` and `state.15`).
- The Renderer does not report unknown option names yet. The notice needs a new code in `notices.json` of the contract
  first. See https://github.com/grafana/dataViz/issues/1357. Do not add a different check before that.
- In the error, name the option path, the value and the permitted values.
- In a chart, return the error from `ChartModule.getDataIssue`. The panel shows the message, and the Renderer gives it
  to the host in the `error` state. Do not only throw: the Renderer replaces the text of a thrown error with a general
  message (`render-error`), so the model does not get the reason.
- The `render` function of the Renderer throws only if `el` is not an `HTMLElement` (contract rule `renderer.3`). For
  each other error, it shows the `error` state.
- Migrate the options of an older panel version before you check them, so that saved dashboards continue to work.
- Some code and tests still replace an incorrect value with a default. Do not copy that pattern. Do not change it in
  an unrelated task.

## Code Review Rules

- Evaluate every change against the guiding principles above.
- Flag violations with concrete examples of their impact.
- Check whether tests would catch regressions in the affected behavior.

## Project goals

- The current goal of this project is to support the Apache ECharts library as a panel plugin in Grafana
- Grafana and EChart APIs should be isolated from each other whenever possible, preferably in different directories
- Any usage of Grafana or EChart APIs should contain links to the relevant documentation

## Critical rules

- Push back on the prompter when scope of work conflicts with the guiding principles or the project goals.
- Ask for permission and clarity whenever ambiguities arise.
- Keep plans small and focused to the task at hand, do not make changes that were not explicitly requested
- Keep one React component in each file.
- Add comments to code, but keep them as concise as possible
- Adhere to data plane frame specifications: https://grafana.com/developers/dataplane/
- Create provisioned dashboards for all new panel functionality, prompt the user to check existing dashboards that can
  be impacted by a change
- Always use eCharts types instead of creating local definitions of the eCharts API.
  See https://echarts.apache.org/handbook/en/basics/import/#creating-an-option-type-in-typescript
- Assume data frames are square (all fields have the same number of values) and the frame length matches the value
  length.
- Don't update the jest snapshots in `*.canvas.test.*` tests!
- Show each canvas snapshot that a change adds or fails as an image in the PR description:
  - Run the canvas tests with `--ci` and `GEN_CANVAS_OUTPUT_ON_PASS=1`, for example
    `GEN_CANVAS_OUTPUT_ON_PASS=1 npx jest --ci <test file>`. The variable writes the payload of a new snapshot,
    because a new test fails with `--ci` and writes none without it.
  - Render the payloads with `node scripts/canvas-shots.mjs --failing --publish`. It writes one PNG per changed or
    new snapshot, commits them to the ref `refs/pr-images/<your branch>`, and prints a `git push` command and the
    markdown. GitHub has no API to upload images, so do not try to upload them.
  - Give the `git push` command to the contributor, or run it after they approve. Put the printed markdown in the
    PR description. It names each test. A changed or new snapshot shows Expected, Actual and Diff. For a new
    snapshot, Expected and Actual are the same picture.
  - See [docs/agent-debugging.md](docs/agent-debugging.md#reviewing-canvas-snapshot-changes).
- To show any other image (a dashboard screenshot, a renderer output) in a PR description, a comment or a review,
  run `node scripts/pr-images.mjs <image> ...`. It publishes the files in the same way. Look at each image first:
  the repository is public, so the image is public after the push, also for some weeks after the PR closes. Do not publish an image that shows a secret,
  customer data, or an internal host name.
- One kind of test per file, by name. `*.canvas.test.*`: **only** jest-canvas-mock
  baselines — every test asserts `toMatchCanvasSnapshot` and nothing else belongs there
  (`src/test/suiteShape.test.ts` fails the build otherwise). `*.integration.test.*`:
  renders that assert drawn primitives or compare two renders, no baseline. `*.test.ts`:
  unit tests, no infix. Splitting a claim out of a canvas suite is never scope creep.
- Stay on task & document out of scope context as an issue in https://github.com/grafana/dataViz/issues
- Comments describe the current state, never a superseded one.
- Docs and code comments are written with ASD-STE100 style

## Silent failures in tests and dashboards

- If a `*.canvas.test.*` assertion calls `toMatchCanvasSnapshot`, pass the events through `normalizeCanvasEvents`
  from `src/test/canvas.ts` first. Raw coordinates differ in the last digit between Node versions, so the snapshot
  passes locally and fails in CI.
- If a provisioned relations panel sets an Advanced option, set `"editorMode": "advanced"` in the same panel JSON.
  Without it, `applyEditorModeDefaults` resets every Advanced option, and the panel draws as if the option is not set.
- Do not let a query return columns named both `source` and `target` when the dashboard has its own transformations.
  The relations plugin converts that frame before the dashboard transformations run, and the panel shows "No data"
  with no error. Name the columns `src` and `dst` in the query, and rename them in an `organize` transformation.
- Do not add a `convertFieldType` transformation with `destinationType: "string"` to a field that is already a string.
  Grafana puts literal double quotes around each value (`Sales` becomes `"Sales"`). Legend visibility and `byName`
  color overrides then match no name, so the pie shows no slices and no error.

More relations traps, and where the code records the others: [docs/relations-gotchas.md](docs/relations-gotchas.md).
Read it before you change relations hover focus, chord link color, a fixed layout, or a Prometheus relations dashboard.

## Development environment

The [Docker Ports table in the monorepo README](../../../../README.md#docker-ports) is the single source of truth for
the port of each Docker stack. The user runs their own containers on those ports. Do not stop or reuse them.

1. In a new worktree, run `pnpm i && pnpm run build` to make the `dist` directory.
2. Start a Grafana container that belongs only to your worktree:
   `GRAFANA_PORT=<port> GRAFANA_CONTAINER_NAME=echarts-<task>-<port> pnpm run server`. Use a free port that the Docker
   Ports table does not list.
3. Run `pnpm run build` immediately before each test in a browser. Grafana serves the last build in `dist`, not the
   source files, so a stale build makes a working change look broken.
4. Before each test in a browser, run
   `docker inspect <container> --format '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}'`. Make sure that the `dist` path
   is in your worktree. Another agent can replace a container with the same name during your session.
5. Run `.canvas` tests with the environment variable `GEN_CANVAS_OUTPUT_ON_PASS=1`. The output gives a link to the
   `jest-canvas-mock-compare-viewer` tool, which shows the snapshots.

Do not set only `GRAFANA_PORT`. The container name then comes from the port, so two worktrees that pick the same port
share one container, and it serves the `dist` of the worktree that started it.

Do not delete the `dist` directory while a container uses it. On macOS, the container keeps the deleted directory and
every plugin file returns 404. If you deleted it, run `docker compose up -d --force-recreate --no-deps grafana` with the
same `GRAFANA_PORT` and `GRAFANA_CONTAINER_NAME`.

## Read only when needed

- Before you inspect a live dashboard in a browser:
  [docs/agent-debugging.md](docs/agent-debugging.md#live-dashboard-debugging). Treat a local Grafana URL from the user
  as an already running instance. Do not start, stop, or restart it unless the user asks.
- Before you review a canvas snapshot change:
  [docs/agent-debugging.md](docs/agent-debugging.md#reviewing-canvas-snapshot-changes). Verify canvas output as images,
  and show them to the user. Do not read the draw-call JSON.
- Which relations options a rendered test pins, where the suites live, and what a baseline costs:
  [docs/relations-canvas-coverage.md](docs/relations-canvas-coverage.md)
