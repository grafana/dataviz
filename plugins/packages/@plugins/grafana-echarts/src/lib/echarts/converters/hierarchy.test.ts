import { createTheme, type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import {
  countLevels,
  frameToHierarchy,
  getHierarchyValueFields,
  type HierarchyNode,
  isFlameGraphFrame,
} from 'lib/echarts/converters/hierarchy';

const theme = createTheme();

// A small flame-graph nested-set frame: total > render > draw, with an io
// sibling under total. See data-plane/flame-graph.md.
const nestedSetFrame = (): DataFrame =>
  toDataFrame({
    meta: { preferredVisualisationType: 'flamegraph' },
    fields: [
      { name: 'level', type: FieldType.number, values: [0, 1, 2, 1] },
      { name: 'value', type: FieldType.number, values: [100, 60, 40, 30] },
      { name: 'self', type: FieldType.number, values: [10, 20, 40, 30] },
      { name: 'label', type: FieldType.string, values: ['total', 'render', 'draw', 'io'] },
    ],
  });

describe('isFlameGraphFrame', () => {
  it('detects the frame via meta.preferredVisualisationType', () => {
    expect(isFlameGraphFrame(nestedSetFrame())).toBe(true);
  });

  it('detects the frame by nested-set field shape (level + value + label)', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'level', type: FieldType.number, values: [0, 1] },
        { name: 'value', type: FieldType.number, values: [10, 4] },
        { name: 'label', type: FieldType.string, values: ['root', 'child'] },
      ],
    });
    expect(isFlameGraphFrame(frame)).toBe(true);
  });

  it('does not detect a plain categorical frame', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B'] },
        { name: 'value', type: FieldType.number, values: [1, 2] },
      ],
    });
    // No `level` field, so this is not a flame graph.
    expect(isFlameGraphFrame(frame)).toBe(false);
  });
});

describe('countLevels', () => {
  const chain = (levels: number) => {
    let node: HierarchyNode = { name: 'leaf', value: 1 };
    for (let level = 1; level < levels; level++) {
      node = { name: 'parent', value: 1, children: [node] };
    }
    return node;
  };

  it('counts the levels of the deepest branch', () => {
    expect(countLevels([])).toBe(0);
    expect(countLevels([chain(1), chain(3), chain(2)])).toBe(3);
  });

  it('counts more levels than the call stack has', () => {
    expect(countLevels([chain(50_000)])).toBe(50_000);
  });
});

