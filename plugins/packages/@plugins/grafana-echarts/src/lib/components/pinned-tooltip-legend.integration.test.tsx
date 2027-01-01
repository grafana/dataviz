import { type DataFrame, DataTopic, type FieldConfigSource, FieldType, LoadingState, toDataFrame } from '@grafana/data';
import {
  LegendDisplayMode,
  SortOrder,
  StackingMode,
  TooltipDisplayMode,
  type VizLegendOptions,
  VizOrientation,
  type VizTooltipOptions,
} from '@grafana/schema';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type EChartsType } from 'echarts';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import React, { useEffect, useMemo, useState } from 'react';
import { getChart } from 'test/canvas';
import { applyTestFieldConfig } from 'test/fieldConfig';
import { defaultTimeRange, getComponent, waitForFinished } from 'test/panel';
import { leRowsFrame } from 'test/heatmapCanvas';
import { overlappingEdgesFrame, overlappingNodesFrame } from 'test/relations';
import { asPipelineWould, canvasOptions, graphNodePixel } from 'test/relationsCanvas';
import { clickAt, dispatch, hoverAndPin, tooltipEl, tooltipText } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';
import { TOOLTIP_OFFSET } from './tooltip/constants';

type Point = [number, number];
type Spot = (chart: EChartsType) => Point;

interface TestPanel {
  frames: DataFrame[];
  annotations?: DataFrame[];
  seriesType: SeriesType;
  family?: ChartFamily;
  tooltip?: VizTooltipOptions;
  options?: Partial<PanelOptions>;
  size?: { width: number; height: number };
}

const TIMES = [0, 30, 60, 90, 120].map((minutes) => Date.UTC(2026, 6, 4, 4, minutes));

const single: VizTooltipOptions = { mode: TooltipDisplayMode.Single, sort: SortOrder.None };
const all: VizTooltipOptions = { mode: TooltipDisplayMode.Multi, sort: SortOrder.None };

const numbers = (values: Record<string, number[]>) =>
  Object.entries(values).map(([name, column]) => ({
    name,
    type: FieldType.number,
    values: column,
    config: name === 'mid' ? { links: [{ title: 'Open', url: '/' }] } : {},
  }));

const timeFrame = (values: Record<string, number[]>) =>
  toDataFrame({ fields: [{ name: 'time', type: FieldType.time, values: TIMES }, ...numbers(values)] });

const rowFrame = (rows: string[], values: Record<string, number[]>, name?: string) =>
  toDataFrame({ name, fields: [{ name: 'name', type: FieldType.string, values: rows }, ...numbers(values)] });

const load = { low: [10, 11, 12, 13, 14], mid: [40, 41, 42, 43, 44], high: [80, 81, 82, 83, 84] };
const channels = rowFrame(['Web', 'Store', 'Phone'], { value: [50, 30, 20] });
const teams = rowFrame(['Red', 'Green', 'Blue'], { Speed: [80, 60, 70], Power: [70, 90, 50], Range: [60, 50, 85] });
const boxes = ['api', 'db'].map((name) =>
  rowFrame(['Mon', 'Tue'], { min: [1, 2], q1: [3, 4], median: [8, 12], q3: [20, 21], max: [25, 26] }, name)
);
const cities = (values: number[]) =>
  toDataFrame({
    fields: [
      { name: 'region', type: FieldType.string, values: ['West', 'West', 'East', 'East'] },
      { name: 'city', type: FieldType.string, values: ['Denver', 'Boise', 'Miami', 'Boston'] },
      { name: 'value', type: FieldType.number, values },
    ],
  });
const calls = asPipelineWould([
  toDataFrame({
    fields: [
      { name: 'source', type: FieldType.string, values: ['web', 'api', 'api', 'app'] },
      { name: 'target', type: FieldType.string, values: ['api', 'cache', 'db', 'api'] },
      { name: 'value', type: FieldType.number, values: [45, 59, 21, 35] },
    ],
  }),
]);

