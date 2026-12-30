import {
  createTheme,
  type DataFrame,
  dateTime,
  FieldColorModeId,
  type FieldConfigSource,
  FieldType,
  type TimeRange,
  toDataFrame,
  type ValueFormatter,
} from '@grafana/data';
import { SeriesVisibilityChangeMode } from '@grafana/ui';
import { toggleSeriesVisibilityConfig } from 'lib/grafana/fields/seriesConfig';
import { seriesTypePath } from 'editor/constants';
import { type SeriesType } from 'editor/types';
import { type ChartContext } from 'lib/echarts/charts/types';
import { frameToHierarchy } from 'lib/echarts/converters/hierarchy';
import { getPackageColor } from 'lib/echarts/options/flameGraphColors';
import { listedLegendItems } from 'lib/echarts/options/legendItems';
import { getPaletteColorByIndex } from 'lib/echarts/style';
import { type TooltipModel } from 'lib/echarts/tooltip/types';
import { type PanelOptions } from 'types';
import { hierarchyChartModule } from './hierarchy';

jest.mock('lib/echarts/converters/hierarchy', () => {
  const actual = jest.requireActual('lib/echarts/converters/hierarchy');
  return { ...actual, frameToHierarchy: jest.fn(actual.frameToHierarchy) };
});

const theme = createTheme();

const timeRange: TimeRange = {
  from: dateTime(0),
  to: dateTime(1),
  raw: { from: 'now-1h', to: 'now' },
};

const formatValue: ValueFormatter = (value) => ({ text: String(value) });

const noOverrides: FieldConfigSource = { defaults: {}, overrides: [] };

// Flat categorical frame: each category becomes a top-level (root) node, so the
// legend lists one item per category — the case where per-node recoloring is
// most useful.
const categoricalFrame = (): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'category', type: FieldType.string, values: ['Sales', 'Admin', 'IT'] },
      { name: 'value', type: FieldType.number, values: [43, 10, 30] },
    ],
  });

const ctx = (fieldConfig: FieldConfigSource): ChartContext => ({
  frames: [categoricalFrame()],
  theme,
  timeZone: 'utc',
  timeRange,
  // buildLegendItems ignores options/seriesType; a minimal shape satisfies the type.
  options: { [seriesTypePath]: 'treemap' } as PanelOptions,
  seriesType: 'treemap',
  formatValue,
  replaceVariables: (value: string) => value,
  fieldConfig,
});

describe('hierarchyChartModule.buildLegendItems colors', () => {
  it('colors each root legend item from the classic palette by position', () => {
    const items = hierarchyChartModule.buildLegendItems(ctx({ defaults: {}, overrides: [] }), []);

    expect(items.map((item) => item.label)).toEqual(['Sales', 'Admin', 'IT']);
    expect(items[0].color).toBe(getPaletteColorByIndex(0, theme));
    expect(items[1].color).toBe(getPaletteColorByIndex(1, theme));
  });

  it('applies a fixed-color override to the matching legend item, keeping others on the palette', () => {
    const fieldConfig: FieldConfigSource = {
      defaults: {},
      overrides: [
        {
          matcher: { id: 'byName', options: 'Admin' },
          properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: '#123456' } }],
        },
      ],
    };

    const items = hierarchyChartModule.buildLegendItems(ctx(fieldConfig), []);

    expect(items.find((item) => item.label === 'Admin')?.color).toBe('#123456');
    expect(items.find((item) => item.label === 'Sales')?.color).toBe(getPaletteColorByIndex(0, theme));
    expect(items.find((item) => item.label === 'IT')?.color).toBe(getPaletteColorByIndex(2, theme));
  });
});

