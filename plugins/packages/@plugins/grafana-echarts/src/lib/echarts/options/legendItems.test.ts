import {
  createTheme,
  type DataFrame,
  dateTime,
  type Field,
  type FieldConfigSource,
  FieldType,
  type SystemConfigOverrideRule,
  toDataFrame,
} from '@grafana/data';
import { type VizLegendItem } from '@grafana/ui';
import { seriesTypePath } from 'editor/constants';
import { type MultiValueSeriesType } from 'editor/types';
import { type ChartContext } from 'lib/echarts/charts/types';
import {
  buildCategoryCartesianLegendItems,
  buildMultiValueCartesianLegendItems,
  buildPieLegendItems,
  buildRadarLegendItems,
  buildTimeSeriesLegendItems,
  getCalcDisplayValues,
  listedLegendItems,
} from 'lib/echarts/options/legendItems';
import { type PanelOptions } from 'types';

const theme = createTheme();

const fieldConfig: FieldConfigSource = { defaults: {}, overrides: [] };

// The pie legend now reduces via `getFieldDisplayValues`, so `buildPieLegendItems`
// takes the panel's `reduceOptions` (calc) + `replaceVariables`.
const reduce = (calc: string) => ({ calcs: [calc], values: false });
const noopReplace = (value: string) => value;

/**
 * The `hideSeriesFrom` system override the visibility toggle writes: a `byNames`
 * `exclude` matcher keeping every name except the hidden ones.
 */
const hiddenConfig = (hiddenName: string, allNames: string[]): FieldConfigSource => {
  const override: SystemConfigOverrideRule = {
    __systemRef: 'hideSeriesFrom',
    matcher: {
      id: 'byNames',
      options: {
        mode: 'exclude',
        names: allNames.filter((name) => name !== hiddenName),
        prefix: 'All except:',
        readOnly: true,
      },
    },
    properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: true } }],
  };
  return { defaults: {}, overrides: [override] };
};

/** A "Fields with name" override that sets only the legend toggle of "Hide in area". */
const hideFromLegendConfig = (name: string): FieldConfigSource => ({
  defaults: {},
  overrides: [
    {
      matcher: { id: 'byName', options: name },
      properties: [{ id: 'custom.hideFrom', value: { viz: false, legend: true, tooltip: false } }],
    },
  ],
});

const wideFrame = (): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [1, 2, 3] },
      { name: 'cpu', type: FieldType.number, values: [10, 20, 30], config: { displayName: 'cpu' } },
      { name: 'mem', type: FieldType.number, values: [40, 50, 60], config: { displayName: 'mem' } },
    ],
  });

const categoricalFrame = (): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'category', type: FieldType.string, values: ['north', 'south', 'east'] },
      { name: 'q1', type: FieldType.number, values: [10, 20, 30], config: { displayName: 'q1' } },
      { name: 'q2', type: FieldType.number, values: [40, 50, 60], config: { displayName: 'q2' } },
    ],
  });

const boxplotContext = (fixedColor?: string): ChartContext<MultiValueSeriesType> => {
  const from = dateTime(0);
  const to = dateTime(60_000);
  const overrides: FieldConfigSource['overrides'] = fixedColor
    ? [
        {
          matcher: { id: 'byName', options: 'api' },
          properties: [{ id: 'color', value: { mode: 'fixed', fixedColor } }],
        },
      ]
    : [];
  return {
    frames: [
      toDataFrame({
        name: 'api',
        fields: [
          { name: 'category', type: FieldType.string, values: ['a'] },
          ...['min', 'q1', 'median', 'q3', 'max'].map((name) => ({
            name,
            type: FieldType.number,
            values: [1],
          })),
        ],
      }),
    ],
    theme,
    timeZone: 'utc',
    timeRange: { from, to, raw: { from, to } },
    options: { [seriesTypePath]: 'boxplot' } as PanelOptions,
    seriesType: 'boxplot',
    formatValue: (value) => ({ text: value == null ? '' : String(value) }),
    replaceVariables: (value: string) => value,
    fieldConfig: { defaults: {}, overrides },
  };
};

