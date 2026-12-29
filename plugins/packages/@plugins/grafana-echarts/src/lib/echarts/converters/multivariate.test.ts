import {
  createTheme,
  FieldColorModeId,
  type FieldConfig,
  type FieldConfigSource,
  FieldType,
  ThresholdsMode,
  toDataFrame,
} from '@grafana/data';
import { frameToMultivariate, seriesToWideFrame } from 'lib/echarts/converters/multivariate';
import { applyTestFieldConfig } from 'test/fieldConfig';

const theme = createTheme();

/**
 * A merged Prometheus table: `cluster` comes first (labels are sorted) and has one value on every row,
 * so only all string fields together name a row.
 */
const mergedFrame = () =>
  toDataFrame({
    fields: [
      { name: 'Time', type: FieldType.time, values: [1, 1, 1] },
      { name: 'cluster', type: FieldType.string, values: ['prod', 'prod', 'prod'] },
      { name: 'instance', type: FieldType.string, values: ['a', 'b', 'c'] },
      { name: 'Value #A', type: FieldType.number, values: [1, 2, 3] },
      { name: 'Value #B', type: FieldType.number, values: [4, 5, 6] },
      { name: 'Value #C', type: FieldType.number, values: [7, 8, 9] },
    ],
  });

const names = (fieldConfig?: FieldConfigSource) =>
  frameToMultivariate([mergedFrame()], theme, fieldConfig)!.items.map((item) => item.name);

describe('frameToMultivariate row names', () => {
  it('joins the values of all string fields, so each row has its own name', () => {
    expect(names()).toEqual(['prod a', 'prod b', 'prod c']);
  });

  it('skips an empty string value', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'cluster', type: FieldType.string, values: ['', 'prod'] },
        { name: 'instance', type: FieldType.string, values: ['a', 'b'] },
        { name: 'cpu', type: FieldType.number, values: [1, 2] },
      ],
    });

    expect(frameToMultivariate([frame], theme, undefined)!.items.map((item) => item.name)).toEqual(['a', 'prod b']);
  });

  it('uses the row index when no string field has a value', () => {
    const frame = toDataFrame({ fields: [{ name: 'cpu', type: FieldType.number, values: [1, 2] }] });

    expect(frameToMultivariate([frame], theme, undefined)!.items.map((item) => item.name)).toEqual(['0', '1']);
  });

  // The name is the key of the legend toggle and of a `byName` color override.
  it('hides and colors one row only, by its joined name', () => {
    const fieldConfig: FieldConfigSource = {
      defaults: {},
      overrides: [
        {
          matcher: { id: 'byName', options: 'prod b' },
          properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: false } }],
        },
        {
          matcher: { id: 'byName', options: 'prod c' },
          properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: 'red' } }],
        },
      ],
    };

    const { items } = frameToMultivariate([mergedFrame()], theme, fieldConfig)!;

    expect(items.map((item) => item.hidden)).toEqual([false, true, false]);
    expect(items[2].color).toBe(theme.visualization.getColorByName('red'));
    expect(items[0].color).not.toBe(items[2].color);
  });
});

