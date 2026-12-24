import {
  type DataFrame,
  type Field,
  type FieldConfigSource,
  FieldMatcherID,
  FieldType,
  toDataFrame,
} from '@grafana/data';
import { SeriesVisibilityChangeMode } from '@grafana/ui';
import { toggleSeriesVisibilityConfig } from 'lib/grafana/fields/seriesConfig';
import {
  getDefaultShortValueFieldConfig,
  isFieldHiddenFromViz,
  stripHiddenValueFields,
} from 'lib/grafana/fields/fieldConfig';

const numericField = (values: Array<number | null>, config: Field['config'] = {}): Field => {
  const frame = toDataFrame({
    fields: [{ name: 'v', type: FieldType.number, values, config }],
  });
  return frame.fields[0];
};

const hiddenConfig = { custom: { hideFrom: { viz: true, legend: false, tooltip: false } } };

describe('getDefaultShortValueFieldConfig', () => {
  it('defaults the unit to short', () => {
    const field = numericField([1, 2, 3]);
    expect(getDefaultShortValueFieldConfig(field).config.unit).toBe('short');
  });

  it('derives decimals from the value with the most decimal places', () => {
    const field = numericField([1, 2.5, 3]);
    expect(getDefaultShortValueFieldConfig(field).config.decimals).toBe(1);
  });

  it('uses zero decimals for integer values', () => {
    const field = numericField([1, 2, 3]);
    expect(getDefaultShortValueFieldConfig(field).config.decimals).toBe(0);
  });

  it('caps derived decimals at 2', () => {
    const field = numericField([1.23456, 2.5, 3]);
    expect(getDefaultShortValueFieldConfig(field).config.decimals).toBe(2);
  });

  it('does not let a null value inflate the decimal count', () => {
    const field = numericField([null, 1.5, null]);
    expect(getDefaultShortValueFieldConfig(field).config.decimals).toBe(1);
  });

  it('preserves an existing field config over the defaults', () => {
    const field = numericField([1.23456], { unit: 'percent', decimals: 4 });
    const { config } = getDefaultShortValueFieldConfig(field);

    expect(config.unit).toBe('percent');
    expect(config.decimals).toBe(4);
  });
});

describe('isFieldHiddenFromViz', () => {
  it('is true only when custom.hideFrom.viz is set', () => {
    expect(isFieldHiddenFromViz(numericField([1], hiddenConfig))).toBe(true);
    expect(isFieldHiddenFromViz(numericField([1]))).toBe(false);
    expect(isFieldHiddenFromViz(numericField([1], { custom: { hideFrom: { viz: false } } }))).toBe(false);
  });
});

describe('stripHiddenValueFields', () => {
  const frame = (): DataFrame =>
    toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1, 2] },
        { name: 'cpu', type: FieldType.number, values: [10, 20] },
        { name: 'mem', type: FieldType.number, values: [30, 40] },
      ],
    });

  // Hidden state is read from the field config (a byName custom.hideFrom override
  // hiding 'mem'), not from the applied field-level `hideFrom.viz`.
  const hideMem: FieldConfigSource = {
    defaults: {},
    overrides: [
      {
        matcher: { id: FieldMatcherID.byName, options: 'mem' },
        properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: false } }],
      },
    ],
  };

  it('removes hidden numeric fields but keeps visible and non-numeric fields', () => {
    const original = frame();
    const [stripped] = stripHiddenValueFields([original], hideMem);

    expect(stripped.fields.map((f) => f.name)).toEqual(['time', 'cpu']);
    expect(stripped.length).toBe(2);
    expect(original.fields.map((f) => f.name)).toEqual(['time', 'cpu', 'mem']);
  });

  it.each([
    ['regex', { id: FieldMatcherID.byRegexp, options: '/^m/' }, ['time', 'cpu']],
    ['type', { id: FieldMatcherID.byType, options: FieldType.number }, ['time']],
  ])('removes the numeric fields that an override with a %s matcher hides', (_, matcher, names) => {
    const [stripped] = stripHiddenValueFields([frame()], {
      defaults: {},
      overrides: [{ ...hideMem.overrides[0], matcher }],
    });

    expect(stripped.fields.map((f) => f.name)).toEqual(names);
  });

  it('uses the last override that matches the field, as Grafana does', () => {
    const [hide] = hideMem.overrides;
    const show = {
      matcher: { id: FieldMatcherID.byRegexp, options: '/^m/' },
      properties: [{ id: 'custom.hideFrom', value: { viz: false, legend: false, tooltip: false } }],
    };
    const namesOf = (overrides: FieldConfigSource['overrides']) =>
      stripHiddenValueFields([frame()], { defaults: {}, overrides })[0].fields.map((f) => f.name);

    expect(namesOf([hide, show])).toEqual(['time', 'cpu', 'mem']);
    expect(namesOf([show, hide])).toEqual(['time', 'cpu']);
  });

  it('keeps all fields when nothing is hidden', () => {
    const frames = [frame()];

    expect(stripHiddenValueFields(frames, { defaults: {}, overrides: [] })).toBe(frames);
  });

  it('keeps a renamed field when the kept names of the legend hold its field name', () => {
    const renamed = frame();
    renamed.fields[2].config = { displayName: 'Memory' };
    // The `hideSeriesFrom` override with the given kept names, as a legend action writes it.
    const keep = (names: string[]): FieldConfigSource =>
      toggleSeriesVisibilityConfig({ defaults: {}, overrides: [] }, names, SeriesVisibilityChangeMode.SetExactly, []);
    const namesOf = (config: FieldConfigSource) =>
      stripHiddenValueFields([renamed], config)[0].fields.map((f) => f.name);

    expect(namesOf(keep(['cpu', 'mem']))).toEqual(['time', 'cpu', 'mem']);
    expect(namesOf(keep(['cpu']))).toEqual(['time', 'cpu']);
    // A `byName` rule on the display name still hides the field.
    const manual = keep(['cpu', 'mem']);
    manual.overrides.push({
      matcher: { id: FieldMatcherID.byName, options: 'Memory' },
      properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: false } }],
    });
    expect(namesOf(manual)).toEqual(['time', 'cpu']);
  });

  it('does not mutate the input frames', () => {
    const input = [frame()];
    stripHiddenValueFields(input, hideMem);
    expect(input[0].fields.map((f) => f.name)).toEqual(['time', 'cpu', 'mem']);
  });
});
