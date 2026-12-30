import {
  createTheme,
  type Field,
  FieldColorModeId,
  type FieldConfigSource,
  FieldType,
  getDisplayProcessor,
  getFieldColorMode,
  toDataFrame,
} from '@grafana/data';
import {
  LegendDisplayMode,
  SortOrder,
  TooltipDisplayMode,
  type VizLegendOptions,
  type VizTooltipOptions,
} from '@grafana/schema';
import { type HierarchyData, type HierarchyNode } from 'lib/echarts/converters/hierarchy';
import { getPaletteColorByIndex } from 'lib/echarts/style';
import { type TooltipModel, type TooltipSink } from 'lib/echarts/tooltip/types';
import type { PanelOptions } from 'types';
import { getSunburstSeries, getTreemapSeries, type HierarchySeriesContext } from './hierarchy';

const theme = createTheme();

const noOverrides: FieldConfigSource = { defaults: {}, overrides: [] };

// Minimal PanelOptions for the hierarchy series builders: they read
// `tooltip.mode` and
// `zLevel.series`. Mirrors the option shapes built in test/panel.tsx.
const panelOptions = (mode: TooltipDisplayMode): PanelOptions => ({
  legend: {
    showLegend: true,
    isVisible: true,
    displayMode: LegendDisplayMode.List,
    placement: 'bottom',
    calcs: [],
  } as VizLegendOptions,
  tooltip: { mode } as VizTooltipOptions,
});

const ctx = (
  fieldConfig: FieldConfigSource,
  tooltipMode: TooltipDisplayMode = TooltipDisplayMode.Single,
  valueField?: Field,
  tooltipSink?: TooltipSink
): HierarchySeriesContext =>
  ({
    theme,
    options: panelOptions(tooltipMode),
    formatValue: (value) => ({ text: String(value) }),
    fieldConfig,
    valueFields: valueField && [valueField],
    tooltipSink,
  }) as HierarchySeriesContext;

// A numeric field carrying a by-value (continuous) Color scheme, with a display
// processor bound so `display(value).color` resolves along the gradient.
const byValueField = (): Field => {
  const [field] = toDataFrame({
    fields: [
      {
        name: 'value',
        type: FieldType.number,
        values: [100, 60, 30],
        config: { min: 0, max: 100, color: { mode: FieldColorModeId.ContinuousGrYlRd } },
      },
    ],
  }).fields;
  return { ...field, display: getDisplayProcessor({ field, theme }) };
};

/** A plain numeric value field, the source the tooltip footer resolves against. */
const valueField = (): Field =>
  toDataFrame({ fields: [{ name: 'value', type: FieldType.number, values: [43, 10] }] }).fields[0];

// Build a hierarchy series with a capturing tooltip sink, invoke its emitting
// `tooltip.formatter` with a test param, and return the emitted TooltipModel.
// ECharts types the series `tooltip.formatter` as a wide union; the hierarchy
// formatter only reads `.name`/`.color`/`.data`, so the param passes straight
// through.
function captureTooltip(
  build: (sink: TooltipSink) => { tooltip?: { formatter?: unknown } },
  param: unknown
): TooltipModel {
  let captured: TooltipModel | undefined;
  const series = build((model) => {
    captured = model;
  });
  const formatter = series.tooltip?.formatter;
  if (typeof formatter !== 'function') {
    throw new Error('expected a tooltip formatter function');
  }
  (formatter as (p: unknown) => unknown)(param);
  if (captured == null) {
    throw new Error('tooltip formatter did not emit a model');
  }
  return captured;
}

// Flatten a model to a searchable string (header + each row's label/value).
const tooltipText = (model: TooltipModel) =>
  [model.header?.label, model.header?.value, ...model.rows.flatMap((row) => [row.label, row.value])].join(' ');

// total > render (a deeper child) and an io sibling, so we can assert both the
// top-level coloring and that deeper nodes stay uncolored.
const data: HierarchyData = {
  roots: [
    { name: 'total', value: 100, self: 10, children: [{ name: 'render', value: 60 }] },
    { name: 'io', value: 30 },
  ],
};

const fixedColorOverride = (name: string, color: string): FieldConfigSource => ({
  defaults: {},
  overrides: [
    {
      matcher: { id: 'byName', options: name },
      properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: color } }],
    },
  ],
});