describe('frameToHierarchy (nested set)', () => {
  it('reconstructs the tree from row order and level, retaining self', () => {
    const result = frameToHierarchy([nestedSetFrame()], theme);

    expect(result).toEqual({
      roots: [
        {
          name: 'total',
          value: 100,
          self: 10,
          sourceRowIndex: 0,
          children: [
            {
              name: 'render',
              value: 60,
              self: 20,
              sourceRowIndex: 1,
              children: [{ name: 'draw', value: 40, self: 40, sourceRowIndex: 2 }],
            },
            { name: 'io', value: 30, self: 30, sourceRowIndex: 3 },
          ],
        },
      ],
    });
  });

  it('resolves an enum label field through its display processor', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'level', type: FieldType.number, values: [0, 1] },
        { name: 'value', type: FieldType.number, values: [10, 4] },
        {
          name: 'label',
          type: FieldType.enum,
          values: [0, 1],
          config: { type: { enum: { text: ['root', 'child'] } } },
        },
      ],
    });

    const result = frameToHierarchy([frame], theme);

    expect(result).toEqual({
      roots: [
        { name: 'root', value: 10, sourceRowIndex: 0, children: [{ name: 'child', value: 4, sourceRowIndex: 1 }] },
      ],
    });
  });

  it('omits self when the frame has no self field', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'level', type: FieldType.number, values: [0, 1] },
        { name: 'value', type: FieldType.number, values: [10, 4] },
        { name: 'label', type: FieldType.string, values: ['root', 'child'] },
      ],
    });

    const result = frameToHierarchy([frame], theme);

    expect(result).toEqual({
      roots: [
        { name: 'root', value: 10, sourceRowIndex: 0, children: [{ name: 'child', value: 4, sourceRowIndex: 1 }] },
      ],
    });
  });

  it('adds the comparison profile of a diff profile to each node, only with valueRight and selfRight, as core', () => {
    const diffFrame = (right: Array<'valueRight' | 'selfRight'>) =>
      toDataFrame({
        fields: [
          { name: 'level', type: FieldType.number, values: [0, 1] },
          { name: 'value', type: FieldType.number, values: [10, 4] },
          { name: 'self', type: FieldType.number, values: [6, 4] },
          { name: 'label', type: FieldType.string, values: ['root', 'child'] },
          ...right.map((name) => ({ name, type: FieldType.number, values: [5, null] })),
        ],
      });
    const nodes = (frame: DataFrame) => {
      const [root] = frameToHierarchy([frame], theme)?.roots ?? [];
      return [root, root.children?.[0]].map((node) => [node?.value, node?.self, node?.valueRight]);
    };

    expect(nodes(diffFrame(['valueRight', 'selfRight']))).toEqual([
      [15, 11, 5],
      [4, 4, 0],
    ]);
    expect(nodes(diffFrame(['valueRight']))).toEqual([
      [10, 6, undefined],
      [4, 4, undefined],
    ]);
  });

  it('reconstructs the TestData flame_graph shape (meta signal + enum label + self)', () => {
    // Mirrors Grafana TestData's built-in `flame_graph` scenario frame, which the
    // hierarchy provisioning dashboard renders: detected via the meta signal, with
    // an enum `label` resolved through its display processor and `self` retained.
    const frame = toDataFrame({
      meta: { preferredVisualisationType: 'flamegraph' },
      fields: [
        { name: 'level', type: FieldType.number, values: [0, 1, 2, 1] },
        { name: 'value', type: FieldType.number, values: [100, 60, 40, 30], config: { unit: 'short' } },
        { name: 'self', type: FieldType.number, values: [10, 20, 40, 30], config: { unit: 'short' } },
        {
          name: 'label',
          type: FieldType.enum,
          values: [0, 1, 2, 3],
          config: { type: { enum: { text: ['total', 'render', 'draw', 'io'] } } },
        },
      ],
    });

    expect(frameToHierarchy([frame], theme)).toEqual({
      roots: [
        {
          name: 'total',
          value: 100,
          self: 10,
          sourceRowIndex: 0,
          children: [
            {
              name: 'render',
              value: 60,
              self: 20,
              sourceRowIndex: 1,
              children: [{ name: 'draw', value: 40, self: 40, sourceRowIndex: 2 }],
            },
            { name: 'io', value: 30, self: 30, sourceRowIndex: 3 },
          ],
        },
      ],
    });
  });
});

describe('frameToHierarchy (flat categorical)', () => {
  it('maps each category to a single-level node valued by the first numeric field', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B', 'C'] },
        { name: 'v', type: FieldType.number, values: [5, 3, 2] },
      ],
    });

    const result = frameToHierarchy([frame], theme);

    expect(result).toEqual({
      roots: [
        // Each node keeps the row it came from, so the tooltip footer can
        // resolve that row's data links against the value field.
        { name: 'A', value: 5, sourceRowIndex: 0 },
        { name: 'B', value: 3, sourceRowIndex: 1 },
        { name: 'C', value: 2, sourceRowIndex: 2 },
      ],
    });
  });

  it('coerces missing values to null', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B'] },
        { name: 'v', type: FieldType.number, values: [5, null] },
      ],
    });

    const result = frameToHierarchy([frame], theme);

    expect(result).toEqual({
      roots: [
        { name: 'A', value: 5, sourceRowIndex: 0 },
        { name: 'B', value: null, sourceRowIndex: 1 },
      ],
    });
  });
});

describe('frameToHierarchy (several flat frames)', () => {
  it('makes one node for each row of each frame', () => {
    const first = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['A', 'B'] },
        { name: 'v', type: FieldType.number, values: [5, 3] },
      ],
    });
    const second = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['C'] },
        { name: 'v', type: FieldType.number, values: [2] },
      ],
    });

    expect(frameToHierarchy([first, second], theme)).toEqual({
      roots: [
        { name: 'A', value: 5, sourceRowIndex: 0 },
        { name: 'B', value: 3, sourceRowIndex: 1 },
        // Row 0 of the second value field, so the tooltip resolves the data links on that field.
        { name: 'C', value: 2, sourceRowIndex: 0, sourceFieldIndex: 1 },
      ],
    });
    expect(getHierarchyValueFields([first, second])).toEqual([first.fields[1], second.fields[1]]);
  });

  it('names the nodes of a frame with no string field by its value field', () => {
    // One frame for each series: https://grafana.com/developers/dataplane/numeric#numericmulti
    const series = (service: string, value: number) =>
      toDataFrame({ fields: [{ name: 'Value', type: FieldType.number, values: [value], labels: { service } }] });

    expect(frameToHierarchy([series('api', 4), series('db', 6)], theme)).toEqual({
      roots: [
        { name: 'api', value: 4, sourceRowIndex: 0 },
        { name: 'db', value: 6, sourceRowIndex: 0, sourceFieldIndex: 1 },
      ],
    });
  });

  it('gives the same name to a series when it is the only frame', () => {
    // A dashboard variable can narrow a query to one series. The node must keep its name.
    const frame = toDataFrame({
      fields: [{ name: 'Value', type: FieldType.number, values: [4], labels: { service: 'api' } }],
    });

    expect(frameToHierarchy([frame], theme)).toEqual({ roots: [{ name: 'api', value: 4, sourceRowIndex: 0 }] });
  });

  it('names each row of a frame with no string field by its value field, as core Pie chart does', () => {
    const frame = toDataFrame({ fields: [{ name: 'cpu', type: FieldType.number, values: [4, 6] }] });

    expect(frameToHierarchy([frame], theme)?.roots.map((root) => root.name)).toEqual(['cpu', 'cpu']);
  });
});

