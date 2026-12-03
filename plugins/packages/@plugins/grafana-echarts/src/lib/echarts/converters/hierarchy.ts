import {
  type DataFrame,
  type Field,
  FieldType,
  getDisplayProcessor,
  getFieldDisplayName,
  type GrafanaTheme2,
} from '@grafana/data';
import { findCategoryField, resolveCategoriesFromFrame } from 'lib/echarts/converters/frames';
import { isNumberField } from 'lib/grafana/narrowing';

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
 * Convert Grafana data frames into the hierarchy tree model.
 *
 * Two input shapes are supported:
 * - Flame-graph nested-set frame: rebuilt into a multi-level tree (see
 *   `flameGraphToRoots`).
 * - Flat categorical frames: each row of each frame that has a numeric field
 *   becomes one top-level node. The first string field of the frame names the
 *   node, and the first numeric field gives its value. With no string field,
 *   the name is the display name of the numeric field.
 *   https://grafana.com/developers/dataplane/numeric
 *
 * Returns `null` when no usable data can be derived, so callers can render a
 * no-data view.
 */
export function frameToHierarchy(frames: DataFrame[], theme: GrafanaTheme2): HierarchyData | null {
  const flameFrame = frames.find(isFlameGraphFrame);
  if (flameFrame) {
    const roots = flameGraphToRoots(flameFrame, theme);
    return roots.length > 0 ? { roots } : null;
  }

  const valueFrames = frames.filter((frame) => frame.fields.some(isNumberField));
  if (valueFrames.length === 0) {
    return null;
  }

  // The frame order is the order of `getHierarchyValueFields`, so `frameIndex` is the field index.
  const roots = valueFrames.flatMap((frame, frameIndex) => {
    const field = frame.fields.find(isNumberField);
    // A frame with no string field is one series, so its nodes get the name of the series, as in
    // core Pie chart (`getSmartDisplayNameForRow` in @grafana/data). The name is thus the same for
    // one frame and for several frames.
    const seriesName = field && !findCategoryField(frame) ? getFieldDisplayName(field, frame, frames) : undefined;
    return resolveCategoriesFromFrame(frame).map<HierarchyNode>((name, row) => ({
      name: seriesName ?? name,
      value: field?.values[row] ?? null,
      sourceRowIndex: row,
      ...(frameIndex > 0 && { sourceFieldIndex: frameIndex }),
    }));
  });
  return { roots };
}
