import {
  type DataFrame,
  type Field,
  FieldType,
  getDisplayProcessor,
  getFieldDisplayName,
  type GrafanaTheme2,
} from '@grafana/data';
import { findCategoryField } from 'lib/echarts/converters/frames';
import { isNumberField, isStringField, isTimeField } from 'lib/grafana/narrowing';

/**
 * A single node in the chart-agnostic hierarchy model. `value` is the cumulative
 * (flame-graph) or categorical value that sizes the node; `self` is retained for
 * the tooltip only (treemap/sunburst encode `value`, not `self`).
 */
export interface HierarchyNode {
  name: string;
  value: number | null;
  self?: number;
  children?: HierarchyNode[];
  /**
   * Row index within the hierarchy value field this node was built from, so the
   * tooltip footer can surface that row's data links. Set for leaf-ish source
   * rows (each flame-graph row, each flat categorical row); `undefined` for
   * nodes with no single backing row.
   */
  sourceRowIndex?: number;
  /**
   * Index in `getHierarchyValueFields` of the field that `sourceRowIndex` is a
   * row of. Not set for the first field.
   */
  sourceFieldIndex?: number;
}

/** Chart-agnostic tree, ready for a treemap or sunburst series. */
export interface HierarchyData {
  roots: HierarchyNode[];
}

const LEVEL_FIELD = 'level';
const VALUE_FIELD = 'value';
const SELF_FIELD = 'self';
const LABEL_FIELD = 'label';

/**
 * True when a frame carries flame-graph nested-set data.
 *
 * Grafana routes flame graphs via `meta.preferredVisualisationType` (there is no
 * data plane `frame.meta.type`), so that is the canonical signal. As a fallback
 * we also accept the nested-set field shape (`level` + `value` + `label`), which
 * lets provisioned TestData CSV — which cannot set the meta signal — render.
 * See ../../../../data-plane/flame-graph.md.
 */
export function isFlameGraphFrame(frame: DataFrame): boolean {
  if (frame.meta?.preferredVisualisationType === 'flamegraph') {
    return true;
  }
  const hasLevel = frame.fields.some((field) => field.name === LEVEL_FIELD && field.type === FieldType.number);
  const hasValue = frame.fields.some((field) => field.name === VALUE_FIELD && field.type === FieldType.number);
  const hasLabel = frame.fields.some((field) => field.name === LABEL_FIELD);
  return hasLevel && hasValue && hasLabel;
}

/**
 * The numeric fields that size the nodes of the hierarchy: the flame-graph
 * `value` field, or (flat path) the first numeric field of each frame that has
 * one, in frame order. This is the same selection that `frameToHierarchy` uses.
 * The chart colors the nodes by the color scheme of the first field, and the
 * tooltip resolves the data links of a node on its own field (see
 * `HierarchyNode.sourceFieldIndex`). Empty when there is no usable numeric
 * field (`frameToHierarchy` then returns `null`).
 */
export function getHierarchyValueFields(frames: DataFrame[]): Field[] {
  const flameFrame = frames.find(isFlameGraphFrame);
  if (flameFrame) {
    return flameFrame.fields.filter((field) => field.name === VALUE_FIELD && isNumberField(field)).slice(0, 1);
  }
  return frames.flatMap((frame) => frame.fields.find(isNumberField) ?? []);
}

/**
 * Reconstruct the call tree from a flame-graph nested-set frame.
 *
 * Rows are a depth-first traversal: `level` is the stack depth, so a deeper row
 * is a child of the previous row and an equal/shallower row is a sibling. We
 * walk rows in order, tracking the current ancestor at each depth in `stack`.
 * See ../../../../data-plane/flame-graph.md.
 */
function flameGraphToRoots(frame: DataFrame, theme: GrafanaTheme2): HierarchyNode[] {
  const levelField = frame.fields.find(
    (field): field is Field<number> => field.name === LEVEL_FIELD && field.type === FieldType.number
  );
  const valueField = frame.fields.find(
    (field): field is Field<number> => field.name === VALUE_FIELD && field.type === FieldType.number
  );
  const selfField = frame.fields.find(
    (field): field is Field<number> => field.name === SELF_FIELD && field.type === FieldType.number
  );
  const labelField = frame.fields.find((field) => field.name === LABEL_FIELD);

  if (!levelField || !valueField || !labelField) {
    return [];
  }

  // `label` may be an enum field (numeric indices); resolve through its display
  // processor so we read the text rather than the raw value.
  const resolveLabel = labelField.display ?? getDisplayProcessor({ field: labelField, theme });

  const roots: HierarchyNode[] = [];
  // stack[depth] holds the current node at that depth along the active path.
  const stack: HierarchyNode[] = [];

  for (let row = 0; row < frame.length; row++) {
    const level = levelField.values[row] ?? 0;
    const node: HierarchyNode = {
      name: resolveLabel(labelField.values[row]).text,
      value: valueField.values[row] ?? null,
      sourceRowIndex: row,
    };
    if (selfField) {
      node.self = selfField.values[row] ?? undefined;
    }

    // Parent sits one level up; a missing parent (root or malformed jump) makes
    // this a new root.
    const parent = level > 0 ? stack[level - 1] : undefined;
    if (parent) {
      (parent.children ??= []).push(node);
    } else {
      roots.push(node);
    }

    stack[level] = node;
    // Drop any deeper stale ancestors from a previous, longer branch.
    stack.length = level + 1;
  }

  return roots;
}

