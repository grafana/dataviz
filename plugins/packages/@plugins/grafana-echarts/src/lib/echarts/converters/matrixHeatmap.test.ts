import { createTheme, type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { frameToMatrixHeatmap } from 'lib/echarts/converters/matrixHeatmap';

const theme = createTheme();

// Wide/pivot frame: a string field (Y rows) plus numeric fields (X columns).
const wideFrame = (): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'row', type: FieldType.string, values: ['a', 'b'] },
      { name: 'c1', type: FieldType.number, values: [1, 2] },
      { name: 'c2', type: FieldType.number, values: [3, 4] },
    ],
  });

describe('frameToMatrixHeatmap', () => {
  it('maps numeric field names to X categories and string rows to Y categories', () => {
    const data = frameToMatrixHeatmap([wideFrame()], theme);
    expect(data).not.toBeNull();
    expect(data!.xCategories).toEqual(['c1', 'c2']);
    expect(data!.yCategories).toEqual(['a', 'b']);
  });

  it('emits one [xIndex, yIndex, value] cell per column/row pair', () => {
    const data = frameToMatrixHeatmap([wideFrame()], theme);
    expect(data!.cells).toEqual([
      [0, 0, 1],
      [0, 1, 2],
      [1, 0, 3],
      [1, 1, 4],
    ]);
  });

  it('reports the finite value range for the visualMap', () => {
    const data = frameToMatrixHeatmap([wideFrame()], theme);
    expect(data!.valueMin).toBe(1);
    expect(data!.valueMax).toBe(4);
  });

  it('returns null when the frame has no string (category) field', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'c1', type: FieldType.number, values: [1, 2] },
        { name: 'c2', type: FieldType.number, values: [3, 4] },
      ],
    });
    // The Y axis needs a real category field to supply row labels and the value
    // display processor, so a numeric-only frame yields an empty panel.
    expect(frameToMatrixHeatmap([frame], theme)).toBeNull();
  });

  it('renders non-finite values as null tiles', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: ['a'] },
        { name: 'c1', type: FieldType.number, values: [NaN] },
      ],
    });
    const data = frameToMatrixHeatmap([frame], theme);
    expect(data!.cells).toEqual([[0, 0, null]]);
    // No finite values: the range collapses to 0..0.
    expect(data!.valueMin).toBe(0);
    expect(data!.valueMax).toBe(0);
  });

  it('returns null when no frame has a numeric field', () => {
    const frame = toDataFrame({
      fields: [{ name: 'row', type: FieldType.string, values: ['a', 'b'] }],
    });
    expect(frameToMatrixHeatmap([frame], theme)).toBeNull();
  });

  it('keeps the duplicate row labels of one frame', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: ['a', 'a'] },
        { name: 'c1', type: FieldType.number, values: [1, 2] },
      ],
    });
    const data = frameToMatrixHeatmap([frame], theme);
    expect(data!.yCategories).toEqual(['a', 'a']);
    expect(data!.cells).toEqual([
      [0, 0, 1],
      [0, 1, 2],
    ]);
  });
});

describe('frameToMatrixHeatmap (several frames)', () => {
  // The second frame adds the row `c` and the column `c3`. It also has the cell
  // (`c2`, `a`), which the first frame has too.
  const secondFrame = (): DataFrame =>
    toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: ['c', 'a'] },
        { name: 'c2', type: FieldType.number, values: [5, 9] },
        { name: 'c3', type: FieldType.number, values: [6, 7] },
      ],
    });

  it('joins the frames by row label and column name', () => {
    const data = frameToMatrixHeatmap([wideFrame(), secondFrame()], theme);
    expect(data!.xCategories).toEqual(['c1', 'c2', 'c3']);
    expect(data!.yCategories).toEqual(['a', 'b', 'c']);
    // A cell that no frame supplies has no tuple: (`c1`, `c`) and (`c3`, `b`).
    expect(data!.cells).toEqual([
      [0, 0, 1],
      [0, 1, 2],
      // The first frame wins the cell (`c2`, `a`).
      [1, 0, 3],
      [1, 1, 4],
      [1, 2, 5],
      [2, 0, 7],
      [2, 2, 6],
    ]);
    expect(data!.valueMax).toBe(7);
  });

  it('emits one tuple for each supplied cell, not for each row and column pair', () => {
    // Each frame supplies one cell with its own row and column.
    const frames = Array.from({ length: 20 }, (_, index) =>
      toDataFrame({
        fields: [
          { name: 'row', type: FieldType.string, values: [`row-${index}`] },
          { name: `column-${index}`, type: FieldType.number, values: [index + 1] },
        ],
      })
    );
    const data = frameToMatrixHeatmap(frames, theme);
    expect(data!.xCategories).toHaveLength(20);
    expect(data!.yCategories).toHaveLength(20);
    expect(data!.cells).toHaveLength(20);
  });

  it('keeps a null value of the first frame when a later frame has the same cell', () => {
    const first = toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: ['a'] },
        { name: 'c1', type: FieldType.number, values: [null] },
      ],
    });
    const second = toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: ['a', 'b'] },
        { name: 'c1', type: FieldType.number, values: [5, 6] },
      ],
    });
    const data = frameToMatrixHeatmap([first, second], theme);
    expect(data!.cells).toEqual([
      [0, 0, null],
      [0, 1, 6],
    ]);
    expect(data!.sources[0].get(0)).toEqual({ field: first.fields[1], rowIndex: 0 });
  });

  it('keeps the field and the frame row of each cell, for the data links', () => {
    const second = secondFrame();
    const data = frameToMatrixHeatmap([wideFrame(), second], theme);
    // The cell (`c3`, `a`) is row 1 of the second frame.
    expect(data!.sources[2].get(0)).toEqual({ field: second.fields[2], rowIndex: 1 });
    expect(data!.sources[2].has(1)).toBe(false);
  });

  it('does not join when the other frame has no rows', () => {
    // A query that returns no rows must not change how the other query draws.
    const duplicates = toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: ['a', 'a'] },
        { name: 'c1', type: FieldType.number, values: [1, 2] },
      ],
    });
    const empty = toDataFrame({
      fields: [
        { name: 'row', type: FieldType.string, values: [] },
        { name: 'c7', type: FieldType.number, values: [] },
      ],
    });
    const alone = frameToMatrixHeatmap([duplicates], theme);
    for (const frames of [
      [duplicates, empty],
      [empty, duplicates],
    ]) {
      const data = frameToMatrixHeatmap(frames, theme);
      expect(data!.xCategories).toEqual(alone!.xCategories);
      expect(data!.yCategories).toEqual(['a', 'a']);
      expect(data!.cells).toEqual(alone!.cells);
    }
  });

  it('keeps the columns of frames with different names apart', () => {
    // Grafana adds the frame name to the display name when the frame names are different.
    const first = { ...wideFrame(), name: 'A' };
    const second = { ...secondFrame(), name: 'B' };
    const data = frameToMatrixHeatmap([first, second], theme);
    expect(data!.xCategories).toEqual(['A c1', 'A c2', 'B c2', 'B c3']);
  });

  it('ignores a frame that has no string field', () => {
    const numbersOnly = toDataFrame({ fields: [{ name: 'c9', type: FieldType.number, values: [8, 8] }] });
    const data = frameToMatrixHeatmap([numbersOnly, wideFrame()], theme);
    expect(data!.xCategories).toEqual(['c1', 'c2']);
    expect(data!.yCategories).toEqual(['a', 'b']);
  });
});