interface PlainNode {
  name: string;
  value?: number;
  self?: number;
  itemStyle?: { color?: string };
  label?: { color?: string };
  children?: PlainNode[];
}

// Serialize the ECharts series data to plain objects so the tests can read our
// fields (name/itemStyle/children) without wrestling ECharts' data item types.
function nodesOf(series: { data?: unknown }): PlainNode[] {
  return JSON.parse(JSON.stringify(series.data ?? [])) as PlainNode[];
}

describe('getTreemapSeries top-level colors', () => {
  it('colors top-level nodes from the classic palette by position when no override is set', () => {
    const nodes = nodesOf(getTreemapSeries(data, ctx(noOverrides)));

    expect(nodes.find((node) => node.name === 'total')?.itemStyle?.color).toBe(getPaletteColorByIndex(0, theme));
    expect(nodes.find((node) => node.name === 'io')?.itemStyle?.color).toBe(getPaletteColorByIndex(1, theme));
  });

  it('applies a fixed-color override to the matching top-level node, keeping siblings on the palette', () => {
    const nodes = nodesOf(getTreemapSeries(data, ctx(fixedColorOverride('total', '#123456'))));

    expect(nodes.find((node) => node.name === 'total')?.itemStyle?.color).toBe('#123456');
    // The non-overridden sibling keeps its palette color, keyed by original position.
    expect(nodes.find((node) => node.name === 'io')?.itemStyle?.color).toBe(getPaletteColorByIndex(1, theme));
  });

  it('does not color deeper nodes (they inherit ECharts derived shades)', () => {
    const nodes = nodesOf(getTreemapSeries(data, ctx(noOverrides)));

    const total = nodes.find((node) => node.name === 'total');
    expect(total?.children?.[0].name).toBe('render');
    expect(total?.children?.[0].itemStyle).toBeUndefined();
  });
});

describe('getTreemapSeries for a deep tree (#1152)', () => {
  it('draws the first 1,000 levels, with their values', () => {
    let node: HierarchyNode = { name: 'level 2500', value: 2500 };
    for (let level = 2499; level > 0; level--) {
      node = { name: `level ${level}`, value: level, children: [node] };
    }
    const items = nodesOf(getTreemapSeries({ roots: [node] }, ctx(noOverrides)));
    for (const item of items) {
      items.push(...(item.children ?? []));
    }

    expect(items).toHaveLength(1000);
    expect(items[999]).toMatchObject({ name: 'level 1000', value: 1000 });
  });
});

describe('getTreemapSeries by-value color scheme', () => {
  it('colors every node from its value (not the classic palette) when the field is by-value', () => {
    const nodes = nodesOf(getTreemapSeries(data, ctx(noOverrides, TooltipDisplayMode.Single, byValueField())));

    const total = nodes.find((node) => node.name === 'total');
    const io = nodes.find((node) => node.name === 'io');
    const render = total?.children?.[0];

    // The configured scheme applies instead of the classic palette ...
    expect(total?.itemStyle?.color).not.toBe(getPaletteColorByIndex(0, theme));
    // ... deeper nodes are colored too (unlike the classic default) ...
    expect(render?.name).toBe('render');
    expect(render?.itemStyle?.color).toBeDefined();
    // ... and different values map to different colors.
    expect(total?.itemStyle?.color).not.toBe(io?.itemStyle?.color);
  });

  it('lets a fixed-color override win over the by-value scheme', () => {
    const nodes = nodesOf(
      getTreemapSeries(data, ctx(fixedColorOverride('total', '#123456'), TooltipDisplayMode.Single, byValueField()))
    );

    expect(nodes.find((node) => node.name === 'total')?.itemStyle?.color).toBe('#123456');
  });
});

// A value field with the given color mode and fixed color.
const modeField = (mode: FieldColorModeId, fixedColor?: string): Field =>
  toDataFrame({
    fields: [{ name: 'value', type: FieldType.number, values: [100, 30], config: { color: { mode, fixedColor } } }],
  }).fields[0];

const topColors = (field: Field, fieldConfig = noOverrides) => {
  const nodes = nodesOf(getTreemapSeries(data, ctx(fieldConfig, TooltipDisplayMode.Single, field)));
  return nodes.map((node) => node.itemStyle?.color);
};