describe('hierarchyChartModule.getDataIssue for a deep tree (#1152)', () => {
  // A root `deep` with one child on each level, and a root `flat` next to it.
  const issue = (levels: number, seriesType: SeriesType, fieldConfig: FieldConfigSource = noOverrides) => {
    const level = [...Array(levels).keys(), 0];
    const frame = toDataFrame({
      fields: [
        { name: 'level', type: FieldType.number, values: level },
        { name: 'value', type: FieldType.number, values: level.map(() => 1) },
        { name: 'label', type: FieldType.string, values: ['deep', ...Array(levels - 1).fill('child'), 'flat'] },
      ],
    });
    return hierarchyChartModule.getDataIssue?.({ ...ctx(fieldConfig), frames: [frame], seriesType });
  };

  it('names the number of levels that a sunburst cannot draw', () => {
    expect(issue(1000, 'sunburst')).toBeUndefined();
    expect(issue(1001, 'sunburst')).toEqual({
      reason: 'sunburst-too-deep',
      message:
        'The data has 1001 levels. A sunburst can have at most 1000. In Chart type, select Flame graph or Treemap.',
    });
  });

  it.each<SeriesType>(['treemap', 'flamegraph'])('gives no issue for a %s', (seriesType) => {
    expect(issue(2500, seriesType)).toBeUndefined();
  });

  it('does not count a root that the legend toggle hides', () => {
    const hideDeep = toggleSeriesVisibilityConfig(noOverrides, 'deep', SeriesVisibilityChangeMode.AppendToSelection, [
      'deep',
      'flat',
    ]);
    expect(issue(2500, 'sunburst', hideDeep)).toBeUndefined();
  });
});

describe('hierarchyChartModule flame graph', () => {
  const profile = toDataFrame({
    meta: { preferredVisualisationType: 'flamegraph' },
    fields: [
      { name: 'level', type: FieldType.number, values: [0, 1] },
      { name: 'value', type: FieldType.number, values: [10, 4] },
      { name: 'label', type: FieldType.string, values: ['main.main', 'runtime.mcall'] },
    ],
  });
  const flameCtx = (options: Partial<PanelOptions> = {}): ChartContext => ({
    ...ctx({ defaults: {}, overrides: [] }),
    frames: [profile],
    options: { [seriesTypePath]: 'flamegraph', ...options } as PanelOptions,
    seriesType: 'flamegraph',
  });

  it('makes the tree of the frames one time for the viewport, the option and the legend', () => {
    const chartCtx = flameCtx();
    jest.mocked(frameToHierarchy).mockClear();
    hierarchyChartModule.getViewport?.(chartCtx);
    hierarchyChartModule.buildOption(chartCtx, { isGrafanaLegend: true, plotWidth: 400, plotHeight: 300 });
    hierarchyChartModule.buildLegendItems(chartCtx, []);
    expect(frameToHierarchy).toHaveBeenCalledTimes(1);

    hierarchyChartModule.buildLegendItems({ ...chartCtx, options: { ...chartCtx.options, hierarchyLevels: [] } }, []);
    hierarchyChartModule.buildLegendItems({ ...chartCtx, frames: [profile] }, []);
    expect(frameToHierarchy).toHaveBeenCalledTimes(3);
  });

  it('gives a legend item the color of its frame', () => {
    const [byPackage] = hierarchyChartModule.buildLegendItems(flameCtx(), []);
    const red = { color: { mode: FieldColorModeId.Fixed, fixedColor: 'red' } };
    const fields = profile.fields.map((field) => (field.name === 'value' ? { ...field, config: red } : field));
    const [byScheme] = hierarchyChartModule.buildLegendItems({ ...flameCtx(), frames: [{ ...profile, fields }] }, []);
    expect(byPackage.color).toBe(getPackageColor('main.main', theme));
    expect(byScheme.color).toBe(theme.visualization.getColorByName('red'));
  });
});

describe('hierarchyChartModule.buildOption data links', () => {
  it('resolves a node of the second frame on the value field of that frame', () => {
    const second = toDataFrame({
      fields: [
        { name: 'category', type: FieldType.string, values: ['Ops'] },
        { name: 'value', type: FieldType.number, values: [7] },
      ],
    });
    let model: TooltipModel | undefined;
    const option = hierarchyChartModule.buildOption(
      {
        ...ctx({ defaults: {}, overrides: [] }),
        frames: [categoricalFrame(), second],
        tooltipSink: (emitted) => {
          model = emitted;
        },
      },
      { isGrafanaLegend: true }
    );

    // The tooltip formatter of the series reads only `name` and `data` of the hovered node.
    const [series] = (option?.series ?? []) as Array<{
      data: Array<{ name: string }>;
      tooltip: { formatter: (param: unknown) => unknown };
    }>;
    const node = series.data.find(({ name }) => name === 'Ops');
    series.tooltip.formatter({ name: 'Ops', data: node });

    expect(model?.source).toEqual({ field: second.fields[1], rowIndex: 0 });
  });
});