/**
 * The level names of each row of a flat frame, top level first. A level is a
 * string field (one name for each row) or a label of the value field (one name
 * for the frame). With no `levels`, each string field that has a name in one
 * row or more is a level, in field order. These are the default levels.
 * A name in `levels` matches the name or the display name of a field, as the
 * core `byName` matcher does. A name that the frame does not have gives an
 * empty name on that level. When the frame has none of the names, the frame
 * gets the default levels, so a wrong name does not remove all the levels.
 */
function resolveLevels(
  frame: DataFrame,
  valueField: Field,
  levels: string[] = []
): Array<(row: number) => string | undefined> {
  const stringFields = frame.fields.filter(isStringField);
  const named = levels.map((name) => {
    const field = stringFields.find(
      (candidate) => candidate.name === name || getFieldDisplayName(candidate, frame) === name
    );
    const label = valueField.labels?.[name];
    return field ? (row: number) => field.values[row] : label != null ? () => label : undefined;
  });
  return named.some(Boolean)
    ? named.map((level) => level ?? (() => undefined))
    : stringFields
        // A field that is empty in each row would put each leaf below a parent of its own.
        .filter((field) => field.values.some((name) => name != null && name !== ''))
        .map((field) => (row: number) => field.values[row]);
}

/**
 * Convert Grafana data frames into the hierarchy tree model.
 *
 * Two input shapes are supported:
 * - Flame-graph nested-set frame: rebuilt into a multi-level tree (see
 *   `flameGraphToRoots`).
 * - Flat frames: each row of each frame that has a numeric field is one leaf,
 *   and the first numeric field gives its value. Each level (see
 *   `resolveLevels`) is one step of the path to the leaf. Rows with the same
 *   names share a parent, and the value of a parent is the sum of its leaves.
 *   With no level, the leaf is a top-level node with the display name of the
 *   numeric field. A time series (a time field and no string field) is one
 *   leaf: its last value that is not null.
 *   https://grafana.com/developers/dataplane/numeric
 *
 * Returns `null` when no usable data can be derived, so callers can render a
 * no-data view.
 */
export function frameToHierarchy(frames: DataFrame[], theme: GrafanaTheme2, levels?: string[]): HierarchyData | null {
  const flameFrame = frames.find(isFlameGraphFrame);
  if (flameFrame) {
    const roots = flameGraphToRoots(flameFrame, theme);
    return roots.length > 0 ? { roots } : null;
  }

  const valueFrames = frames.filter((frame) => frame.fields.some(isNumberField));
  if (valueFrames.length === 0) {
    return null;
  }

  const roots: HierarchyNode[] = [];
  // The parent nodes by path, so rows with the same names share a parent.
  const parents = new Map<string, HierarchyNode>();
  // The frame order is the order of `getHierarchyValueFields`, so `frameIndex` is the field index.
  valueFrames.forEach((frame, frameIndex) => {
    const field = frame.fields.find(isNumberField)!;
    const rowLevels = resolveLevels(frame, field, levels);
    // A frame with no level is one series, so its nodes get the name of the series, as in
    // core Pie chart (`getSmartDisplayNameForRow` in @grafana/data). The name is thus the same for
    // one frame and for several frames.
    const seriesName = getFieldDisplayName(field, frame, frames);
    // shortcut: a time series is always reduced to its last value, add the Calculation option when users need another.
    const isTimeSeries = frame.length > 1 && frame.fields.some(isTimeField) && !findCategoryField(frame);
    const firstRow = isTimeSeries ? field.values.reduce((last, value, row) => (value != null ? row : last), 0) : 0;
    const endRow = isTimeSeries ? firstRow + 1 : frame.length;

    for (let row = firstRow; row < endRow; row++) {
      const value = field.values[row] ?? null;
      const names = rowLevels.map((level) => level(row));
      // The last level names the leaf. With an empty name there, the leaf has the name of the
      // series and stays below its parent, so a leaf never has the path of a parent.
      const leafName = names.pop();
      // A row with an empty name on a higher level has no node on that level.
      const path = names.filter((name): name is string => name != null && name !== '');

      let siblings = roots;
      for (let depth = 0; depth < path.length; depth++) {
        const key = JSON.stringify(path.slice(0, depth + 1));
        let parent = parents.get(key);
        if (!parent) {
          parent = { name: path[depth], value: 0, children: [] };
          parents.set(key, parent);
          siblings.push(parent);
        }
        parent.value = (parent.value ?? 0) + (value ?? 0);
        siblings = parent.children!;
      }
      siblings.push({
        name: leafName || seriesName,
        value,
        sourceRowIndex: row,
        ...(frameIndex > 0 && { sourceFieldIndex: frameIndex }),
      });
    }
  });
  return { roots };
}