const numberField = (values: Array<number | null>): Field =>
  toDataFrame({
    fields: [{ name: 'value', type: FieldType.number, values }],
  }).fields[0];

describe('getCalcDisplayValues', () => {
  it('returns nothing when no calcs are requested', () => {
    expect(getCalcDisplayValues([], numberField([1, 2, 3]), theme)).toEqual([]);
  });

  it('reduces a field to one display value per calc, titled with the reducer name', () => {
    const result = getCalcDisplayValues(['mean', 'last'], numberField([10, 20, 30]), theme);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ title: 'Mean', numeric: 20 });
    expect(result[1]).toMatchObject({ title: 'Last', numeric: 30 });
  });

  it('falls back to the raw calc id for an unknown reducer', () => {
    const result = getCalcDisplayValues(['definitely-not-a-reducer'], numberField([1]), theme);

    expect(result[0].title).toBe('definitely-not-a-reducer');
  });
});

describe('buildTimeSeriesLegendItems', () => {
  it('builds one item per numeric field, with label and color', () => {
    const items = buildTimeSeriesLegendItems([wideFrame()], theme, [], fieldConfig);

    expect(items).toHaveLength(2);
    expect(items[0].label).toBe('cpu');
    expect(items[1].label).toBe('mem');
    expect(items[0].color).toEqual(expect.any(String));
  });

  it('puts a field of the right axis on y axis 2, so the legend shows "(right y-axis)", as core', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1, 2] },
        { name: 'a', type: FieldType.number, values: [1, 2] },
        {
          name: 'b',
          type: FieldType.number,
          values: [1, 2],
          config: { unit: 'ms', custom: { axisPlacement: 'right' } },
        },
        { name: 'c', type: FieldType.number, values: [1, 2], config: { unit: 'bytes' } },
        {
          name: 'd',
          type: FieldType.number,
          values: [1, 2],
          config: { unit: 's', custom: { axisPlacement: 'hidden' } },
        },
      ],
    });

    const items = buildTimeSeriesLegendItems([frame], theme, [], fieldConfig);

    // `c` has a second unit: core puts its `auto` axis on the right.
    expect(items.map((item) => item.yAxis)).toEqual([1, 2, 2, 1]);
  });

  it('keeps the stacked fields of two units on y axis 1 in percent stacking: they share the percent axis', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1, 2] },
        { name: 'a', type: FieldType.number, values: [1, 2] },
        { name: 'b', type: FieldType.number, values: [1, 2], config: { unit: 'ms' } },
      ],
    });
    const yAxes = (percentFields?: Set<Field>) =>
      buildTimeSeriesLegendItems([frame], theme, [], fieldConfig, undefined, percentFields).map((item) => item.yAxis);

    expect(yAxes()).toEqual([1, 2]);
    expect(yAxes(new Set(frame.fields.slice(1)))).toEqual([1, 1]);

    // A first field with a third unit that does not stack has the left axis: the percent axis goes to the right.
    const first = { name: 'first', type: FieldType.number, values: [1, 2], config: { unit: 'bytes' } };
    const [time, a, b] = frame.fields;
    const withFirst = toDataFrame({ fields: [time, first, a, b] });
    expect(
      buildTimeSeriesLegendItems(
        [withFirst],
        theme,
        [],
        fieldConfig,
        undefined,
        new Set(withFirst.fields.slice(2))
      ).map((item) => item.yAxis)
    ).toEqual([1, 2, 2]);
  });

  it('gives each item a stable, unique key', () => {
    const items = buildTimeSeriesLegendItems([wideFrame()], theme, [], fieldConfig);

    const keys = items.map((item) => item.getItemKey?.());
    expect(new Set(keys).size).toBe(items.length);
  });

  it('exposes the requested calcs lazily via getDisplayValues', () => {
    const items = buildTimeSeriesLegendItems([wideFrame()], theme, ['mean'], fieldConfig);

    expect(items[0].getDisplayValues?.()).toEqual([expect.objectContaining({ title: 'Mean', numeric: 20 })]);
    expect(items[1].getDisplayValues?.()).toEqual([expect.objectContaining({ title: 'Mean', numeric: 50 })]);
  });

  it('drops the item of a field with hideFrom.legend, as core', () => {
    const frame = wideFrame();
    frame.fields[2].config = { ...frame.fields[2].config, custom: { hideFrom: { legend: true } } };
    const items = buildTimeSeriesLegendItems([frame], theme, [], fieldConfig);
    // The builder keeps the item for the visibility toggle. The legend shows the listed items.
    expect(items).toHaveLength(2);
    expect(listedLegendItems(items).map((item) => item.label)).toEqual(['cpu']);
  });

  it('skips frames that have no time field', () => {
    const noTime = toDataFrame({
      fields: [{ name: 'cpu', type: FieldType.number, values: [1, 2], config: { displayName: 'cpu' } }],
    });

    expect(buildTimeSeriesLegendItems([noTime], theme, [], fieldConfig)).toHaveLength(0);
  });
});