describe('hierarchyChartModule.buildLegendItems visibility', () => {
  it('disables the legend item of a root that the legend toggle hides (#955)', () => {
    // A ctrl-click on the `Admin` legend item.
    const fieldConfig = toggleSeriesVisibilityConfig(
      { defaults: {}, overrides: [] },
      'Admin',
      SeriesVisibilityChangeMode.AppendToSelection,
      ['Sales', 'Admin', 'IT']
    );

    const items = hierarchyChartModule.buildLegendItems(ctx(fieldConfig), []);

    expect(items.map((item) => [item.label, item.disabled])).toEqual([
      ['Sales', false],
      ['Admin', true],
      ['IT', false],
    ]);
  });
});

describe('hierarchyChartModule Hide in area by name', () => {
  const hideAdmin = (value: { viz: boolean; legend: boolean; tooltip: boolean }): FieldConfigSource => ({
    defaults: {},
    overrides: [{ matcher: { id: 'byName', options: 'Admin' }, properties: [{ id: 'custom.hideFrom', value }] }],
  });

  it('drops the legend item of a node with the legend toggle; the node still draws', () => {
    const items = hierarchyChartModule.buildLegendItems(
      ctx(hideAdmin({ viz: false, legend: true, tooltip: false })),
      []
    );

    // The builder keeps the item for the visibility toggle. The legend shows the listed items.
    expect(items.map((item) => item.label)).toEqual(['Sales', 'Admin', 'IT']);
    expect(listedLegendItems(items).map((item) => [item.label, item.getItemKey?.(), item.disabled])).toEqual([
      ['Sales', 'hierarchy-0', false],
      ['IT', 'hierarchy-2', false],
    ]);
  });

  it('gives an empty tooltip model for a node with the tooltip toggle', () => {
    let model: TooltipModel | undefined;
    const option = hierarchyChartModule.buildOption(
      {
        ...ctx(hideAdmin({ viz: false, legend: false, tooltip: true })),
        tooltipSink: (emitted) => {
          model = emitted;
        },
      },
      { isGrafanaLegend: true }
    );
    const [series] = (option?.series ?? []) as Array<{
      data: Array<{ name: string }>;
      tooltip: { formatter: (param: unknown) => unknown };
    }>;
    const hover = (name: string) => series.tooltip.formatter({ name, data: series.data.find((n) => n.name === name) });

    hover('Admin');
    expect(model).toEqual({ header: { label: '', value: '' }, rows: [] });
    hover('Sales');
    expect(model?.header.label).toBe('Sales');
  });
});

describe('hierarchyChartModule Fields option (#721)', () => {
  // The Fields option selects `errors`. Its fixed color and its data links must reach the chart.
  const table = (): DataFrame =>
    toDataFrame({
      fields: [
        { name: 'region', type: FieldType.string, values: ['EU', 'US'] },
        { name: 'requests', type: FieldType.number, values: [4, 6] },
        {
          name: 'errors',
          type: FieldType.number,
          values: [1, 2],
          config: { color: { mode: 'fixed', fixedColor: '#ff0000' } },
        },
      ],
    });
  const fieldsCtx = (frame: DataFrame): ChartContext => {
    const base = ctx({ defaults: {}, overrides: [] });
    return {
      ...base,
      frames: [frame],
      options: { ...base.options, reduceOptions: { calcs: [], fields: '/^errors$/' } },
    };
  };

  it('colors the legend from the selected value field', () => {
    const items = hierarchyChartModule.buildLegendItems(fieldsCtx(table()), []);

    expect(items.map((item) => item.color)).toEqual(['#ff0000', '#ff0000']);
  });

  it('resolves the tooltip of a node on the selected value field', () => {
    const frame = table();
    let model: TooltipModel | undefined;
    const option = hierarchyChartModule.buildOption(
      {
        ...fieldsCtx(frame),
        tooltipSink: (emitted) => {
          model = emitted;
        },
      },
      { isGrafanaLegend: true }
    );

    const [series] = (option?.series ?? []) as Array<{
      data: Array<{ name: string }>;
      tooltip: { formatter: (param: unknown) => unknown };
    }>;
    series.tooltip.formatter({ name: 'US', data: series.data.find(({ name }) => name === 'US') });

    expect(model?.source).toEqual({ field: frame.fields[2], rowIndex: 1 });
  });
});
