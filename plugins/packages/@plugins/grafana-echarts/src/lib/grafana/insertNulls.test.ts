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

  it.each([undefined, false, true, 0, 40])('keeps the frame when the threshold is %s', (insertNulls) => {
    const source = frame([0, 10, 50, 60], insertNulls);
    expect(insertNullRows([source])[0]).toBe(source);
  });
});
