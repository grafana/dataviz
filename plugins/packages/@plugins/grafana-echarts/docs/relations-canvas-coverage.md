# Relations render coverage

This guide shows which relations options have render tests. It covers graph, sankey, and chord.

The last audit was 2026-09-16. It used `src/lib/grafana/editor/relations/*` and `src/editor/relations/types.ts`.

## Marks

| Mark | Meaning                                             |
| ---- | --------------------------------------------------- |
| ■    | A canvas snapshot pins the output.                  |
| ▫    | An integration test pins a drawn value or relation. |
| ·    | No render test pins the output.                     |
| n/a  | The option does not change one static render.       |

`Default` means that a base render pins the default value. `Changed` means that a test pins a non-default value.

Canvas tests set these values for stable output:

- `relationsLayout: 'circular'`, except in the force suite
- `animation.enabled: false`
- `editorMode: 'advanced'`
- `relationsLinkColor: 'source'` in the chord suite

## Panel options

| Option                           | Default value | Base render                    | Changed render                           |
| -------------------------------- | ------------- | ------------------------------ | ---------------------------------------- |
| `relationsShowNodeLabels`        | `true`        | ■ all base renders             | ■ graph hover, sankey, and chord off     |
| `relationsShowNodeValues`        | `false`       | ■ all base renders             | ■ graph and timeline                     |
| `relationsHideOverlappingLabels` | `true`        | ■ all base renders             | ■ graph and sankey, ▫ labels integration |
| `relationsNodeSize`              | `20`          | ■ all base renders             | ■ graph node size 40                     |
| `relationsLayout`                | `force`       | ■ force suite                  | ■ circular and fixed, ▫ force            |
| `relationsFocusAdjacency`        | `true`        | ■ base and graph hover         | ■ pointer hover on and off               |
| `relationsSankeyOrient`          | `horizontal`  | ■ sankey base                  | ■ vertical flow                          |
| `relationsSankeyNodeAlign`       | `left`        | ■ sankey base                  | ▫ left and justify differ                |
| `relationsTimeSlider`            | `false`       | ■ all base renders             | ■ timeline                               |
| `reduceOptions.calcs`            | `median`      | ▫ values integration           | ▫ max and extra calculations             |
| `relationsLabelOverflow`         | `truncate`    | ■ all base renders             | ▫ none and truncate                      |
| `relationsEdgeArrows`            | `true`        | ■ graph base                   | ■ arrows off                             |
| `relationsLinkColor`             | `gradient`    | ■ graph base, ▫ chord gradient | ■ source and target                      |
| `relationsShowEdgeValues`        | `false`       | ■ all base renders             | ■ graph, sankey, and timeline            |
| `relationsZoom` / `relationsPan` | `false`       | ■ all base renders             | ▫ roam action and labels                 |
| `relationsRememberView`          | `false`       | ■ all base renders             | n/a                                      |

## Advanced options

| Option                            | Default value | Base render        | Changed render   |
| --------------------------------- | ------------- | ------------------ | ---------------- |
| `relationsCurveness`              | `0`           | ■ graph base       | ■ graph 0.3      |
| `relationsLabelWidth`             | `120`         | ■ all base renders | ■ graph 60       |
| `relationsSankeyNodeWidth`        | `20`          | ■ sankey base      | ■ width 32       |
| `relationsSankeyNodeGap`          | `8`           | ■ sankey base      | ■ gap 20         |
| `relationsSankeyCurveness`        | `0.5`         | ■ sankey base      | ■ 0              |
| `relationsSankeyLinkOpacity`      | `0.2`         | ■ sankey base      | ■ 0.7            |
| `relationsSankeyLayoutIterations` | `32`          | ■ sankey base      | ■ 0              |
| `relationsChordStartAngle`        | `90`          | ■ chord base       | ■ 0              |
| `relationsChordClockwise`         | `true`        | ■ chord base       | ■ false          |
| `relationsChordPadAngle`          | `3`           | ■ chord base       | ■ 12             |
| `relationsChordMinAngle`          | `0`           | ■ chord base       | ■ 30             |
| `relationsChordLinkOpacity`       | `0.2`         | ■ chord base       | · unit test only |
| `relationsDraggable`              | `false`       | ■ all base renders | n/a              |
| `relationsRepulsion`              | Automatic     | ■ force suite      | ■ 900            |
| `relationsEdgeLength`             | Automatic     | ■ force suite      | ■ 200            |
| `relationsGravity`                | Automatic     | ■ force suite      | ■ 1              |
| `relationsLayoutAnimation`        | `false`       | ·                  | ·                |
| `animation.enabled`               | `false`       | n/a                | n/a              |

ECharts ignores `animation.enabled` for graph. Graph uses `relationsLayoutAnimation` for force layout steps. Sankey and chord use `animation.enabled`.

## Field configuration

`Changed` means that an override targets one mark.

| Property                                         | Default              | Changed                           |
| ------------------------------------------------ | -------------------- | --------------------------------- |
| `custom.nodeRadius`                              | ■ all base renders   | ■ graph and derived node override |
| `custom.fixedX` / `fixedY`                       | ■ all base renders   | ■ fixed graph                     |
| `custom.lineWidth` / `lineType`                  | ■ graph base         | ■ graph edge styles               |
| `custom.curveness`                               | ■ graph base         | ■ edge override                   |
| `custom.hideFrom`                                | ■ all base renders   | ■ node and edge overrides         |
| `color`                                          | ■ classic palette    | ■ fixed and field colors          |
| `thresholds`                                     | ■ all base renders   | ■ absolute, · percentage          |
| `displayName`                                    | ■ all base renders   | ■ derived node override           |
| `unit` / `decimals`                              | ▫ values integration | ▫ defaults and overrides          |
| `custom.subtitle`                                | n/a                  | n/a                               |
| `custom.icon`                                    | n/a                  | n/a                               |
| `custom.sourceFilterLabel` / `targetFilterLabel` | n/a                  | n/a                               |
| `links`                                          | n/a                  | n/a                               |

