import {
  type DataFrame,
  DEFAULT_FIELD_DISPLAY_VALUES_LIMIT,
  type Field,
  FieldMatcherID,
  FieldType,
  getDisplayProcessor,
  getFieldDisplayName,
  getFieldMatcher,
  type GrafanaTheme2,
  type ReduceDataOptions,
  reduceField,
  ReducerID,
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
  /** The part of `value` that the comparison profile has, in a diff profile. `value` is the sum of both profiles. */
  valueRight?: number;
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

/**
 * The most levels that a treemap or a sunburst draws. ECharts walks the tree with functions that call themselves for
 * each level, and in Chromium the call stack is full after about 1,300 levels.
 */
export const HIERARCHY_MAX_LEVELS = 1000;

const LEVEL_FIELD = 'level';
const VALUE_FIELD = 'value';
const SELF_FIELD = 'self';
const LABEL_FIELD = 'label';
const VALUE_RIGHT_FIELD = 'valueRight';
const SELF_RIGHT_FIELD = 'selfRight';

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
export function getHierarchyValueFields(frames: DataFrame[], reduceOptions?: ReduceDataOptions): Field[] {
  const flameFrame = frames.find(isFlameGraphFrame);
  if (flameFrame) {
    return flameFrame.fields.filter((field) => field.name === VALUE_FIELD && isNumberField(field)).slice(0, 1);
  }
  return resolveValueFields(frames, reduceOptions?.fields).map(({ field }) => field);
}

/** A frame that is one or more series: a time field and no string field. Each number field is one series. */
export const isTimeSeries = (frame: DataFrame) => frame.fields.some(isTimeField) && !findCategoryField(frame);

/**
 * The value fields of flat frames, each with its frame, in frame order. `fields` is the Fields option
 * (`reduceOptions.fields`), with the matcher that `getFieldDisplayValues` of @grafana/data uses: a regular
 * expression on the field name, or each number field when not set. A time series frame gives each number field
 * that matches. A frame of rows gives the first one, because each row is one leaf.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/field/fieldDisplay.ts
 */
function resolveValueFields(frames: DataFrame[], fields?: string): Array<{ frame: DataFrame; field: Field<number> }> {
  const matches = getFieldMatcher(
    fields ? { id: FieldMatcherID.byRegexp, options: fields } : { id: FieldMatcherID.numeric }
  );
  return frames.flatMap((frame) => {
    const matched = frame.fields.filter(isNumberField).filter((field) => matches(field, frame, frames));
    return (isTimeSeries(frame) ? matched : matched.slice(0, 1)).map((field) => ({ frame, field }));
  });
}

/** The share of a node in each side of a diff profile, and the change of the share in percent. */
export interface DiffShares {
  baseline: number;
  comparison: number;
  /** `undefined` when a side has no data. `Infinity` for a node that only the comparison profile has. */
  change?: number;
}

/**
 * The shares of a node of a diff profile, as core Flame graph calculates them. `value` and `total` are the sums of
 * both profiles, and `valueRight` and `totalRight` the parts of the comparison profile.
 */
export function getDiffShares(value: number, valueRight: number, total: number, totalRight: number): DiffShares {
  const totalLeft = total - totalRight;
  const baseline = totalLeft > 0 ? (value - valueRight) / totalLeft : 0;
  const comparison = totalRight > 0 ? valueRight / totalRight : 0;
  const comparable = totalLeft > 0 && totalRight > 0 && (baseline > 0 || comparison > 0);
  return { baseline, comparison, change: comparable ? ((comparison - baseline) / baseline) * 100 : undefined };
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
  // A diff profile has the values of the comparison profile in two more fields. Core Flame graph reads them only
  // when the frame has both. See ../../../../data-plane/flame-graph.md.
  const [valueRightField, selfRightField] = [VALUE_RIGHT_FIELD, SELF_RIGHT_FIELD].map((name) =>
    frame.fields.find((field): field is Field<number> => field.name === name && field.type === FieldType.number)
  );
  const isDiff = valueRightField != null && selfRightField != null;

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
    // As core, a node of a diff profile is the sum of the baseline (`value`, `self`) and the comparison.
    if (isDiff) {
      node.valueRight = valueRightField.values[row] ?? 0;
      node.value = (node.value ?? 0) + node.valueRight;
      node.self = node.self === undefined ? undefined : node.self + (selfRightField.values[row] ?? 0);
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

/** The number of levels of a tree. It is a loop, because a profile can have more levels than the call stack. */
export function countLevels<T extends { children?: T[] }>(nodes: T[]): number {
  let levels = 0;
  for (let row = nodes; row.length > 0; row = row.flatMap(({ children = [] }) => children)) {
    levels++;
  }
  return levels;
}

/**
 * Convert Grafana data frames into the hierarchy tree model.
 *
 * Two input shapes are supported:
 * - Flame-graph nested-set frame: rebuilt into a multi-level tree (see
 *   `flameGraphToRoots`).
 * - Flat frames: each row of each frame that has a numeric field is one leaf,
 *   and the value field of the frame (see `resolveValueFields`) gives its value.
 *   Each level (see `resolveLevels`) is one step of the path to the leaf. Rows
 *   with the same names share a parent, and the value of a parent is the sum of
 *   its leaves. With no level, the leaf is a top-level node with the display
 *   name of the numeric field.
 *   https://grafana.com/developers/dataplane/numeric
 *
 * `reduceOptions` are the standard Value options, for the flat frames only:
 * - Calculate (the default): each series of a time series frame (see
 *   `isTimeSeries`) is one leaf, and `calcs[0]` gives its value. The default is
 *   the last value that is not null, as in core Stat.
 * - All values: each row of a time series is one leaf too. `limit` is the
 *   maximum number of rows of all the frames. With no `limit`, the default of
 *   core applies to the time series frames only.
 * - `fields` selects the value fields.
 *
 * Returns `null` when no usable data can be derived, so callers can render a
 * no-data view.
 */
export function frameToHierarchy(
  frames: DataFrame[],
  theme: GrafanaTheme2,
  levels?: string[],
  reduceOptions?: ReduceDataOptions
): HierarchyData | null {
  const flameFrame = frames.find(isFlameGraphFrame);
  if (flameFrame) {
    const roots = flameGraphToRoots(flameFrame, theme);
    return roots.length > 0 ? { roots } : null;
  }

  const valueFields = resolveValueFields(frames, reduceOptions?.fields);
  if (valueFields.length === 0) {
    return null;
  }

  const allValues = reduceOptions?.values === true;
  const calc = reduceOptions?.calcs?.[0] ?? ReducerID.lastNotNull;
  let rowsLeft = allValues ? reduceOptions?.limit || DEFAULT_FIELD_DISPLAY_VALUES_LIMIT : Infinity;

  const roots: HierarchyNode[] = [];
  // The parent nodes by path, so rows with the same names share a parent.
  const parents = new Map<string, HierarchyNode>();
  // The order is the order of `getHierarchyValueFields`, so `fieldIndex` is the field index.
  valueFields.forEach(({ frame, field }, fieldIndex) => {
    // A frame with no row gives no leaf. A reduced leaf must not refer to a row that the frame does not have.
    if (frame.length === 0) {
      return;
    }
    const rowLevels = resolveLevels(frame, field, levels);
    // A frame with no level is one series, so its nodes get the name of the series, as in
    // core Pie chart (`getSmartDisplayNameForRow` in @grafana/data). The name is thus the same for
    // one frame and for several frames.
    const seriesName = getFieldDisplayName(field, frame, frames);
    const reduced = !allValues && isTimeSeries(frame);
    // A reduced leaf has no row of its own. Its data links use the row of the last value that is not null.
    const firstRow = reduced ? field.values.reduce((last, value, row) => (value != null ? row : last), 0) : 0;
    // The default limit is for the rows of a time series only. A frame of rows has no limit until the
    // Limit option has a value, so All values does not remove rows of a table with no sign.
    const limited = allValues && (isTimeSeries(frame) || Boolean(reduceOptions?.limit));
    const endRow = reduced ? firstRow + 1 : limited ? Math.min(frame.length, rowsLeft) : frame.length;
    rowsLeft -= limited ? endRow - firstRow : 0;
    // A calculation that does not give a number (for example All values) gives no value.
    // https://grafana.com/docs/grafana/latest/panels-visualizations/query-transform-data/calculation-types/
    const calcValue: unknown = reduced ? reduceField({ field, reducers: [calc] })[calc] : null;

    for (let row = firstRow; row < endRow; row++) {
      const value = reduced ? (typeof calcValue === 'number' ? calcValue : null) : (field.values[row] ?? null);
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
        ...(fieldIndex > 0 && { sourceFieldIndex: fieldIndex }),
      });
    }
  });
  return { roots };
}
