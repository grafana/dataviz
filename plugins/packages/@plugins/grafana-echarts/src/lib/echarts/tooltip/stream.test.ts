import { createTheme, type Field, FieldType, type ValueFormatter } from '@grafana/data';
import { type CallbackDataParams } from 'echarts/types/dist/shared';
import { type StreamLayer } from 'lib/echarts/converters/stream';
import { type StreamTooltipContext } from 'lib/echarts/tooltip/types';
import { buildStreamTooltipModel } from './stream';

const theme = createTheme();
const formatValue: ValueFormatter = (value) => ({ text: `${value} panel` });

/** The tooltip context, with a pointer at `time` (or no pointer when omitted). */
const ctxAt = (time?: number): StreamTooltipContext => ({
  theme,
  timeZone: 'utc',
  formatValue,
  tooltipPointerTime: time == null ? undefined : () => time,
});

/** A numeric field carrying its own unit, so per-layer formatting is observable. */
const bytesField = (): Field<number> => ({
  name: 'error',
  type: FieldType.number,
  values: [3, 4],
  config: { unit: 'bytes' },
});

const layers: StreamLayer[] = [
  {
    name: 'debug',
    color: 'red',
    hidden: false,
    points: [
      [1000, 1],
      [2000, 2],
    ],
  },
  {
    name: 'error',
    color: 'blue',
    hidden: false,
    field: bytesField(),
    points: [
      [1000, 3],
      [2000, 4],
    ],
  },
];

/**
 * An item-trigger param for the graphic of `layerIndex`. The `value` is the raw
 * triple ECharts reports at that raw index — which belongs to the first layer,
 * not the hovered one — because that is exactly the data the formatter must not
 * read. Only the keys the formatter reads are set, so the cast goes through
 * `unknown` (a real `CallbackDataParams` also carries the component identity
 * ECharts fills in).
 */
const param = (layerIndex: number, value: [number, number, string], name: string): CallbackDataParams =>
  ({ dataIndex: layerIndex, value, name, seriesIndex: 0, color: 'orange' }) as unknown as CallbackDataParams;

describe('buildStreamTooltipModel', () => {
  it("reads the hovered layer's point at the pointer, not the raw item's triple", () => {
    const model = buildStreamTooltipModel(layers, ctxAt(1000))(param(1, [2000, 2, 'debug'], 'debug'));

    // The raw triple belongs to the first layer; the hovered layer's first point is 3 B.
    expect(model.rows).toHaveLength(1);
    expect(model.rows[0]).toMatchObject({ label: 'error', value: '3 B', color: 'blue' });
  });

  it('uses the point nearest the pointer time', () => {
    const model = buildStreamTooltipModel(layers, ctxAt(2000))(param(1, [2000, 2, 'debug'], 'debug'));

    expect(model.rows[0].value).toBe('4 B');
    expect(model.header.value).toContain('1970-01-01 00:00:02');
  });

  it('puts the formatted time in the header', () => {
    const model = buildStreamTooltipModel(layers, ctxAt(1000))(param(0, [1000, 1, 'debug'], 'debug'));

    expect(model.header.label).toBe('');
    expect(model.header.value).toContain('1970-01-01');
  });

  it("resolves the hovered layer's source field and row for the footer", () => {
    const model = buildStreamTooltipModel(layers, ctxAt(2000))(param(1, [2000, 2, 'debug'], 'debug'));

    expect(model.source).toEqual({ field: expect.objectContaining({ name: 'error' }), rowIndex: 1 });
  });

  it('renders no footer for a layer with no source field (the labels path)', () => {
    const model = buildStreamTooltipModel(layers, ctxAt(1000))(param(0, [1000, 1, 'debug'], 'debug'));

    expect(model.source).toBeUndefined();
  });

  it('falls back to the raw triple time when there is no pointer', () => {
    // The raw triple at layer index 1 is the first layer's second point, at 2000.
    const model = buildStreamTooltipModel(layers, ctxAt())(param(1, [2000, 2, 'debug'], 'debug'));

    expect(model.rows[0].label).toBe('error');
    expect(model.rows[0].value).toBe('4 B');
  });

  it('gives an empty model for a layer with hideFromTooltip, so no tooltip shows', () => {
    const hidden = layers.map((layer) => ({ ...layer, hideFromTooltip: layer.name === 'error' }));
    const build = buildStreamTooltipModel(hidden, ctxAt(2000));

    // ECharts gives the index of the hovered layer as `dataIndex`: 1 is the `error` layer.
    expect(build(param(1, [2000, 2, 'debug'], 'debug'))).toEqual({ header: { label: '', value: '' }, rows: [] });
    expect(build(param(0, [1000, 1, 'debug'], 'debug')).rows).toHaveLength(1);
  });

  it('reads the first param of an array (axis-trigger shape)', () => {
    const model = buildStreamTooltipModel(layers, ctxAt(1000))([param(0, [1000, 1, 'debug'], 'debug')]);

    expect(model.rows[0].label).toBe('debug');
  });
});