describe('getTreemapSeries by-series color schemes', () => {
  it('Single color: colors each top-level node with the fixed color', () => {
    const red = theme.visualization.getColorByName('dark-red');
    expect(topColors(modeField(FieldColorModeId.Fixed, 'dark-red'))).toEqual([red, red]);
  });

  it('Gradient: colors each top-level node with the fixed color, as the core calculator does', () => {
    const blue = theme.visualization.getColorByName('blue');
    expect(topColors(modeField(FieldColorModeId.Gradient, 'blue'))).toEqual([blue, blue]);
  });

  it('Shades: gives each top-level node a different shade of the fixed color', () => {
    const [total, io] = topColors(modeField(FieldColorModeId.Shades, 'green'));
    expect(total).toBe(theme.visualization.getColorByName('green'));
    expect(io).toBeDefined();
    expect(io).not.toBe(total);
  });

  it('Color blind safe: colors top-level nodes from the color blind palette by position', () => {
    const colors = getFieldColorMode(FieldColorModeId.PaletteColorblind).getColors!(theme);
    expect(topColors(modeField(FieldColorModeId.PaletteColorblind))).toEqual([colors[0], colors[1]]);
  });

  it('Classic palette (by name): colors a node from its name, not its position', () => {
    const field = modeField(FieldColorModeId.PaletteClassicByName);
    const [total] = topColors(field);
    // Swap the roots: the name keeps its color.
    const swapped = nodesOf(
      getTreemapSeries({ roots: [...data.roots].reverse() }, ctx(noOverrides, TooltipDisplayMode.Single, field))
    );
    expect(swapped.find((node) => node.name === 'total')?.itemStyle?.color).toBe(total);
  });

  it('leaves deeper nodes uncolored so they inherit the root color', () => {
    const nodes = nodesOf(
      getTreemapSeries(data, ctx(noOverrides, TooltipDisplayMode.Single, modeField(FieldColorModeId.Fixed, 'red')))
    );
    expect(nodes[0].children?.[0].itemStyle).toBeUndefined();
  });

  it('resolves a named override color to CSS', () => {
    const [total] = topColors(modeField(FieldColorModeId.PaletteClassic), fixedColorOverride('total', 'dark-red'));
    expect(total).toBe(theme.visualization.getColorByName('dark-red'));
  });
});

describe('getTreemapSeries label contrast', () => {
  it('gives each colored node the theme contrast text for its tile color', () => {
    const [total, io] = nodesOf(getTreemapSeries(data, ctx(fixedColorOverride('io', '#fade2a'))));

    expect(total.label?.color).toBe(theme.colors.getContrastText(getPaletteColorByIndex(0, theme)));
    expect(io.label?.color).toBe(theme.colors.getContrastText('#fade2a'));
  });

  it('colors deeper inherited-color labels from their parent color without setting itemStyle', () => {
    const [total] = nodesOf(
      getTreemapSeries(data, ctx(noOverrides, TooltipDisplayMode.Single, modeField(FieldColorModeId.Fixed, '#fade2a')))
    );
    const render = total.children?.[0];

    expect(render?.itemStyle).toBeUndefined();
    expect(render?.label?.color).toBe(theme.colors.getContrastText('#fade2a'));
  });

  it('colors every label from its node with a by-value scheme', () => {
    const [total] = nodesOf(getTreemapSeries(data, ctx(noOverrides, TooltipDisplayMode.Single, byValueField())));
    const render = total.children?.[0];

    expect(render?.label?.color).toBe(theme.colors.getContrastText(render?.itemStyle?.color ?? ''));
  });

  it('keeps the theme primary text color when a tile fill is not a color', () => {
    const [total, io] = nodesOf(getTreemapSeries(data, ctx(fixedColorOverride('total', 'not-a-color'))));

    expect(total.label?.color).toBe(theme.colors.text.primary);
    expect(io.label?.color).toBe(theme.colors.getContrastText(getPaletteColorByIndex(1, theme)));
  });
});

describe('getSunburstSeries top-level colors', () => {
  it('applies a fixed-color override to the matching top-level node', () => {
    const nodes = nodesOf(getSunburstSeries(data, ctx(fixedColorOverride('io', '#abcdef'))));

    expect(nodes.find((node) => node.name === 'io')?.itemStyle?.color).toBe('#abcdef');
    expect(nodes.find((node) => node.name === 'total')?.itemStyle?.color).toBe(getPaletteColorByIndex(0, theme));
  });
});

