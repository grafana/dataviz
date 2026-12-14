import { createTheme, FieldColorModeId, FieldType, getDisplayProcessor, toDataFrame } from '@grafana/data';
import { SortOrder } from '@grafana/schema';
import { type HierarchyData, type HierarchyNode } from 'lib/echarts/converters/hierarchy';
import { type HierarchyTreeItem } from 'lib/echarts/tooltip/types';
import { type PanelOptions } from 'types';
import { getFlameGraphSeries, getFlameGraphViewport } from './flameGraph';
import { type HierarchySeriesContext } from './hierarchy';

const theme = createTheme();

const node = (name: string, value: number | null, children?: HierarchyNode[]) => ({ name, value, children });

const profile: HierarchyData = {
  roots: [node('total', 100, [node('render', 60, [node('draw', 40)]), node('io', 30), node('idle', 0)])],
};

interface DrawnRect {
  shape: { x: number; y: number; width: number };
  style: { fill: string; opacity: number };
}

function draw({ roots }: HierarchyData, overrides: Partial<HierarchySeriesContext> = {}, viewRoot?: string) {
  const ctx = {
    theme,
    options: {},
    formatValue: (value) => ({ text: String(value) }),
    fieldConfig: { defaults: {}, overrides: [] },
    ...overrides,
  } as HierarchySeriesContext;
  const series = getFlameGraphSeries({ roots }, ctx, 1000, viewRoot);
  return (series.data as HierarchyTreeItem[]).map(({ id, name }, dataIndex) => {
    const element = series.renderItem?.({ dataIndex } as never, {} as never) as unknown as DrawnRect & {
      children?: [DrawnRect, { style: { text: string; fill: string } }];
    };
    const [{ shape, style }, label] = element.children ?? [element];
    const box = [shape.x, shape.y, shape.width].map((px) => Number(px.toFixed(3)));
    return { id, name, box, ...style, text: label?.style.text, textFill: label?.style.fill };
  });
}

const boxes = (...args: Parameters<typeof draw>) => draw(...args).map(({ name, box }) => [name, ...box]);
const idOf = (data: HierarchyData, name: string, nth = 0) => draw(data).filter((frame) => frame.name === name)[nth].id;

describe('flame graph layout', () => {
  it('gives each frame the place and the width that core gives it', () => {
    expect(boxes(profile)).toEqual([
      ['total', 0.5, 0, 999],
      ['render', 0.5, 22, 599],
      ['draw', 0.5, 44, 399],
      ['io', 600.5, 22, 299],
    ]);
  });

  it('does not draw a frame under 0.5 px or the frames below it', () => {
    const narrow = node('half px', 5, [node('under half px', 4, [node('below', 4)])]);
    const roots = [node('total', 10_000, [node('wide', 9_990, [node('ten px', 100)]), narrow])];
    expect(boxes({ roots })).toEqual([
      ['total', 0.5, 0, 999],
      ['wide', 0.5, 22, 998],
      ['ten px', 0, 44, 10],
      ['half px', 999, 22, 0.5],
    ]);
  });

  it('draws nothing for the value 0, and gives no width to null, a negative number and NaN', () => {
    expect(draw({ roots: [node('total', 0)] })).toEqual([]);
    const roots = [node('a', 50), node('null', null), node('negative', -20), node('NaN', NaN), node('b', 50)];
    expect(boxes({ roots })).toEqual([
      ['a', 0.5, 0, 499],
      ['b', 500.5, 0, 499],
    ]);
  });

  it('keeps the order of the data with the Sort option, and leaves out a root that the legend hides', () => {
    const roots = [node('small', 10), node('hidden', 50), node('large', 90)];
    const options = { sort: SortOrder.Descending } as PanelOptions;
    expect(boxes({ roots }, { options, hiddenRoots: new Set(['hidden']) })).toEqual([
      ['small', 0.5, 0, 99],
      ['large', 100.5, 0, 899],
    ]);
  });

  it('is 22 px high for each level, up to the height that a canvas can draw', () => {
    const deep = Array.from({ length: 2000 }).reduce<HierarchyNode>(
      (child) => node('call', 1, [child]),
      node('leaf', 1)
    );
    expect(getFlameGraphViewport(profile).minHeight).toBe(66);
    expect(getFlameGraphViewport({ roots: [deep] }).minHeight).toBe(16_000);
    expect(draw({ roots: [deep] })).toHaveLength(2001);
  });
});