describe('buildMultiValueCartesianLegendItems', () => {
  it('uses the solid stroke color for a boxplot legend swatch', () => {
    const items = buildMultiValueCartesianLegendItems(boxplotContext('#123456'));

    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('api');
    expect(items[0].color).toBe('#123456');
  });
});

describe('buildRadarLegendItems', () => {
  it('builds one item per row (one per polygon)', () => {
    const items = buildRadarLegendItems([categoricalFrame()], theme, fieldConfig);

    expect(items.map((item) => item.label)).toEqual(['north', 'south', 'east']);
    expect(items[0].color).toEqual(expect.any(String));
  });

  // A calc over the axes of one row mixes their units.
  it('has no calc columns', () => {
    const items = buildRadarLegendItems([categoricalFrame()], theme, fieldConfig);

    expect(items.map((item) => item.getDisplayValues?.())).toEqual([[], [], []]);
  });

  it('returns nothing when no frame has a numeric field', () => {
    const stringsOnly = toDataFrame({ fields: [{ name: 'category', type: FieldType.string, values: ['a'] }] });
    expect(buildRadarLegendItems([stringsOnly], theme, fieldConfig)).toHaveLength(0);
  });

  it('drops the item of a row that an override hides from the legend, and keeps the keys of the others', () => {
    const items = buildRadarLegendItems([categoricalFrame()], theme, hideFromLegendConfig('south'));

    // The builder keeps the item for the visibility toggle. The legend shows the listed items.
    expect(items).toHaveLength(3);
    expect(listedLegendItems(items).map((item) => [item.label, item.getItemKey?.()])).toEqual([
      ['north', 'polygon-0'],
      ['east', 'polygon-2'],
    ]);
  });
});

