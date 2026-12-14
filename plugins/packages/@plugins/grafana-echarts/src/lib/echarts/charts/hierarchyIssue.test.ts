import { fieldReducers, FieldType, toDataFrame } from '@grafana/data';
import { getHierarchyIssue, HIERARCHY_ISSUE_MESSAGES } from './hierarchyIssue';

const flame = (levels: number[]) =>
  toDataFrame({
    fields: [
      { name: 'level', type: FieldType.number, values: levels },
      { name: 'value', type: FieldType.number, values: levels.map(() => 1) },
      { name: 'label', type: FieldType.string, values: levels.map((_, i) => `f${i}`) },
    ],
  });

describe('getHierarchyIssue', () => {
  it('names the missing field of a flame graph frame', () => {
    const frame = toDataFrame({
      meta: { preferredVisualisationType: 'flamegraph' },
      fields: [
        { name: 'level', type: FieldType.number, values: [0] },
        { name: 'label', type: FieldType.string, values: ['a'] },
      ],
    });
    expect(getHierarchyIssue([frame])).toEqual({
      reason: 'flame-field-missing',
      message: HIERARCHY_ISSUE_MESSAGES['flame-field-missing']('value'),
    });
  });

  it('names the row with a level jump', () => {
    expect(getHierarchyIssue([flame([0, 1, 3])])).toEqual({
      reason: 'flame-level-jump',
      message: HIERARCHY_ISSUE_MESSAGES['flame-level-jump'](3, 3),
    });
    expect(getHierarchyIssue([flame([1, 2])])?.reason).toBe('flame-level-jump');
  });

  it('gives no issue for a valid flame graph frame', () => {
    expect(getHierarchyIssue([flame([0, 1, 2, 1, 0])])).toBeUndefined();
  });

  it('names a field with numbers as text on the flat path', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'name', type: FieldType.string, values: ['a', 'b'] },
        { name: 'size', type: FieldType.string, values: ['1', '2'] },
      ],
    });
    expect(getHierarchyIssue([frame])?.reason).toBe('number-field-has-text');
  });
});

describe('getHierarchyIssue (Calculation)', () => {
  const series = () =>
    toDataFrame({
      fields: [
        { name: 'Time', type: FieldType.time, values: [1, 2] },
        { name: 'Value', type: FieldType.number, values: [4, 6] },
      ],
    });
  const table = () =>
    toDataFrame({
      fields: [
        { name: 'name', type: FieldType.string, values: ['a', 'b'] },
        { name: 'size', type: FieldType.number, values: [1, 2] },
      ],
    });

  it.each(['uniqueValues', 'allValues', 'allIsNull'])('names a calculation that gives no number: %s', (calc) => {
    expect(getHierarchyIssue([series()], { calcs: [calc] })).toEqual({
      reason: 'calc-not-a-number',
      message: HIERARCHY_ISSUE_MESSAGES['calc-not-a-number'],
    });
  });

  it.each(['lastNotNull', 'mean', 'count'])('gives no issue for a calculation that gives a number: %s', (calc) => {
    expect(getHierarchyIssue([series()], { calcs: [calc] })).toBeUndefined();
  });

  // Step needs two samples for an interval, so one sample gives no number.
  it('gives no issue for Step, which needs more than one sample', () => {
    const steps = toDataFrame({
      fields: [
        { name: 'Time', type: FieldType.time, values: [1, 2, 3] },
        { name: 'Value', type: FieldType.number, values: [1, 4, 9] },
      ],
    });

    expect(getHierarchyIssue([steps], { calcs: ['step'] })).toBeUndefined();
  });

  // Each calculation of Grafana is in one group: a number, or a list or boolean that the panel rejects.
  it('rejects only the calculations that give a list or a boolean', () => {
    const rejected = fieldReducers
      .list()
      .map((reducer) => reducer.id)
      .filter((calc) => getHierarchyIssue([series()], { calcs: [calc] }) !== undefined);

    expect(rejected.sort()).toEqual(['allIsNull', 'allIsZero', 'allValues', 'uniqueValues']);
  });

  it('gives no issue when no node uses the calculation', () => {
    expect(getHierarchyIssue([table()], { calcs: ['uniqueValues'] })).toBeUndefined();
    expect(getHierarchyIssue([series()], { calcs: ['uniqueValues'], values: true })).toBeUndefined();
    expect(getHierarchyIssue([series()], { calcs: [] })).toBeUndefined();
  });
});