describe('flame graph zoom', () => {
  it('fills the width with the focused frame, below its dimmed ancestors', () => {
    const id = idOf(profile, 'render');
    expect(boxes(profile, {}, id)).toEqual([
      ['total', 0.5, 0, 999],
      ['render', 0.5, 22, 999],
      ['draw', 0.5, 44, 665.667],
    ]);
    expect(draw(profile, {}, id).map(({ opacity }) => opacity)).toEqual([0.6, 1, 1]);
    expect(getFlameGraphViewport(profile, undefined, id).isZoomed).toBe(true);
  });

  it('tells two frames with one name and one parent apart', () => {
    const same = [node('same', 50, [node('first', 50)]), node('same', 50, [node('second', 50)])];
    const twins = { roots: [node('total', 100, same)] };
    expect(draw(twins, {}, idOf(twins, 'same', 1)).map(({ name }) => name)).toEqual(['total', 'same', 'second']);
  });

  it.each([
    ['is not in the data', '["gone",0]'],
    ['is the only root', '["total",0]'],
    ['has the value 0', '["total",0]["idle",0]'],
  ])('shows the full graph when the focused frame %s', (_, id) => {
    expect(boxes(profile, {}, id)).toEqual(boxes(profile));
    expect(getFlameGraphViewport(profile, undefined, id).isZoomed).toBe(false);
  });
});

describe('flame graph labels and colors', () => {
  const texts = (data: HierarchyData, displayLabels?: PanelOptions['displayLabels']) =>
    draw(data, { options: { displayLabels } as PanelOptions }).map(({ text }) => text);

  it('writes the selected label parts on one line, from a width of 20 px', () => {
    expect(texts(profile)).toEqual(['total', 'render', 'draw', 'io']);
    expect(texts(profile, ['percent', 'name', 'value'])[1]).toBe('render 60 60%');
    expect(texts(profile, [])).toEqual([undefined, undefined, undefined, undefined]);
    expect(texts({ roots: [node('a', 959), node('b', 21), node('c', 20)] })).toEqual(['a', 'b', undefined]);
  });

  it('gives a frame the color of its root with contrast text, and one color to the frames up to 10 px', () => {
    const root = (name: string) => node(name, 500, [node(`${name} wide`, 490), node(`${name} narrow`, 10)]);
    const [a, aWide, aNarrow, b, bWide, bNarrow] = draw({ roots: [root('a'), root('b')] });
    expect([aWide.fill, bWide.fill]).toEqual([a.fill, b.fill]);
    expect(aNarrow.fill).toBe(bNarrow.fill);
    expect(new Set([a.fill, b.fill, aNarrow.fill]).size).toBe(3);
    expect(aWide.textFill).toBe(theme.colors.getContrastText(a.fill));
  });

  it('colors each frame from its value with a by-value color scheme', () => {
    const config = { min: 0, max: 100, color: { mode: FieldColorModeId.ContinuousGrYlRd } };
    const [field] = toDataFrame({
      fields: [{ name: 'value', type: FieldType.number, values: [0, 100], config }],
    }).fields;
    const display = getDisplayProcessor({ field, theme });
    const fills = draw(profile, { valueFields: [{ ...field, display }] }).map(({ fill }) => fill);
    expect(fills).toEqual([100, 60, 40, 30].map((value) => display(value).color));
  });
});