describe('getSunburstSeries theme colors', () => {
  it.each(['dark', 'light'] as const)('draws the arc borders in the %s panel background', (mode) => {
    const modeTheme = createTheme({ colors: { mode } });
    const series = getSunburstSeries(data, { ...ctx(noOverrides), theme: modeTheme });

    expect(series.itemStyle?.borderColor).toBe(modeTheme.colors.background.primary);
  });

  it('gives each colored node the theme contrast text for its arc color', () => {
    const [total, io] = nodesOf(getSunburstSeries(data, ctx(fixedColorOverride('io', '#fade2a'))));

    expect(total.label?.color).toBe(theme.colors.getContrastText(getPaletteColorByIndex(0, theme)));
    expect(io.label?.color).toBe(theme.colors.getContrastText('#fade2a'));
  });

  it('colors every label from its node with a by-value scheme', () => {
    const [total] = nodesOf(getSunburstSeries(data, ctx(noOverrides, TooltipDisplayMode.Single, byValueField())));
    const render = total.children?.[0];

    expect(render?.label?.color).toBe(theme.colors.getContrastText(render?.itemStyle?.color ?? ''));
  });

  it('gives each deeper ring the color of its parent, with a contrast label', () => {
    const deep: HierarchyData = {
      roots: [
        {
          name: 'total',
          value: 100,
          children: [{ name: 'render', value: 60, children: [{ name: 'draw', value: 40 }] }],
        },
      ],
    };
    const [total] = nodesOf(getSunburstSeries(deep, ctx(noOverrides)));
    const render = total.children?.[0];
    const draw = render?.children?.[0];
    const totalColor = getPaletteColorByIndex(0, theme);

    expect(render?.itemStyle?.color).toBe(totalColor);
    expect(render?.label?.color).toBe(theme.colors.getContrastText(totalColor));
    expect(draw?.itemStyle?.color).toBe(totalColor);
    expect(draw?.label?.color).toBe(theme.colors.getContrastText(totalColor));
  });

  it('keeps the top-level color on the outer ring of a deep tree', () => {
    const deepNode = (depth: number): HierarchyData['roots'][number] => ({
      name: `level-${depth}`,
      value: depth + 1,
      ...(depth > 0 ? { children: [deepNode(depth - 1)] } : {}),
    });
    const deep: HierarchyData = { roots: [deepNode(11)] };
    const totalColor = getPaletteColorByIndex(0, theme);
    const [total] = nodesOf(getSunburstSeries(deep, ctx(noOverrides)));

    let outer = total;
    for (let depth = 0; depth < 11; depth++) {
      outer = outer.children![0];
    }

    expect(total.itemStyle?.color).toBe(totalColor);
    expect(outer.itemStyle?.color).toBe(totalColor);
    expect(outer.label?.color).toBe(theme.colors.getContrastText(totalColor));
  });

  it('keeps the parent color and the theme text color for a fill that is not a color', () => {
    const [total, io] = nodesOf(getSunburstSeries(data, ctx(fixedColorOverride('total', 'not-a-color'))));

    expect(total.label?.color).toBe(theme.colors.text.primary);
    expect(total.children?.[0].itemStyle?.color).toBe('not-a-color');
    expect(io.label?.color).toBe(theme.colors.getContrastText(getPaletteColorByIndex(1, theme)));
  });
});