describe('frameToMultivariate color by value', () => {
  const thresholds = {
    mode: ThresholdsMode.Absolute,
    steps: [
      { value: -Infinity, color: 'green' },
      { value: 50, color: 'red' },
    ],
  };
  // `load` has the color config. `cpu` is the first axis, and has none.
  const frame = (color: FieldConfig['color']) =>
    toDataFrame({
      fields: [
        { name: 'host', type: FieldType.string, values: ['a', 'b', 'c'] },
        { name: 'cpu', type: FieldType.number, values: [1, 2, 3] },
        { name: 'load', type: FieldType.number, values: [10, 55, 100], config: { color, thresholds } },
      ],
    });
  const colors = (color: FieldConfig['color'], colorByField?: string, fieldConfig?: FieldConfigSource) =>
    frameToMultivariate([frame(color)], theme, fieldConfig, colorByField)!.items.map((item) => item.color);
  const named = (name: string) => theme.visualization.getColorByName(name);
  const palette = colors({ mode: FieldColorModeId.PaletteClassic }, 'load');

  it('gives each row the threshold color of its value on the Color by field', () => {
    expect(colors({ mode: FieldColorModeId.Thresholds }, 'load')).toEqual([named('green'), named('red'), named('red')]);
  });

  it('gives each row the color of a continuous scheme for its value on the Color by field', () => {
    const [low, middle, high] = colors({ mode: FieldColorModeId.ContinuousGrYlRd }, 'load');
    expect(new Set([low, middle, high]).size).toBe(3);
    expect([low, middle, high]).not.toEqual(palette);
  });

  it('keeps the fixed color of a byName override on the name of a row', () => {
    const fieldConfig: FieldConfigSource = {
      defaults: {},
      overrides: [
        {
          matcher: { id: 'byName', options: 'b' },
          properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: 'blue' } }],
        },
      ],
    };
    expect(colors({ mode: FieldColorModeId.Thresholds }, 'load', fieldConfig)).toEqual([
      named('green'),
      named('blue'),
      named('red'),
    ]);
  });

  it('keeps the palette colors when the scheme of the Color by field does not color by value', () => {
    expect(palette).toEqual(frameToMultivariate([frame(undefined)], theme, undefined)!.items.map((item) => item.color));
  });

  it('uses the first number field when Color by is not set', () => {
    // The scheme is on `cpu`, the first axis: 10 is green, 55 and 100 are red.
    const first = toDataFrame({
      fields: [
        { name: 'host', type: FieldType.string, values: ['a', 'b', 'c'] },
        {
          name: 'cpu',
          type: FieldType.number,
          values: [10, 55, 100],
          config: { color: { mode: FieldColorModeId.Thresholds }, thresholds },
        },
        { name: 'load', type: FieldType.number, values: [1, 2, 3] },
      ],
    });
    expect(frameToMultivariate([first], theme, undefined)!.items.map((item) => item.color)).toEqual([
      named('green'),
      named('red'),
      named('red'),
    ]);
  });

  it('keeps the palette colors when Color by names no axis', () => {
    // `cpu`, the first axis, has no by-value scheme in `frame`, so give it one: the fallback must not read it.
    const source = frame({ mode: FieldColorModeId.Thresholds });
    source.fields[1].config = { color: { mode: FieldColorModeId.Thresholds }, thresholds };
    expect(frameToMultivariate([source], theme, undefined, 'renamed')!.items.map((item) => item.color)).toEqual(
      palette
    );
  });

  it('matches Color by to a display name before a field name', () => {
    const source = frame({ mode: FieldColorModeId.Thresholds });
    const [, first, second] = source.fields;
    first.name = 'Latency';
    first.config = { displayName: 'Duration' };
    second.name = 'p99';
    second.config = { ...second.config, displayName: 'Latency' };
    const colorBy = (name: string) =>
      frameToMultivariate([source], theme, undefined, name)!.items.map((item) => item.color);

    const byValue = [named('green'), named('red'), named('red')];
    expect(colorBy('Latency')).toEqual(byValue);
    // No display name is `p99`, so the field name matches.
    expect(colorBy('p99')).toEqual(byValue);
  });

  // Grafana gives each field the range of all the number fields when Min and Max are not set. On that range,
  // the three `load` values of a continuous scheme are one color.
  it('takes the range of a continuous scheme from the Color by field alone', () => {
    const [source] = applyTestFieldConfig([
      toDataFrame({
        fields: [
          { name: 'host', type: FieldType.string, values: ['a', 'b', 'c'] },
          {
            name: 'load',
            type: FieldType.number,
            values: [50, 70, 90],
            config: { color: { mode: FieldColorModeId.ContinuousGrYlRd } },
          },
          { name: 'price', type: FieldType.number, values: [1000, 50000, 100000] },
        ],
      }),
    ]);
    const colorsOfLoad = frameToMultivariate([source], theme, undefined, 'load')!.items.map((item) => item.color);
    expect(new Set(colorsOfLoad).size).toBe(3);
  });
});