describe('frameToHierarchy (levels)', () => {
  // A table frame, for example SQL `GROUP BY region, country`.
  const table = () =>
    toDataFrame({
      fields: [
        { name: 'region', type: FieldType.string, values: ['EU', 'EU', 'US'] },
        { name: 'country', type: FieldType.string, values: ['DE', 'FR', ''] },
        { name: 'v', type: FieldType.number, values: [5, 3, 2] },
      ],
    });

  it('makes one level for each string field, and sums the leaves into the parent', () => {
    expect(frameToHierarchy([table()], theme)).toEqual({
      roots: [
        {
          name: 'EU',
          value: 8,
          children: [
            { name: 'DE', value: 5, sourceRowIndex: 0 },
            { name: 'FR', value: 3, sourceRowIndex: 1 },
          ],
        },
        // A row with an empty last name is a leaf below its parent, with the name of the number field.
        { name: 'US', value: 2, children: [{ name: 'v', value: 2, sourceRowIndex: 2 }] },
      ],
    });
  });

  it('keeps a row with an empty last name below the parent that other rows share', () => {
    // SQL `GROUP BY region, city` with a NULL city.
    const frame = toDataFrame({
      fields: [
        { name: 'region', type: FieldType.string, values: ['EU', 'EU', 'US'] },
        { name: 'city', type: FieldType.string, values: ['Berlin', null, 'NYC'] },
        { name: 'requests', type: FieldType.number, values: [100, 200, 300] },
      ],
    });

    expect(frameToHierarchy([frame], theme)?.roots).toEqual([
      {
        name: 'EU',
        value: 300,
        children: [
          { name: 'Berlin', value: 100, sourceRowIndex: 0 },
          { name: 'requests', value: 200, sourceRowIndex: 1 },
        ],
      },
      { name: 'US', value: 300, children: [{ name: 'NYC', value: 300, sourceRowIndex: 2 }] },
    ]);
  });

  it('makes no level for a string field that is empty in each row', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'service', type: FieldType.string, values: ['api', 'db', 'web'] },
        { name: 'version', type: FieldType.string, values: ['', null, ''] },
        { name: 'requests', type: FieldType.number, values: [5, 3, 2] },
      ],
    });

    expect(frameToHierarchy([frame], theme)?.roots).toEqual([
      { name: 'api', value: 5, sourceRowIndex: 0 },
      { name: 'db', value: 3, sourceRowIndex: 1 },
      { name: 'web', value: 2, sourceRowIndex: 2 },
    ]);
  });

  it('keeps the same name below two parents as two nodes', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'region', type: FieldType.string, values: ['EU', 'EU', 'US'] },
        { name: 'tier', type: FieldType.string, values: ['web', 'web', 'web'] },
        { name: 'host', type: FieldType.string, values: ['a', 'b', 'c'] },
        { name: 'v', type: FieldType.number, values: [1, 2, 4] },
      ],
    });

    expect(frameToHierarchy([frame], theme)?.roots).toEqual([
      {
        name: 'EU',
        value: 3,
        children: [
          {
            name: 'web',
            value: 3,
            children: [
              { name: 'a', value: 1, sourceRowIndex: 0 },
              { name: 'b', value: 2, sourceRowIndex: 1 },
            ],
          },
        ],
      },
      {
        name: 'US',
        value: 4,
        children: [{ name: 'web', value: 4, children: [{ name: 'c', value: 4, sourceRowIndex: 2 }] }],
      },
    ]);
  });

  it('uses the default levels when the frame has no name of the Levels option', () => {
    expect(frameToHierarchy([table()], theme, ['regoin'])).toEqual(frameToHierarchy([table()], theme));
  });

  it('matches a name of the Levels option with the display name of a field', () => {
    const frame = table();
    frame.fields[0].config = { displayName: 'Region' };

    expect(frameToHierarchy([frame], theme, ['Region'])?.roots.map((root) => root.name)).toEqual(['EU', 'EU', 'US']);
  });

  it('uses only the fields of the Levels option, in its order', () => {
    const roots = frameToHierarchy([table()], theme, ['country', 'region'])?.roots;

    expect(roots?.map((root) => root.name)).toEqual(['DE', 'FR', 'US']);
    expect(roots?.[0].children).toEqual([{ name: 'EU', value: 5, sourceRowIndex: 0 }]);
    expect(frameToHierarchy([table()], theme, ['region'])?.roots.map((root) => root.name)).toEqual(['EU', 'EU', 'US']);
  });

  it('makes the levels from the labels of each series', () => {
    // One frame for each series: https://grafana.com/developers/dataplane/numeric#numericmulti
    const series = (namespace: string, pod: string, value: number) =>
      toDataFrame({ fields: [{ name: 'Value', type: FieldType.number, values: [value], labels: { namespace, pod } }] });
    const frames = [series('prod', 'api-1', 4), series('prod', 'api-2', 6), series('dev', 'api-1', 1)];

    expect(frameToHierarchy(frames, theme, ['namespace', 'pod'])).toEqual({
      roots: [
        {
          name: 'prod',
          value: 10,
          children: [
            { name: 'api-1', value: 4, sourceRowIndex: 0 },
            { name: 'api-2', value: 6, sourceRowIndex: 0, sourceFieldIndex: 1 },
          ],
        },
        { name: 'dev', value: 1, children: [{ name: 'api-1', value: 1, sourceRowIndex: 0, sourceFieldIndex: 2 }] },
      ],
    });
  });

  it('keeps a series with no label for the last level below its parent', () => {
    const series = (labels: Record<string, string>, value: number) =>
      toDataFrame({ fields: [{ name: 'Value', type: FieldType.number, values: [value], labels }] });
    const frames = [series({ namespace: 'prod', pod: 'api-1' }, 4), series({ namespace: 'prod' }, 6)];

    const roots = frameToHierarchy(frames, theme, ['namespace', 'pod'])?.roots;

    expect(roots).toHaveLength(1);
    expect(roots?.[0]).toMatchObject({ name: 'prod', value: 10 });
    expect(roots?.[0].children?.map((child) => child.value)).toEqual([4, 6]);
  });

  it('makes one node for a time series: its last value that is not null', () => {
    // A range query: https://grafana.com/developers/dataplane/timeseries#time-series-multi-format-timeseriesmulti
    const frame = toDataFrame({
      fields: [
        { name: 'Time', type: FieldType.time, values: [1, 2, 3] },
        { name: 'Value', type: FieldType.number, values: [4, 6, null], labels: { service: 'api' } },
      ],
    });

    expect(frameToHierarchy([frame], theme)).toEqual({ roots: [{ name: 'api', value: 6, sourceRowIndex: 1 }] });
  });
});