describe('hierarchy tooltip footer source', () => {
  const rowData: HierarchyData = {
    roots: [
      { name: 'Sales', value: 43, sourceRowIndex: 0 },
      { name: 'Admin', value: 10, sourceRowIndex: 1 },
    ],
  };

  it('resolves each node against the row it was built from', () => {
    // Data links are field-level config in Grafana, so *which* links a node
    // shows is a property of the value field. What is per-node is the row they
    // resolve against, which drives link interpolation — so two nodes must not
    // collapse onto row 0.
    const field = valueField();
    const capture = (name: string, sourceRowIndex: number) =>
      captureTooltip((sink) => getTreemapSeries(rowData, ctx(noOverrides, TooltipDisplayMode.Single, field, sink)), {
        name,
        data: { name, value: 1, sourceRowIndex },
      });

    expect(capture('Sales', 0).source).toEqual({ field, rowIndex: 0 });
    expect(capture('Admin', 1).source).toEqual({ field, rowIndex: 1 });
  });

  it('resolves a node of a later frame against the value field of that frame', () => {
    const [first, second] = [valueField(), valueField()];
    const model = captureTooltip(
      (sink) =>
        getTreemapSeries(rowData, {
          ...ctx(noOverrides, TooltipDisplayMode.Single, first, sink),
          valueFields: [first, second],
        }),
      { name: 'IT', data: { name: 'IT', value: 1, sourceRowIndex: 0, sourceFieldIndex: 1 } }
    );

    expect(model.source?.field).toBe(second);
  });

  it('omits the source for a node with no backing row', () => {
    // Aggregated flame-graph parents have no single row to resolve against.
    const model = captureTooltip(
      (sink) => getTreemapSeries(rowData, ctx(noOverrides, TooltipDisplayMode.Single, valueField(), sink)),
      { name: 'total', data: { name: 'total', value: 100 } }
    );

    expect(model.source).toBeUndefined();
  });

  it('omits the source when the hierarchy has no value field', () => {
    const model = captureTooltip(
      (sink) => getTreemapSeries(rowData, ctx(noOverrides, TooltipDisplayMode.Single, undefined, sink)),
      { name: 'Sales', data: { name: 'Sales', value: 43, sourceRowIndex: 0 } }
    );

    expect(model.source).toBeUndefined();
  });
});

describe('hierarchy tooltip modes', () => {
  it('Single: shows the hovered node name, its value, and self', () => {
    const model = captureTooltip(
      (sink) => getTreemapSeries(data, ctx(noOverrides, TooltipDisplayMode.Single, undefined, sink)),
      {
        name: 'total',
        color: '#abcdef',
        data: { name: 'total', value: 100, self: 10 },
      }
    );

    const text = tooltipText(model);
    expect(model.header).toEqual({ label: 'total', value: '' });
    expect(text).toContain('Value');
    expect(text).toContain('100');
    expect(text).toContain('Self');
    expect(text).toContain('10');
  });

  it('shows the share of the total and of the parent', () => {
    const series = getTreemapSeries(
      data,
      ctx(noOverrides, TooltipDisplayMode.Single, undefined, () => {})
    );
    // The series data gives each child the value of its parent.
    const render = series.data?.[0]?.children?.[0];
    const model = captureTooltip(
      (sink) => getTreemapSeries(data, ctx(noOverrides, TooltipDisplayMode.Single, undefined, sink)),
      { name: 'render', data: render }
    );

    // The total is 130 (total 100 + io 30): 60 / 130 and 60 / 100.
    expect(model.rows.slice(1)).toEqual([
      { label: 'Of total', value: '46%' },
      { label: 'Of parent', value: '60%' },
    ]);
  });

  // TODO: unskip once `buildHierarchyTooltipModel` implements "All" (Multi) mode.
  // The formatter currently ignores `ctx.options.tooltip.mode` and only renders
  // the hovered node; these assert the intended behavior of listing every
  // top-level node (see the doc comment on `buildHierarchyTooltipModel`).
  it.skip('All: lists every top-level node with its value, regardless of the hovered node', () => {
    // Hover a deep node; "All" mode still summarizes the top-level nodes.
    const model = captureTooltip(
      (sink) => getTreemapSeries(data, ctx(noOverrides, TooltipDisplayMode.Multi, undefined, sink)),
      { name: 'render', data: { name: 'render', value: 60 } }
    );

    const text = tooltipText(model);
    expect(text).toContain('total');
    expect(text).toContain('100');
    expect(text).toContain('io');
    expect(text).toContain('30');
  });

  // TODO: unskip once `buildHierarchyTooltipModel` implements "All" (Multi) mode (see above).
  it.skip('All: sunburst also lists every top-level node', () => {
    const model = captureTooltip(
      (sink) => getSunburstSeries(data, ctx(noOverrides, TooltipDisplayMode.Multi, undefined, sink)),
      {}
    );

    const text = tooltipText(model);
    expect(text).toContain('total');
    expect(text).toContain('io');
  });
});