const annotation = toDataFrame({
  meta: { dataTopic: DataTopic.Annotations },
  fields: [
    { name: 'time', type: FieldType.time, values: [TIMES[3]] },
    { name: 'text', type: FieldType.string, values: ['Deploy'] },
  ],
});

const exemplar = toDataFrame({
  name: 'exemplar',
  meta: { dataTopic: DataTopic.Annotations, custom: { resultType: 'exemplar' } },
  fields: [
    { name: 'Time', type: FieldType.time, values: [TIMES[3]] },
    { name: 'Value', type: FieldType.number, values: [82] },
    { name: 'trace', type: FieldType.string, values: ['a1'], config: { links: [{ title: 'Open', url: '/' }] } },
  ],
});

const lines: TestPanel = { frames: [timeFrame(load)], seriesType: 'line' };
const bars: TestPanel = {
  frames: [rowFrame(['North', 'South', 'East'], { orders: [40, 30, 20], returns: [90, 60, 70] })],
  seriesType: 'bar',
};
const partToWhole: Omit<TestPanel, 'seriesType'> = {
  frames: [channels],
  family: 'part-to-whole',
  options: { reduceOptions: { values: true, calcs: [] } },
};
const hierarchy: Omit<TestPanel, 'seriesType'> = { frames: [cities([30, 20, 40, 10])], family: 'hierarchy' };
const multivariate: Omit<TestPanel, 'seriesType'> = { frames: [teams], family: 'multivariate' };
const relations: Omit<TestPanel, 'seriesType'> = { frames: calls, family: 'relations' };
const heatmap: TestPanel = {
  frames: [
    toDataFrame({
      ...leRowsFrame,
      fields: leRowsFrame.fields.map((field) => ({ ...field, config: { links: [{ title: 'Open', url: '/' }] } })),
    }),
    toDataFrame({
      fields: [
        leRowsFrame.fields[0],
        { name: 'rate', type: FieldType.number, values: [1, 2, 3], config: { custom: { seriesType: 'line' } } },
      ],
    }),
  ],
  seriesType: 'heatmap',
  family: 'heatmap',
};

const skipRows =
  (count: number) =>
  (frame: DataFrame): DataFrame => ({
    ...frame,
    fields: frame.fields.map((field) => ({ ...field, values: field.values.slice(count) })),
    length: frame.length - count,
  });

const toLiveFrame = (frame: DataFrame): DataFrame => ({
  ...frame,
  fields: frame.fields.map((source) => {
    const field = { ...source, values: [...source.values] };
    field.getLinks = ({ valueRowIndex = 0 }) => [
      { title: 'Open', href: `/${field.name}/${field.values[valueRowIndex]}`, target: '_blank', origin: field },
    ];
    return field;
  }),
});

const emptyFrame = ({ fields }: DataFrame) => fields.forEach(({ values }) => values.splice(0));

const LegendPanel = ({ frames, annotations, seriesType, family, tooltip = single, options, size }: TestPanel) => {
  const [fieldConfig, setFieldConfig] = useState<FieldConfigSource>({ defaults: {}, overrides: [] });
  const series = useMemo(() => applyTestFieldConfig(frames, fieldConfig).map(toLiveFrame), [frames, fieldConfig]);
  useEffect(() => () => series.forEach(emptyFrame), [series]);
  return getComponent(
    [],
    seriesType,
    { animation: { enabled: false }, tooltip, ...options },
    undefined,
    {
      data: { state: LoadingState.Done, series, annotations, timeRange: defaultTimeRange },
      onFieldConfigChange: setFieldConfig,
      ...size,
    },
    family,
    { ...fieldConfig }
  );
};

const leave = (chart: EChartsType) => dispatch(chart, 'mouseout', 0, 0);

const nextFrame = () => act(async () => void (await new Promise((resolve) => requestAnimationFrame(resolve))));

