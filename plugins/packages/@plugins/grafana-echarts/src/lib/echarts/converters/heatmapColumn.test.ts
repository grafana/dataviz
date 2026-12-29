import { type Field, FieldType } from '@grafana/data';
import { getDenseColumnReader, getRowsColumnReaders } from './heatmapColumn';

const row = (values: Array<number | null | undefined>): Field<number> => ({
  name: 'row',
  type: FieldType.number,
  values: values as number[],
  config: {},
});

describe('getRowsColumnReaders', () => {
  it('reads one count for each row at the hovered time, and the place of the hovered row', () => {
    const fields = [row([1, 4]), row([2, 5]), row([3, 6])];
    const readers = getRowsColumnReaders(fields);

    expect(readers.get(fields[0])?.(1)).toEqual({ counts: [4, 5, 6], active: 0 });
    expect(readers.get(fields[2])?.(0)).toEqual({ counts: [1, 2, 3], active: 2 });
  });

  it('reads a value that has no bar as 0', () => {
    const fields = [null, undefined, NaN, -3, Infinity, 2].map((value) => row([value]));

    expect(getRowsColumnReaders(fields).get(fields[5])?.(0)).toEqual({ counts: [0, 0, 0, 0, 0, 2], active: 5 });
  });
});

describe('getDenseColumnReader', () => {
  it('reads only the rows with the x value of the hovered row', () => {
    const read = getDenseColumnReader([0, 0, 10, 10], [1, 2, 1, 2], [3, 4, 5, 6]);

    expect(read(0)).toEqual({ counts: [3, 4], active: 0 });
    expect(read(3)).toEqual({ counts: [5, 6], active: 1 });
  });

  it('puts the lowest bucket first for a frame in any row order', () => {
    const read = getDenseColumnReader([0, 10, 0, 10, 0, 10], [4, 4, 1, 1, 2, 2], [40, 41, 10, 11, 20, 21]);

    expect(read(0)).toEqual({ counts: [10, 20, 40], active: 2 });
    expect(read(3)).toEqual({ counts: [11, 21, 41], active: 0 });
  });

  it('keeps the place of a bucket that the column does not have', () => {
    const read = getDenseColumnReader([0, 0, 0, 10, 10], [1, 2, 4, 1, 4], [3, 4, 5, 6, 7]);

    expect(read(4)).toEqual({ counts: [6, 0, 7], active: 2 });
  });
});