// Prometheus instant queries with Format: Time series: one frame for each series, labels on the number field.
describe('frameToMultivariate series shape', () => {
  const seriesFrame = (refId: string, service: string, value: number) =>
    toDataFrame({
      refId,
      fields: [
        { name: 'Time', type: FieldType.time, values: [1] },
        { name: 'Value', type: FieldType.number, values: [value], labels: { job: 'app', service } },
      ],
    });

  it('reads one axis for each query and one item for each label set', () => {
    const model = frameToMultivariate(
      [
        seriesFrame('CPU', 'api', 1),
        seriesFrame('CPU', 'web', 2),
        seriesFrame('Memory', 'api', 3),
        seriesFrame('Memory', 'web', 4),
        seriesFrame('Errors', 'web', 6),
      ],
      theme,
      undefined
    )!;

    expect(model.axes.map((axis) => axis.name)).toEqual(['CPU', 'Memory', 'Errors']);
    // `job` is the same on all series, so only `service` names an item. `api` has no Errors series.
    expect(model.items.map(({ name, values }) => ({ name, values }))).toEqual([
      { name: 'api', values: [1, 3, null] },
      { name: 'web', values: [2, 4, 6] },
    ]);
  });

  it('reads one axis for each metric name of a numeric wide frame', () => {
    const wide = toDataFrame({
      refId: 'A',
      fields: ['cpu', 'mem'].flatMap((name, metric) =>
        ['api', 'web'].map((service, row) => ({
          name,
          type: FieldType.number,
          values: [metric * 2 + row],
          labels: { service },
        }))
      ),
    });
    const model = frameToMultivariate([wide], theme, undefined)!;

    expect(model.axes.map((axis) => axis.name)).toEqual(['cpu', 'mem']);
    expect(model.items.map(({ name, values }) => ({ name, values }))).toEqual([
      { name: 'api', values: [0, 2] },
      { name: 'web', values: [1, 3] },
    ]);
  });

  it('gives each item the data links of its own series', () => {
    const frames = [seriesFrame('A', 'api', 1), seriesFrame('A', 'web', 2)];
    frames.forEach((frame, index) => {
      frame.fields[1].getLinks = ({ valueRowIndex }) => [
        { href: `/${index}/${valueRowIndex}`, title: '', target: '_self', origin: frame.fields[1] },
      ];
    });
    const [axis] = frameToMultivariate(frames, theme, undefined)!.axes;

    expect(axis.field.getLinks!({ valueRowIndex: 1 })[0].href).toBe('/1/0');
  });

  // The tooltip reads the links of a row from the first axis, where `web` has no series.
  it('gives an item with no series on an axis the data links of its first series', () => {
    const frames = [seriesFrame('A', 'api', 1), seriesFrame('B', 'api', 2), seriesFrame('B', 'web', 3)];
    frames[2].fields[1].getLinks = () => [{ href: '/web', title: '', target: '_self', origin: frames[2].fields[1] }];
    const [axis] = frameToMultivariate(frames, theme, undefined)!.axes;

    expect(axis.field.getLinks!({ valueRowIndex: 1 })[0].href).toBe('/web');
  });

  // One frame with one row is also the output of the Reduce transformation: each field is one axis.
  const oneRow = (fields: Array<{ name: string; service?: string }>) =>
    toDataFrame({
      refId: 'A',
      fields: fields.map(({ name, service }, index) => ({
        name,
        type: FieldType.number,
        values: [index],
        ...(service ? { labels: { service } } : {}),
      })),
    });

  it('keeps one axis for each field when one frame has one metric name', () => {
    const frame = oneRow(['api', 'web', 'db', 'cache'].map((service) => ({ name: 'Value', service })));
    const model = frameToMultivariate([frame], theme, undefined)!;

    expect(model.axes.map((axis) => axis.name)).toEqual(['api', 'web', 'db', 'cache']);
    expect(model.items.map((item) => item.values)).toEqual([[0, 1, 2, 3]]);
  });

  it('keeps one axis for each field when one frame has no labels', () => {
    const frame = oneRow([{ name: 'value' }, { name: 'value' }, { name: 'value' }]);
    const model = frameToMultivariate([frame], theme, undefined)!;

    expect(model.axes).toHaveLength(3);
    expect(model.items.map((item) => item.values)).toEqual([[0, 1, 2]]);
  });

  it('keeps one axis for each field when no label set of one frame has a value on two axes', () => {
    const frame = toDataFrame({
      refId: 'A',
      fields: [
        { name: 'cpu', type: FieldType.number, values: [1], labels: { host: 'a' } },
        { name: 'mem', type: FieldType.number, values: [2], labels: { host: 'b' } },
        { name: 'err', type: FieldType.number, values: [3], labels: { host: 'c' } },
      ],
    });

    expect(frameToMultivariate([frame], theme, undefined)!.items.map((item) => item.values)).toEqual([[1, 2, 3]]);
  });

  // A frame with no rows has no series, so it adds no axis and no item.
  it('ignores a frame with no rows', () => {
    const empty = toDataFrame({ refId: 'D', fields: [{ name: 'Value', type: FieldType.number, values: [] }] });
    const model = frameToMultivariate(
      [seriesFrame('A', 'api', 1), seriesFrame('B', 'api', 2), seriesFrame('C', 'api', 3), empty],
      theme,
      undefined
    )!;

    expect(model.axes.map((axis) => axis.name)).toEqual(['A', 'B', 'C']);
    expect(model.items.map((item) => item.values)).toEqual([[1, 2, 3]]);
  });

  // Sparse data: each series has its own metric name and label set, so the wide frame is axes x items cells.
  it('does not build the wide frame when it has too many cells', () => {
    const sparse = Array.from({ length: 3000 }, (_, index) =>
      toDataFrame({
        refId: 'A',
        fields: [
          {
            name: 'Value',
            type: FieldType.number,
            values: [index],
            labels: { __name__: `metric_${index}`, service: `s${index}` },
          },
        ],
      })
    );

    expect(seriesToWideFrame(sparse)).toBe('too-large');
    expect(frameToMultivariate(sparse, theme, undefined)).toBeNull();
  });

  it('does not read frames as the series shape when two series have the same axis and labels', () => {
    expect(
      seriesToWideFrame([seriesFrame('A', 'api', 1), seriesFrame('A', 'api', 2), seriesFrame('B', 'api', 3)])
    ).toBe(undefined);
  });
});
