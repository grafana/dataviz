import { createTheme, FieldType, toDataFrame } from '@grafana/data';
import { buildExemplarTooltipModel } from 'lib/echarts/tooltip/exemplar';

const theme = createTheme();

// 2026-07-04 05:11:34 UTC.
const time = 1783141894497;

const exemplarFrame = (timeName = 'Time') =>
  toDataFrame({
    name: 'exemplar',
    fields: [
      { name: timeName, type: FieldType.time, values: [1000, time] },
      { name: 'Value', type: FieldType.number, values: [0.4, 0.0123456] },
      { name: 'le', type: FieldType.string, values: ['0.5', '0.025'] },
      { name: 'traceID', type: FieldType.string, values: ['a1', 'b2'] },
      {
        name: 'span',
        type: FieldType.string,
        values: ['s1', 's2'],
        config: { custom: { hideFrom: { tooltip: true } } },
      },
    ],
  });

describe('buildExemplarTooltipModel', () => {
  // The rows of core `ExemplarTooltip`: the name of the value field is the name of the frame, and the value has the
  // decimals of its display processor.
  it('shows the time in the header, and a row with the display text of each other field', () => {
    const model = buildExemplarTooltipModel(exemplarFrame(), 1, theme, 'utc');
    expect(model.header).toEqual({ label: 'Exemplar', value: '2026-07-04 05:11:34' });
    expect(model.rows).toEqual([
      { label: 'exemplar', value: '0.0123' },
      { label: 'le', value: '0.025' },
      { label: 'traceID', value: 'b2' },
    ]);
  });

  it('gives the data links of each shown field at the row of the exemplar', () => {
    const frame = exemplarFrame();
    const model = buildExemplarTooltipModel(frame, 1, theme, 'utc');
    expect(model.exemplar?.sources).toEqual(frame.fields.slice(0, 4).map((field) => ({ field, rowIndex: 1 })));
  });

  // Core finds the time by the display name `Time`.
  it('shows a time field with another name as a row, and an empty header value, as core', () => {
    const model = buildExemplarTooltipModel(exemplarFrame('time'), 1, theme, 'utc');
    expect(model.header).toEqual({ label: 'Exemplar', value: '' });
    expect(model.rows[0]).toEqual({ label: 'time', value: '2026-07-04 05:11:34' });
  });
});