Canvas tests must register every override property in `src/test/fieldConfig.ts`. An unregistered property does not change the render.

## Color schemes

Each row uses one example on graph, sankey, and chord.

| Class               | Mode                        | Coverage |
| ------------------- | --------------------------- | -------- |
| Classic palette     | `palette-classic`           | ■        |
| Fixed color         | `fixed`                     | ■        |
| Shades              | `shades`                    | ■        |
| Threshold bands     | `thresholds`                | ■        |
| Continuous scale    | `continuous-*`              | ■        |
| Color-blind palette | `palette-colorblind`        | ■        |
| Categorical palette | `palette-categorical-next*` | ·        |

The categorical palette needs Grafana 13.3. The current `@grafana/data` version is 13.1.1, so a snapshot will pin fallback gray instead.

Palette modes let `relationsLinkColor` choose the edge color. Other modes use the edge field color.

A test cannot set a scheme through `fieldConfig.defaults` in this harness. `src/test/fieldConfig.ts` puts `palette-classic` on each field before overrides run. The color canvas suite uses a `byType: number` override for each scheme.

## Gaps

Force layout coordinates depend on the random start positions. `force.canvas.test.tsx` replaces `Math.random` with a seeded generator (`src/test/random.ts`), so each run draws the same picture. `force-seed.integration.test.tsx` makes sure that one seed gives one picture, and that each force setting changes the picture. Unit tests pin the automatic limits, fallback dimensions, and explicit values.

`layout.integration.test.tsx` verifies that each static fixture draws every node with finite geometry at 400 by 300 and 640 by 360. ECharts does not constrain force nodes or labels to the plot boundary.

`forcePositions.integration.test.ts` rebuilds a force graph with `notMerge`, as the panel does after an option change. It verifies that each drawn node stays in the same place when the option is the same. It also verifies that a kept layout is drawn as large as a new layout after a repulsion change, that a new link pulls its two nodes together, that a rebuild during an animated layout does not stop the layout, and that the position of a removed node is not kept.

The same integration suite mounts one force graph at 400 by 300. It resizes the graph through 520 by 340, 640 by 420, and 800 by 500. The test observes three transient partial options and one final full option. The full option restores `relationsLayoutAnimation: false`. Each final node symbol has finite geometry.

This mounted-resize coverage uses drawn primitives. It does not add or change a canvas snapshot.

The graph canvas suite uses the ECharts highlight action to pin node emphasis. It pins adjacency emphasis with a real pointer: `hoverGraphNode` in `src/test/relationsCanvas.tsx` sends a `mousemove` through the zrender handler. `focus-adjacency.integration.test.tsx` makes sure that the hover fades marks only when the option is on.

Drag and remembered view describe gestures. A static render cannot prove them.

`interaction.integration` verifies that graph and Sankey keep an interacted zoom and center across panel resize and changed-data rebuilds. This coverage uses the live ECharts option and does not add a canvas snapshot.

Graph pins the shared node value formatter. Sankey and chord use the same formatter.

An edge with a null value keeps the layout weight 1, so its geometry has no canvas baseline of its own. `labels.integration` makes sure that the edge label does not show that weight. Unit tests pin the tooltip row and the sankey merge.

The `not.toEqual` cross-render guard is not a valid geometry test for sankey. Each ribbon gets a new gradient object, so two renders differ when their geometry is equal. The same guard is still present in `chord.canvas.test.tsx`, `graph.canvas.test.tsx`, and `overrides.canvas.test.tsx`. Move these comparisons to integration tests when you change them.

## Coverage rule

`src/test/relationsRenderCoverage.test.ts` reads the options from the options pane. Each option in a section that changes the drawing must have a row in this document, and its "Changed render" cell must start with ■, ▫, or `n/a`. `KNOWN_GAPS` in the test lists the options that do not have a changed render yet.

## Snapshot cost

The repository has 167 canvas baselines. They use 14.5 thousand lines and 1.06 MB. Relations uses 6.6 thousand lines, which is 45 percent of the total.

A relations baseline averages about 110 lines for a four-node fixture. The three-node color fixture averages about 85 lines.

If a claim is a string or number, use a drawn-primitive assertion in an integration test. Keep canvas baselines for geometry. `src/test/suiteShape.test.ts` makes sure that canvas suites contain snapshot assertions only.

Each `stroke`, `fill`, and `clip` event also stores its path in `props.path`. Removing that copy can reduce snapshot bytes by 30 percent. The comparison viewer still uses that property, so this change needs upstream work. See [#76](https://github.com/grafana/dataViz/issues/76).

## Test locations

Canvas tests live in `src/lib/components/canvas-tests/relations/`. Integration tests live in `src/lib/components/integration-tests/relations/`.

Coverage rows omit the directory and `.test.tsx` suffix. For example, `graph.canvas` maps to `src/lib/components/canvas-tests/relations/graph.canvas.test.tsx`. `labels.integration` maps to `src/lib/components/integration-tests/relations/labels.integration.test.tsx`.

A `*.canvas.test.*` file contains canvas snapshots only. Every test must call `toMatchCanvasSnapshot`. Use `*.integration.test.*` for drawn values and render comparisons.

Review canvas changes as images. Do not review the draw-call JSON.