describe('frameToHierarchy (Value options)', () => {
  const series = (service: string, values: Array<number | null>) =>
    toDataFrame({
      fields: [
        { name: 'Time', type: FieldType.time, values: values.map((_, row) => row) },
        { name: 'Value', type: FieldType.number, values, labels: { service } },
      ],
    });
  const frames = () => [series('api', [1, 2, 6]), series('db', [10, 20, null])];
  const table = () =>
    toDataFrame({
      fields: [
        { name: 'region', type: FieldType.string, values: ['EU', 'US'] },
        { name: 'sales', type: FieldType.number, values: [4, 6] },
        { name: 'profit', type: FieldType.number, values: [1, 2] },
      ],
    });
  const leaves = (reduceOptions: Parameters<typeof frameToHierarchy>[3], data = frames()) =>
    frameToHierarchy(data, theme, undefined, reduceOptions)?.roots.map(({ name, value }) => [name, value]);

  it('Calculate: reduces each series with the selected calculation', () => {
    expect(leaves({ calcs: ['mean'] })).toEqual([
      ['api', 3],
      ['db', 15],
    ]);
    expect(leaves({ calcs: ['max'] })).toEqual([
      ['api', 6],
      ['db', 20],
    ]);
  });

  it('Calculate: uses the last value that is not null when no calculation is set', () => {
    expect(leaves({ calcs: [] })).toEqual([
      ['api', 6],
      ['db', 20],
    ]);
  });

  it('Calculate: reduces a series with Step, which needs more than one sample', () => {
    expect(leaves({ calcs: ['step'] }, [series('api', [1, 4, 9])])).toEqual([['api', 3]]);
  });

  it('Calculate: makes no node for a time series with no row', () => {
    const data = [series('empty', []), series('api', [1, 2, 6])];

    // The node of the populated series keeps the index of its value field.
    expect(frameToHierarchy(data, theme, undefined, { calcs: ['mean'] })).toEqual({
      roots: [{ name: 'api', value: 3, sourceRowIndex: 2, sourceFieldIndex: 1 }],
    });
    expect(frameToHierarchy(data, theme, undefined, { calcs: ['mean'], values: true })?.roots).toHaveLength(3);
  });

  it('Calculate: makes one node for each number field of a wide time series frame', () => {
    const wide = toDataFrame({
      fields: [
        { name: 'Time', type: FieldType.time, values: [1, 2] },
        { name: 'api', type: FieldType.number, values: [1, 3] },
        { name: 'db', type: FieldType.number, values: [5, 7] },
      ],
    });

    expect(frameToHierarchy([wide], theme, undefined, { calcs: ['sum'] })).toEqual({
      roots: [
        { name: 'api', value: 4, sourceRowIndex: 1 },
        { name: 'db', value: 12, sourceRowIndex: 1, sourceFieldIndex: 1 },
      ],
    });
    expect(getHierarchyValueFields([wide])).toEqual([wide.fields[1], wide.fields[2]]);
  });

  it('Calculate: keeps one leaf for each row of a table frame', () => {
    expect(leaves({ calcs: ['sum'] }, [table()])).toEqual([
      ['EU', 4],
      ['US', 6],
    ]);
  });

  it('All values: makes one leaf for each row of a time series', () => {
    expect(leaves({ calcs: ['mean'], values: true })).toEqual([
      ['api', 1],
      ['api', 2],
      ['api', 6],
      ['db', 10],
      ['db', 20],
      ['db', null],
    ]);
  });

  it('Limit: keeps the first rows of all the frames', () => {
    expect(leaves({ calcs: [], values: true, limit: 4 })).toEqual([
      ['api', 1],
      ['api', 2],
      ['api', 6],
      ['db', 10],
    ]);
  });

  it('Limit: has the default of core (25 rows) and does nothing with Calculate', () => {
    const long = series(
      'api',
      Array.from({ length: 30 }, (_, row) => row)
    );

    expect(leaves({ calcs: [], values: true }, [long])).toHaveLength(25);
    expect(leaves({ calcs: [], limit: 1 })).toHaveLength(2);
  });

  it('Limit: keeps each row of a table frame until the option has a value', () => {
    const rows = Array.from({ length: 30 }, (_, row) => row);
    const long = () =>
      toDataFrame({
        fields: [
          { name: 'city', type: FieldType.string, values: rows.map((row) => `city-${row}`) },
          { name: 'requests', type: FieldType.number, values: rows },
        ],
      });

    expect(leaves({ calcs: [], values: true }, [long()])).toHaveLength(30);
    expect(leaves({ calcs: [], values: true, limit: 10 }, [long()])).toHaveLength(10);
    // The rows of the table do not use the default limit of the time series after it.
    expect(leaves({ calcs: [], values: true }, [long(), series('api', rows)])).toHaveLength(55);
  });

  it('Fields: selects the number field that gives the value', () => {
    expect(leaves({ calcs: [], fields: '/^profit$/' }, [table()])).toEqual([
      ['EU', 1],
      ['US', 2],
    ]);
    const fields = getHierarchyValueFields([table()], { calcs: [], fields: '/^profit$/' });
    expect(fields.map((field) => field.name)).toEqual(['profit']);
  });

  it('Fields: gives no data when no number field matches', () => {
    expect(frameToHierarchy([table()], theme, undefined, { calcs: [], fields: '/^region$/' })).toBeNull();
  });
});

describe('frameToHierarchy (no usable data)', () => {
  it('returns null for no frames', () => {
    expect(frameToHierarchy([], theme)).toBeNull();
  });

  it('returns null when no numeric field is present', () => {
    const frame = toDataFrame({
      fields: [{ name: 'category', type: FieldType.string, values: ['A', 'B'] }],
    });
    expect(frameToHierarchy([frame], theme)).toBeNull();
  });
});
