import { FieldType, toDataFrame } from '@grafana/data';
import { insertNullRows } from './insertNulls';

const frame = (times: number[], insertNulls?: boolean | number) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: times },
      { name: 'a', type: FieldType.number, values: times.map((_, i) => i), config: { custom: { insertNulls } } },
    ],
  });

describe('insertNullRows', () => {
  it('adds one null row where the time between two rows is more than the threshold', () => {
    const [result] = insertNullRows([frame([0, 10, 50, 60], 10)]);
    expect(result.length).toBe(5);
    expect(result.fields[0].values).toEqual([0, 10, 20, 50, 60]);
    expect(result.fields[1].values).toEqual([0, 1, null, 2, 3]);
  });

  it('adds the row toward the next row when the rows are in descending time order', () => {
    const [result] = insertNullRows([frame([60, 50, 10, 0], 10)]);
    expect(result.fields[0].values).toEqual([60, 50, 40, 10, 0]);
    expect(result.fields[1].values).toEqual([0, 1, null, 2, 3]);
  });

  it('uses the smallest threshold of the fields of the frame', () => {
    const source = frame([0, 10, 30], 40);
    source.fields.push({ ...source.fields[1], name: 'b', config: { custom: { insertNulls: 10 } } });
    expect(insertNullRows([source])[0].fields[0].values).toEqual([0, 10, 20, 30]);
  });

  it('gives a data link the row of the source frame', () => {
    const source = frame([0, 10, 50, 60], 10);
    const getLinks = jest.fn(() => []);
    source.fields[1].getLinks = getLinks;
    const [result] = insertNullRows([source]);
    // Row 3 of the new frame is row 2 of the source frame.
    result.fields[1].getLinks!({ valueRowIndex: 3 });
    expect(getLinks).toHaveBeenCalledWith({ valueRowIndex: 2 });
  });

  it.each([undefined, false, true, 0, 40])('keeps the frame when the threshold is %s', (insertNulls) => {
    const source = frame([0, 10, 50, 60], insertNulls);
    expect(insertNullRows([source])[0]).toBe(source);
  });
});