const renderPanel = async (panel: TestPanel) => {
  const { container, rerender } = render(<LegendPanel {...panel} />);
  const chart = getChart(container).chart!;
  const settle = async () => {
    await waitForFinished(chart);
    await nextFrame();
  };
  await settle();
  const legendItem = (name: string) => within(container).getByRole('button', { name });
  return {
    chart,
    settle,
    legendItem,
    clickLegend: async (name: string) => {
      await userEvent.click(legendItem(name));
      await settle();
    },
    toggleLegend: async (name: string) => {
      fireEvent.click(legendItem(name), { ctrlKey: true });
      await settle();
    },
    update: async (change: Partial<TestPanel>) => {
      rerender(<LegendPanel {...panel} {...change} />);
      await settle();
    },
  };
};

const at =
  (row: number, value: number): Spot =>
  (chart) =>
    chart.convertToPixel({ gridIndex: 0 }, [TIMES[row], value]) as Point;

const on =
  (dataIndex: number, { seriesIndex = 0, dataType }: { seriesIndex?: number; dataType?: 'edge' } = {}): Spot =>
  (chart) => {
    const mark = (chart as any).getModel().getSeriesByIndex(seriesIndex).getData(dataType).getItemGraphicEl(dataIndex);
    const isOnMark = (element: any): boolean =>
      element != null && (element === mark || isOnMark(element.__hostTarget ?? element.parent));
    const box = mark.getBoundingRect().clone();
    box.applyTransform(mark.getComputedTransform());
    const hits: Point[] = [];
    for (let x = box.x; x <= box.x + box.width; x += 4) {
      for (let y = box.y; y <= box.y + box.height; y += 4) {
        const target = chart.getZr().findHover(x, y)?.target;
        if (target?.contain(x, y) && isOnMark(target)) {
          hits.push([x, y]);
        }
      }
    }
    return hits[Math.floor(hits.length / 2)];
  };

const isPinned = () => {
  const tooltip = tooltipEl();
  return tooltip !== null && within(tooltip).queryByRole('button', { name: 'Close' }) !== null;
};

const isBold = (label: string) => Number(getComputedStyle(within(tooltipEl()!).getByText(label)).fontWeight) >= 500;

const tooltipPoint = (): Point => {
  const [x, y] = Array.from(tooltipEl()!.style.transform.matchAll(/[\d.]+/g), Number);
  return [x - TOOLTIP_OFFSET.x, y - TOOLTIP_OFFSET.y];
};

const shapesIn = (chart: EChartsType, state: 'emphasis' | 'blur') =>
  chart
    .getZr()
    .storage.getDisplayList()
    .filter(({ currentStates }) => currentStates?.includes(state));

const litPoints = (chart: EChartsType): Point[] =>
  shapesIn(chart, 'emphasis')
    .filter(({ type }) => type !== 'ec-polyline')
    .map((shape) => shape.transformCoordToGlobal(0, 0) as Point);

const isLit = (element: any): boolean =>
  element != null && (element.currentStates?.includes('emphasis') || isLit(element.__hostTarget ?? element.parent));

const isOnLitMark = (chart: EChartsType) => isLit(chart.getZr().findHover(...tooltipPoint())?.target);

const hasCrosshair = (chart: EChartsType) => {
  const { xAxis, yAxis } = chart.getOption() as any;
  return [xAxis, yAxis].flat().some((axis) => axis?.axisPointer.status === 'show');
};

const hiddenLabels = (chart: EChartsType) => {
  const labels: unknown[] = [];
  chart.getZr().storage.traverse((element) => {
    const label = element.getTextContent();
    if (label?.ignore) {
      labels.push(label.style.text);
    }
  });
  return labels;
};

const near = ([x, y]: Point) => [expect.closeTo(x, 1), expect.closeTo(y, 1)];