describe('hierarchy ECharts options', () => {
  const withOptions = (options: Partial<PanelOptions>): HierarchySeriesContext => {
    const base = ctx(noOverrides, TooltipDisplayMode.Single);
    return { ...base, options: { ...base.options, ...options } };
  };
  // The text that a label formatter gives for the node `render` (60 of a total of 130).
  const labelText = (label: unknown): string | undefined => {
    const formatter = label != null && typeof label === 'object' && 'formatter' in label ? label.formatter : undefined;
    return typeof formatter === 'function' ? String(formatter({ name: 'render', value: 60 })) : undefined;
  };

  it('Labels: the name alone sets no label, as the ECharts default', () => {
    expect(getTreemapSeries(data, withOptions({}))).not.toHaveProperty('label');
    expect(getSunburstSeries(data, withOptions({ displayLabels: ['name'] }))).not.toHaveProperty('label');
  });

  it('Labels: shows the name, the value and the share of the total', () => {
    const options = withOptions({ displayLabels: ['percent', 'name', 'value'] });

    expect(labelText(getTreemapSeries(data, options).label)).toBe('render\n60\n46%');
    expect(labelText(getSunburstSeries(data, options).label)).toBe('render\n60\n46%');
    // A treemap header has one line.
    expect(labelText(getTreemapSeries(data, options).upperLabel)).toBe('render 60 46%');
    // Both charts give the lines the same height. One part is one line, so it sets no height.
    expect(getTreemapSeries(data, options).label).toMatchObject({ lineHeight: 15 });
    expect(getSunburstSeries(data, options).label).toMatchObject({ lineHeight: 15 });
    expect(getSunburstSeries(data, withOptions({ displayLabels: ['value'] })).label).not.toHaveProperty('lineHeight');
  });

  it('Labels: a treemap header always starts with the name', () => {
    expect(labelText(getTreemapSeries(data, withOptions({ displayLabels: ['percent'] })).upperLabel)).toBe(
      'render 46%'
    );
    expect(labelText(getTreemapSeries(data, withOptions({ displayLabels: ['value'] })).upperLabel)).toBe('render 60');
    // The tile label has only the selected part.
    expect(labelText(getTreemapSeries(data, withOptions({ displayLabels: ['percent'] })).label)).toBe('46%');
  });

  it('Labels: the percent is the share of the nodes that the legend does not hide', () => {
    // The legend hides `io` (30), so the total is 100 and not 130.
    const options = { ...withOptions({ displayLabels: ['percent'] }), hiddenRoots: new Set(['io']) };

    expect(labelText(getTreemapSeries(data, options).label)).toBe('60%');
    expect(labelText(getTreemapSeries(data, options).upperLabel)).toBe('render 60%');
    expect(labelText(getSunburstSeries(data, options).label)).toBe('60%');
  });

  it('Labels: no part hides the labels and keeps the treemap headers', () => {
    const series = getTreemapSeries(data, withOptions({ displayLabels: [] }));

    expect(series.label).toEqual({ show: false });
    expect(series.upperLabel).toMatchObject({ show: true });
    expect(getSunburstSeries(data, withOptions({ displayLabels: [] })).label).toEqual({ show: false });
  });

  it('Sort: descending is the ECharts default, and None keeps the order of the data', () => {
    expect(getTreemapSeries(data, withOptions({}))).not.toHaveProperty('sort');
    expect(getTreemapSeries(data, withOptions({ sort: SortOrder.Ascending })).sort).toBe('asc');
    expect(getTreemapSeries(data, withOptions({ sort: SortOrder.None })).sort).toBe(false);

    expect(getSunburstSeries(data, withOptions({}))).not.toHaveProperty('sort');
    expect(getSunburstSeries(data, withOptions({ sort: SortOrder.Ascending })).sort).toBe('asc');
    const sunburstSort = getSunburstSeries(data, withOptions({ sort: SortOrder.None })).sort;
    expect(typeof sunburstSort === 'function' && [3, 1, 2].sort(sunburstSort as () => number)).toEqual([3, 1, 2]);
  });

  it('Levels shown: sets the treemap leafDepth, with a default of 5', () => {
    expect(getTreemapSeries(data, withOptions({})).leafDepth).toBe(5);
    expect(getTreemapSeries(data, withOptions({ hierarchyLeafDepth: 2 })).leafDepth).toBe(2);
  });

  it('names the virtual root All and hides the treemap breadcrumb at the top level', () => {
    expect(getTreemapSeries(data, withOptions({})).name).toBe('All');
    expect(getTreemapSeries(data, withOptions({})).breadcrumb).toMatchObject({ show: false });
    expect(getSunburstSeries(data, withOptions({})).name).toBe('All');
  });
});