describe('buildPieLegendItems', () => {
  it('builds one item per numeric field, labeled by field', () => {
    const items = buildPieLegendItems([categoricalFrame()], theme, [], fieldConfig, reduce('sum'), noopReplace);

    expect(items.map((item) => item.label)).toEqual(['q1', 'q2']);
    expect(items[0].color).toEqual(expect.any(String));
  });

  it('shows no value columns when no legend values are selected', () => {
    const items = buildPieLegendItems([categoricalFrame()], theme, [], fieldConfig, reduce('sum'), noopReplace);

    expect(items[0].getDisplayValues?.()).toEqual([]);
    expect(items[1].getDisplayValues?.()).toEqual([]);
  });

  it('shows the formatted slice value in the Value column', () => {
    // q1 sum = 60, q2 sum = 150.
    const items = buildPieLegendItems([categoricalFrame()], theme, ['value'], fieldConfig, reduce('sum'), noopReplace);

    // Always titled — the table legend renders a `?` header for a title-less column.
    expect(items[0].getDisplayValues?.()).toEqual([expect.objectContaining({ numeric: 60, title: 'Value' })]);
    expect(items[1].getDisplayValues?.()).toEqual([expect.objectContaining({ numeric: 150, title: 'Value' })]);
  });

  it('shows each slice share of the visible total in the Percent column', () => {
    // q1 sum = 60, q2 sum = 150; total 210 → ~28.6% / ~71.4% (whole-number default).
    const items = buildPieLegendItems(
      [categoricalFrame()],
      theme,
      ['percent'],
      fieldConfig,
      reduce('sum'),
      noopReplace
    );

    expect(items[0].getDisplayValues?.()).toEqual([expect.objectContaining({ text: '29%', title: 'Percent' })]);
    expect(items[1].getDisplayValues?.()).toEqual([expect.objectContaining({ text: '71%', title: 'Percent' })]);
  });

  it('titles both columns when Value and Percent are shown together', () => {
    const items = buildPieLegendItems(
      [categoricalFrame()],
      theme,
      ['value', 'percent'],
      fieldConfig,
      reduce('sum'),
      noopReplace
    );

    const columns = items[0].getDisplayValues?.();
    expect(columns).toHaveLength(2);
    expect(columns?.[0]).toMatchObject({ numeric: 60, title: 'Value' });
    expect(columns?.[1]).toMatchObject({ title: 'Percent' });
  });

  it('keeps a hidden field in the legend but marks it disabled, showing "-" for its percent', () => {
    const items = buildPieLegendItems(
      [categoricalFrame()],
      theme,
      ['percent'],
      hiddenConfig('q2', ['q1', 'q2']),
      reduce('sum'),
      noopReplace
    );

    expect(items.map((item) => item.label)).toEqual(['q1', 'q2']);
    expect(items.map((item) => item.disabled ?? false)).toEqual([false, true]);
    // q1 is the only visible slice, so its share is 100%; the hidden q2 shows "-".
    expect(items[0].getDisplayValues?.()).toEqual([expect.objectContaining({ text: '100%' })]);
    expect(items[1].getDisplayValues?.()).toEqual([expect.objectContaining({ text: '-' })]);
  });

  it('drops the item of a slice that an override hides from the legend; the slice stays in the total', () => {
    const items = buildPieLegendItems(
      [categoricalFrame()],
      theme,
      ['percent'],
      hideFromLegendConfig('q1'),
      reduce('sum'),
      noopReplace
    );

    const listed = listedLegendItems(items);
    expect(items).toHaveLength(2);
    expect(listed.map((item) => [item.label, item.getItemKey?.(), item.disabled])).toEqual([['q2', 'slice-1', false]]);
    expect(listed[0].getDisplayValues?.()).toEqual([expect.objectContaining({ text: '71%' })]);
  });
});

describe('legend disabled state (per-field families)', () => {
  it('marks time series items disabled when the field config hides them from the viz', () => {
    const items = buildTimeSeriesLegendItems([wideFrame()], theme, [], hiddenConfig('mem', ['cpu', 'mem']));

    expect(items.map((item) => item.label)).toEqual(['cpu', 'mem']);
    expect(items.map((item) => item.disabled ?? false)).toEqual([false, true]);
  });

  it('marks items disabled when an override with a regex matcher hides them from the viz', () => {
    const config: FieldConfigSource = {
      defaults: {},
      overrides: [
        {
          matcher: { id: 'byRegexp', options: '/^m/' },
          properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: false } }],
        },
      ],
    };
    const states = (items: VizLegendItem[]) => items.map((item) => [item.label, item.disabled]);

    expect(states(buildTimeSeriesLegendItems([wideFrame()], theme, [], config))).toEqual([
      ['cpu', false],
      ['mem', true],
    ]);
    expect(states(buildCategoryCartesianLegendItems([wideFrame()], theme, [], config))).toEqual([
      ['cpu', false],
      ['mem', true],
    ]);
  });

  it('marks radar polygons disabled when the field config hides their rows from the viz', () => {
    const items = buildRadarLegendItems([categoricalFrame()], theme, hiddenConfig('south', ['north', 'south', 'east']));

    expect(items.map((item) => item.label)).toEqual(['north', 'south', 'east']);
    expect(items.map((item) => item.disabled ?? false)).toEqual([false, true, false]);
  });
});