describe('a pinned tooltip and the legend', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each<[string, TestPanel, Spot, string, string, string?]>([
    ['a line', lines, at(2, 82), 'high', '2026-07-04 05:00:00high82'],
    [
      'lines in All mode',
      { ...lines, tooltip: all },
      at(2, 60),
      'high',
      '2026-07-04 05:00:00low12mid42high82',
      '2026-07-04 05:00:00high82',
    ],
    [
      'stacked areas in All mode',
      { ...lines, tooltip: all, options: { stacking: StackingMode.Normal } },
      at(3, 120),
      'high',
      '2026-07-04 05:30:00low13mid43high83',
      '2026-07-04 05:30:00high83',
    ],
    ['a scatter point', { ...lines, seriesType: 'scatter' }, at(1, 81), 'high', '2026-07-04 04:30:00high81'],
    ['a time bar', { ...lines, seriesType: 'bar' }, on(2, { seriesIndex: 2 }), 'high', '2026-07-04 05:00:00high82'],
    ['a category bar', bars, on(1, { seriesIndex: 1 }), 'returns', 'Southreturns60'],
    [
      'category bars in All mode',
      { ...bars, tooltip: all },
      on(1),
      'returns',
      'Southorders30returns60',
      'Southreturns60',
    ],
    [
      'horizontal bars in All mode',
      { ...bars, tooltip: all, options: { orientation: VizOrientation.Horizontal } },
      on(1),
      'returns',
      'Southorders30returns60',
      'Southreturns60',
    ],
    [
      'a box',
      { frames: boxes, seriesType: 'boxplot' },
      on(1, { seriesIndex: 1 }),
      'api',
      'dbTueMin2Q14Median12Q321Max26',
    ],
    ['a pie slice', { ...partToWhole, seriesType: 'pie' }, on(0), 'Store', 'Web50 (50%)', 'Web50 (71%)'],
    ['a funnel stage', { ...partToWhole, seriesType: 'funnel' }, on(0), 'Store', 'Web50 (50%)', 'Web50 (71%)'],
    [
      'a treemap tile',
      { ...hierarchy, seriesType: 'treemap' },
      on(2),
      'East',
      'DenverValue30Of total30%Of parent60%',
      'DenverValue30Of total60%Of parent60%',
    ],
    [
      'a sunburst arc',
      { ...hierarchy, seriesType: 'sunburst' },
      on(3),
      'East',
      'BoiseValue20Of total20%Of parent40%',
      'BoiseValue20Of total40%Of parent40%',
    ],
    ['a radar row', { ...multivariate, seriesType: 'radar' }, on(1), 'Green', 'GreenSpeed60Power90Range50'],
    ['a parallel row', { ...multivariate, seriesType: 'parallel' }, on(1), 'Green', 'GreenSpeed60Power90Range50'],
    ['a graph link', { ...relations, seriesType: 'graph' }, on(1, { dataType: 'edge' }), 'web', 'api → cacheMedian59'],
    [
      'a sankey link',
      { ...relations, seriesType: 'sankey' },
      on(1, { dataType: 'edge' }),
      'web',
      'api → cacheMedian59',
    ],
    [
      'a chord arc',
      { ...relations, seriesType: 'chord' },
      on(1),
      'web',
      'apiweb →45→ cache59→ db21app →35',
      'api→ cache59→ db21app →35',
    ],
    [
      'a stream layer',
      { ...lines, seriesType: 'themeRiver', family: 'stream' },
      on(2),
      'high',
      '2026-07-04 05:00:00high82',
    ],
  ])('stays on %s', async (_name, panel, spot, item, pinned, changed = pinned) => {
    const { chart, clickLegend } = await renderPanel(panel);
    const expectPinned = (text: string) => {
      expect(tooltipText()).toBe(text);
      expect(isPinned()).toBe(true);
      expect(panel.tooltip === all || isOnLitMark(chart)).toBe(true);
    };
    await hoverAndPin(chart, [spot(chart)]);
    expectPinned(pinned);
    await leave(chart);

    await clickLegend(item);
    expectPinned(changed);
    expect(hasCrosshair(chart)).toBe(false);

    await clickLegend(item);
    expectPinned(pinned);
    expect(hasCrosshair(chart)).toBe(false);
  });

  it('moves with its point and keeps the point highlighted', async () => {
    const box = { x: 30, y: 50, left: 30, top: 50, right: 430, bottom: 350, width: 400, height: 300 };
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(box as DOMRect);
    const onPage = ([x, y]: Point) => near([x + box.x, y + box.y]);
    const { chart, clickLegend } = await renderPanel({ ...lines, seriesType: 'scatter' });
    const first = at(1, 81)(chart);
    await hoverAndPin(chart, [first]);
    expect(litPoints(chart)).toEqual([near(first)]);

    await clickLegend('high');
    const moved = at(1, 81)(chart);
    expect(moved[1] - first[1]).toBeGreaterThan(50);
    expect(litPoints(chart)).toEqual([near(moved)]);
    expect(tooltipPoint()).toEqual(onPage(moved));

    await clickLegend('high');
    expect(litPoints(chart)).toEqual([near(first)]);
    expect(tooltipPoint()).toEqual(onPage(first));
  });

  it('stays under its exemplar marker', async () => {
    const { chart, clickLegend } = await renderPanel({ ...lines, annotations: [exemplar] });
    const marker = at(3, 82);
    const fromMarker = () => tooltipPoint().map((place, axis) => place - marker(chart)[axis]) as Point;
    const first = marker(chart);
    await hoverAndPin(chart, [first]);
    const place = fromMarker();
    expect(tooltipText()).toBe('Exemplar2026-07-04 05:30:00Value82tracea1Open');

    await clickLegend('high');
    expect(marker(chart)[1] - first[1]).toBeGreaterThan(50);
    expect(tooltipText()).toBe('Exemplar2026-07-04 05:30:00Value82tracea1Open');
    expect(fromMarker()).toEqual(near(place));
  });

  it('marks the row of the clicked series only while the legend shows the series', async () => {
    const { chart, toggleLegend } = await renderPanel({
      frames: [rowFrame(['North', 'South'], { orders: [40, 30], returns: [90, 60], refunds: [20, 10] })],
      seriesType: 'bar',
      tooltip: all,
    });
    await hoverAndPin(chart, [on(1, { seriesIndex: 1 })(chart)]);
    expect(['orders', 'returns', 'refunds'].filter(isBold)).toEqual(['returns']);

    await toggleLegend('returns');
    expect(tooltipText()).toBe('Southorders30refunds10');
    expect(['orders', 'refunds'].filter(isBold)).toEqual([]);

    await toggleLegend('returns');
    expect(['orders', 'returns', 'refunds'].filter(isBold)).toEqual(['returns']);
  });

  it('hides with its category and leaves no other row marked', async () => {
    const day = (name: string, series: string, value: number) => rowFrame([name], { [series]: [value] }, 'sales');
    const { chart, toggleLegend } = await renderPanel({
      frames: [day('Mon', 'orders', 10), day('Tue', 'returns', 10), day('Mon', 'refunds', 1)],
      seriesType: 'bar',
      tooltip: all,
    });
    await hoverAndPin(chart, [on(1, { seriesIndex: 1 })(chart)]);
    expect(tooltipText()).toBe('Tueorders-returns10refunds-');
    await leave(chart);

    await toggleLegend('returns');
    expect(tooltipText()).toBe('');

    const [middle, height] = chart.convertToPixel({ gridIndex: 0 }, [0, 5]) as Point;
    await dispatch(chart, 'mousemove', middle - 160, height);
    expect(tooltipText()).toBe('Monorders10refunds1');
    expect(['orders', 'refunds'].filter(isBold)).toEqual([]);
  });

  it.each<[string, TestPanel, Spot, string, string]>([
    ['series', lines, at(2, 82), 'low', '2026-07-04 05:00:00high82'],
    ['heatmap cell', heatmap, on(7), 'rate', '2026-07-04 04:51:34Value9Bucket4-16Open'],
    [
      'heatmap cell in All mode',
      { ...heatmap, tooltip: all },
      on(7),
      'rate',
      '2026-07-04 03:51:34Heatmap0Heatmap5Heatmap8Heatmap1rate1Open',
    ],
  ])('hides with its %s and comes back to the same point', async (_name, panel, spot, item, pinned) => {
    const { chart, clickLegend } = await renderPanel(panel);
    const point = spot(chart);
    await hoverAndPin(chart, [point]);
    await leave(chart);

    await clickLegend(item);
    expect(tooltipText()).toBe('');

    await clickLegend(item);
    expect(tooltipText()).toBe(pinned);
    expect(tooltipPoint()).toEqual(near(point));
    expect(isPinned()).toBe(true);
  });

  it('leaves a hovered point highlighted while its own series is hidden', async () => {
    const { chart, clickLegend, toggleLegend } = await renderPanel(lines);
    await hoverAndPin(chart, [at(2, 12)(chart)]);
    await clickLegend('high');
    await dispatch(chart, 'mousemove', ...at(2, 82)(chart));
    expect(litPoints(chart)).toContainEqual(near(at(2, 82)(chart)));

    await toggleLegend('mid');
    expect(tooltipText()).toBe('2026-07-04 05:00:00high82');
    expect(litPoints(chart)).toContainEqual(near(at(2, 82)(chart)));
  });

  it('comes back after the legend hid all the series, also while the tooltip of an annotation closes', async () => {
    const { chart, toggleLegend } = await renderPanel({ ...lines, tooltip: all, annotations: [annotation] });
    await hoverAndPin(chart, [at(2, 60)(chart)]);
    for (const name of ['low', 'mid', 'high']) {
      await toggleLegend(name);
    }
    expect(tooltipText()).toBe('');
    await dispatch(chart, 'mousemove', ...on(0, { seriesIndex: 1 })(chart));
    expect(tooltipText()).toBe('2026-07-04 05:30:00Deploy');

    await leave(chart);
    await toggleLegend('mid');
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(tooltipText()).toBe('2026-07-04 05:00:00mid42Open');
    expect(isPinned()).toBe(true);
  });

  it('shows the new values before its treemap tile stops', async () => {
    const { chart, legendItem } = await renderPanel({ ...hierarchy, seriesType: 'treemap' });
    await hoverAndPin(chart, [on(2)(chart)]);
    fireEvent.click(legendItem('East'));
    await nextFrame();
    expect(chart.getZr().animation.isFinished()).toBe(false);
    expect(tooltipText()).toBe('DenverValue30Of total60%Of parent60%');
  });

  it('comes back when its treemap tile is in place again', async () => {
    const { chart, clickLegend, legendItem, settle, update } = await renderPanel({
      ...hierarchy,
      seriesType: 'treemap',
    });
    const point = on(3)(chart);
    await hoverAndPin(chart, [point]);
    await clickLegend('West');
    expect(tooltipText()).toBe('');

    fireEvent.click(legendItem('West'));
    await nextFrame();
    expect(chart.getZr().animation.isFinished()).toBe(false);
    expect(tooltipText()).toBe('');

    await settle();
    expect(tooltipText()).toBe('BoiseValue20Of total20%Of parent40%');
    expect(tooltipPoint()).toEqual(near(point));
    expect(isPinned()).toBe(true);

    await update({ frames: [cities([30, 50, 40, 10])] });
    expect(tooltipText()).toBe('BoiseValue20Of total20%Of parent40%');
  });

  it('dims the other marks only while the legend shows its own', async () => {
    const { chart, clickLegend } = await renderPanel({ ...hierarchy, seriesType: 'sunburst' });
    await hoverAndPin(chart, [on(3)(chart)]);
    expect(shapesIn(chart, 'blur')).not.toHaveLength(0);

    await clickLegend('West');
    expect(tooltipText()).toBe('');
    expect(shapesIn(chart, 'blur')).toHaveLength(0);

    await clickLegend('West');
    expect(shapesIn(chart, 'blur')).not.toHaveLength(0);
  });

  it('keeps the edge values of its graph node on the chart', async () => {
    const { chart, clickLegend } = await renderPanel({
      frames: asPipelineWould([overlappingNodesFrame, overlappingEdgesFrame]),
      seriesType: 'graph',
      family: 'relations',
      options: canvasOptions({ relationsShowEdgeValues: true }),
    });
    expect(hiddenLabels(chart)).toEqual(['22']);
    await hoverAndPin(chart, [graphNodePixel(chart, 0) as Point]);
    expect(hiddenLabels(chart)).toEqual([]);

    await clickLegend('c');
    expect(hiddenLabels(chart)).toEqual([]);
  });

  it.each(['always', 'never'])(
    'moves with its point when the panel gets a new size (points: %s)',
    async (showPoints) => {
      const frames = lines.frames.map((frame) => ({
        ...frame,
        fields: frame.fields.map((field) => ({ ...field, config: { custom: { showPoints } } })),
      }));
      const { chart, update } = await renderPanel({ ...lines, frames });
      await hoverAndPin(chart, [at(2, 82)(chart)]);
      await update({ size: { width: 700, height: 500 } });
      expect(tooltipPoint()).toEqual(near(at(2, 82)(chart)));
      expect(litPoints(chart)).toContainEqual(near(at(2, 82)(chart)));
      expect(isOnLitMark(chart)).toBe(true);
    }
  );

  it('lights only its own point through refreshes and new sizes', async () => {
    const { chart, update } = await renderPanel(lines);
    await hoverAndPin(chart, [at(2, 42)(chart)]);
    for (const [count, width] of [
      [1, 600],
      [2, 700],
    ]) {
      const frames = lines.frames.map(skipRows(count));
      await update({ frames });
      expect(litPoints(chart)).toHaveLength(1);
      await update({ frames, size: { width, height: 500 } });
      expect(litPoints(chart)).toEqual([near(at(2, 42)(chart))]);
    }
  });

  it('keeps the row of its series bold when a refresh moves the series and the panel gets a new size', async () => {
    const { chart, update } = await renderPanel({ ...lines, tooltip: all });
    await hoverAndPin(chart, [at(2, 42)(chart)]);
    const frames = [timeFrame({ mid: load.mid, high: load.high })];
    await update({ frames });
    await update({ frames, size: { width: 700, height: 500 } });
    expect([isBold('low'), isBold('mid')]).toEqual([false, true]);
  });

  it('moves with its node while a force layout runs', async () => {
    const { chart, update } = await renderPanel({ ...relations, seriesType: 'graph' });
    const [x, y] = on(0)(chart);
    await hoverAndPin(chart, [[x, y]]);
    await update({ size: { width: 700, height: 500 } });
    await waitFor(() => {
      expect(graphNodePixel(chart, 0)[0]).toBeGreaterThan(x + 50);
      expect(isOnLitMark(chart)).toBe(true);
    });
  });

  it('stays open on a press next to the legend items', async () => {
    const { chart, legendItem } = await renderPanel(lines);
    await hoverAndPin(chart, [at(2, 82)(chart)]);
    await userEvent.click(legendItem('high').closest('[tabindex="0"]')!);
    await nextFrame();
    expect(isPinned()).toBe(true);
  });

  const pressEscape = () => userEvent.keyboard('{Escape}');
  const pressOutside = () => userEvent.click(document.body);
  const pressClose = () => userEvent.click(screen.getByRole('button', { name: 'Close' }));
  const pressOtherLegend = async () => {
    const { clickLegend } = await renderPanel(lines);
    await clickLegend('low');
  };

  it.each<[string, string, () => Promise<unknown>]>([
    ['Escape', 'high', pressEscape],
    ['a press outside', 'high', pressOutside],
    ['its Close button', 'high', pressClose],
    ['the legend of another panel', 'high', pressOtherLegend],
    ['Escape while its series is hidden', 'low', pressEscape],
    ['a press outside while its series is hidden', 'low', pressOutside],
  ])('is closed for good by %s', async (_name, item, close) => {
    const { chart, clickLegend } = await renderPanel(lines);
    await hoverAndPin(chart, [at(2, 82)(chart)]);
    await clickLegend(item);
    expect(isPinned()).toBe(item === 'high');

    await close();
    await clickLegend(item);
    expect(chart.getOption().series).toHaveLength(3);
    expect(tooltipText()).toBe('');
  });

  it('shows the visible series when the keyboard drives the legend', async () => {
    const { chart, legendItem, settle } = await renderPanel({ ...lines, tooltip: all });
    await hoverAndPin(chart, [at(2, 60)(chart)]);

    act(() => legendItem('high').focus());
    await userEvent.keyboard('{Enter}');
    await settle();

    expect(tooltipText()).toBe('2026-07-04 05:00:00high82');
    expect(isPinned()).toBe(true);
  });

  it('shows the live value and its link after a refresh and a legend click', async () => {
    const { chart, clickLegend, update } = await renderPanel(lines);
    await hoverAndPin(chart, [at(2, 42)(chart)]);
    expect(screen.getByRole('menuitem', { name: 'Open' })).toHaveAttribute('href', '/mid/42');

    await update({ frames: [timeFrame({ ...load, mid: [50, 51, 52, 53, 54] })] });
    expect(tooltipText()).toBe('2026-07-04 05:00:00mid42Open');
    await clickLegend('mid');

    expect(tooltipText()).toBe('2026-07-04 05:00:00mid52Open');
    expect(tooltipPoint()).toEqual(near(at(2, 52)(chart)));
    expect(screen.getByRole('menuitem', { name: 'Open' })).toHaveAttribute('href', '/mid/52');
  });

  it('lights only its own bar after a refresh that moves the rows', async () => {
    const { chart, clickLegend, update } = await renderPanel({ ...lines, seriesType: 'bar' });
    await hoverAndPin(chart, [on(2, { seriesIndex: 2 })(chart)]);
    await leave(chart);
    await update({ frames: lines.frames.map(skipRows(1)) });

    await clickLegend('high');
    expect(tooltipText()).toBe('2026-07-04 05:00:00high82');
    expect(isOnLitMark(chart)).toBe(true);
    expect(shapesIn(chart, 'emphasis')).toHaveLength(1);
  });

  it('stays open while the filter of its legend hides series', async () => {
    const legend: VizLegendOptions & { enableFacetedFilter: boolean } = {
      showLegend: true,
      displayMode: LegendDisplayMode.List,
      placement: 'bottom',
      calcs: [],
      enableFacetedFilter: true,
    };
    const { chart, settle } = await renderPanel({ ...lines, tooltip: all, options: { legend } });
    await hoverAndPin(chart, [at(2, 60)(chart)]);

    await userEvent.click(screen.getByRole('button', { name: 'Series visibility' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'high' }));
    await settle();

    expect(tooltipText()).toBe('2026-07-04 05:00:00high82');
    expect(isPinned()).toBe(true);
  });

  it('keeps the category of a tap just below the plot', async () => {
    const { chart, clickLegend } = await renderPanel({ ...bars, tooltip: all });
    const [x] = on(1)(chart);
    const [, bottom] = chart.convertToPixel({ gridIndex: 0 }, [1, 0]);
    await dispatch(chart, 'mousemove', x, bottom + 6);
    await clickAt(chart, x, bottom + 6);
    expect(tooltipText()).toBe('Southorders30returns60');

    await clickLegend('returns');
    expect(tooltipText()).toBe('Southreturns60');
    expect(isPinned()).toBe(true);
  });
});
