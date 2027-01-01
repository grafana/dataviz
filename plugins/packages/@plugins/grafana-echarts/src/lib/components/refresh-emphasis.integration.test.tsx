import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { act, fireEvent, render } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { streamChartTypePath, streamEmphasisFocusPath } from 'editor/stream';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { getChart } from 'test/canvas';
import { defaultTimeRange, getComponent, waitForFinished } from 'test/panel';
import { seedMathRandom } from 'test/random';
import {
  crowdedEdgesFrame,
  crowdedNodesFrame,
  overlappingEdgesFrame,
  overlappingNodesFrame,
  overlappingValues,
} from 'test/relations';
import { asPipelineWould } from 'test/relationsCanvas';
import { clickAt, dispatch, DISPATCH_SETTLE_MS, markPoint, tooltipText } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

interface Panel {
  seriesType: SeriesType;
  family: ChartFamily;
  frames: () => DataFrame[];
  options?: Partial<PanelOptions>;
}

const from = defaultTimeRange.from.valueOf();
const step = (defaultTimeRange.to.valueOf() - from) / 5;

const relations = () => asPipelineWould([crowdedNodesFrame, crowdedEdgesFrame]);
const rows = (names = ['a', 'b', 'c']) => [
  toDataFrame({
    fields: [
      { name: 'service', type: FieldType.string, values: names },
      ...['p50', 'p95', 'p99'].map((name, field) => ({
        name,
        type: FieldType.number,
        values: names.map((row) => row.charCodeAt(0) - 95 + field),
      })),
    ],
  }),
];
const layers = (names = ['a', 'b', 'c']) =>
  names.map((name, i) =>
    toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1, 2, 3, 4].map((n) => from + n * step) },
        { name, type: FieldType.number, values: [20, 30, 25, 20].map((value) => value + i) },
      ],
    })
  );
const slices = (names = ['a', 'b', 'c', 'd']) => [
  toDataFrame({
    fields: names.map((name) => ({ name, type: FieldType.number, values: [name.charCodeAt(0) - 90] })),
  }),
];
const tree = () => [
  toDataFrame({
    fields: [
      { name: 'region', type: FieldType.string, values: ['eu', 'eu', 'us', 'us'] },
      { name: 'service', type: FieldType.string, values: ['api', 'db', 'web', 'cache'] },
      { name: 'value', type: FieldType.number, values: [10, 20, 30, 40] },
    ],
  }),
];

const PANELS: Record<string, Panel> = {
  'circular graph': {
    seriesType: 'graph',
    family: 'relations',
    frames: relations,
    options: { relationsLayout: 'circular' },
  },
  'force graph': { seriesType: 'graph', family: 'relations', frames: relations, options: { relationsLayout: 'force' } },
  chord: { seriesType: 'chord', family: 'relations', frames: relations },
  sankey: { seriesType: 'sankey', family: 'relations', frames: relations },
  radar: { seriesType: 'radar', family: 'multivariate', frames: rows },
  parallel: { seriesType: 'parallel', family: 'multivariate', frames: rows },
  sunburst: { seriesType: 'sunburst', family: 'hierarchy', frames: tree },
  river: { seriesType: 'themeRiver', family: 'stream', frames: layers, options: { [streamEmphasisFocusPath]: 'self' } },
  'stream bubbles': {
    seriesType: 'themeRiver',
    family: 'stream',
    frames: layers,
    options: { [streamEmphasisFocusPath]: 'self', [streamChartTypePath]: 'bubble' },
  },
  pie: {
    seriesType: 'pie',
    family: 'part-to-whole',
    frames: slices,
    options: { emphasisFocus: 'self', reduceOptions: { values: false, calcs: ['sum'] } },
  },
};
const CASES = Object.entries(PANELS);

interface MarkEl {
  hoverState?: number;
  parent?: MarkEl;
  __hostTarget?: MarkEl;
}
interface SeriesData {
  eachItemGraphicEl: (visit: (el: MarkEl, dataIndex: number) => void) => void;
  getName: (dataIndex: number) => string;
}
interface Internals {
  getModel: () => {
    getSeries: () => Array<{ name: string; getData: () => SeriesData; getLayerSeries?: () => Array<{ name: string }> }>;
  };
}

const elements = (chart: EChartsType) => chart.getZr().storage.getDisplayList(true) as unknown as MarkEl[];
const DIMMED = 1;
const EMPHASIS = 2;
const count = (chart: EChartsType, state: number) =>
  elements(chart).filter(({ hoverState }) => hoverState === state).length;

/** The names of the marks with an element in the emphasis state. */
const emphasised = (chart: EChartsType) => {
  const names = new Set<string>();
  const marks = new Map<MarkEl, string>();
  for (const series of (chart as unknown as Internals).getModel().getSeries()) {
    const data = series.getData();
    // The items of a theme river are the points of its layers, and its marks are the layers.
    const layers = series.getLayerSeries?.();
    data.eachItemGraphicEl((el, index) =>
      marks.set(el, `${series.name} ${layers ? layers[index].name : data.getName(index)}`)
    );
  }
  for (const el of elements(chart).filter(({ hoverState }) => hoverState === EMPHASIS)) {
    for (let at: MarkEl | undefined = el; at; at = at.parent ?? at.__hostTarget) {
      const name = marks.get(at);
      if (name != null) {
        names.add(name);
      }
    }
  }
  return [...names];
};

/** A pixel at which the pointer dims other marks and does not emphasise `not`, searched on the drawn chart. */
const findFocusPoint = async (chart: EChartsType, not?: string): Promise<[number, number]> => {
  let last: unknown;
  for (let y = 10; y < chart.getHeight(); y += 8) {
    for (let x = 10; x < chart.getWidth(); x += 8) {
      const target = chart.getZr().findHover(x, y)?.target;
      if (target == null || target === last) {
        continue;
      }
      last = target;
      await dispatch(chart, 'mousemove', x, y);
      const names = emphasised(chart);
      if (count(chart, DIMMED) > 0 && names.length > 0 && !names.includes(not ?? '') && tooltipText() !== '') {
        return [x, y];
      }
    }
  }
  throw new Error('No mark dims the other marks');
};

const renderPanel = async ({ seriesType, family, frames, options }: Panel) => {
  const ui = (data: DataFrame[]) =>
    getComponent(
      data,
      seriesType,
      { animation: { enabled: false }, editorMode: 'advanced', ...options },
      undefined,
      undefined,
      family
    );
  const { container, rerender } = render(ui(frames()));
  const chart = getChart(container).chart!;
  await waitForFinished(chart);
  const refresh = async (data = frames()) => {
    rerender(ui(data));
    await act(() => new Promise((resolve) => setTimeout(resolve, DISPATCH_SETTLE_MS)));
  };
  return { chart, refresh };
};

const leave = (chart: EChartsType) => dispatch(chart, 'mouseout', -1, -1);
const pressEscape = () =>
  act(async () => {
    fireEvent.keyDown(document, { key: 'Escape' });
    await new Promise((resolve) => setTimeout(resolve, DISPATCH_SETTLE_MS));
  });

describe('emphasis through a refresh', () => {
  beforeEach(() => seedMathRandom());
  afterEach(() => jest.restoreAllMocks());

  it.each(CASES)('keeps the hovered mark of a %s, and dims nothing after the pointer leaves', async (_, panel) => {
    const { chart, refresh } = await renderPanel(panel);
    await findFocusPoint(chart);
    const before = { names: emphasised(chart), dimmed: count(chart, DIMMED) };

    await refresh();
    await refresh();
    expect({ names: emphasised(chart), dimmed: count(chart, DIMMED) }).toEqual(before);

    await leave(chart);
    expect([count(chart, DIMMED), count(chart, EMPHASIS)]).toEqual([0, 0]);
  });

  it.each(CASES)('keeps the pinned mark of a %s until the tooltip closes', async (_, panel) => {
    const { chart, refresh } = await renderPanel(panel);
    await clickAt(chart, ...(await findFocusPoint(chart)));
    const before = { names: emphasised(chart), dimmed: count(chart, DIMMED) };
    await leave(chart);

    await refresh();
    expect(tooltipText()).not.toBe('');
    expect({ names: emphasised(chart), dimmed: count(chart, DIMMED) }).toEqual(before);

    await pressEscape();
    expect([count(chart, DIMMED), count(chart, EMPHASIS)]).toEqual([0, 0]);
  });

  it.each(CASES)('ends the emphasis of a %s when the pointer goes to an empty part', async (_, panel) => {
    const { chart, refresh } = await renderPanel(panel);
    await findFocusPoint(chart);
    await refresh();

    await dispatch(chart, 'mousemove', 1, 1);
    expect([count(chart, DIMMED), count(chart, EMPHASIS)]).toEqual([0, 0]);
  });

  it.each(CASES)('moves the emphasis of a %s to the next mark, as with no refresh', async (_, panel) => {
    const { chart, refresh } = await renderPanel(panel);
    const first = await findFocusPoint(chart);
    const [firstName] = emphasised(chart);
    const second = await findFocusPoint(chart, firstName);
    const expected = { names: emphasised(chart), dimmed: count(chart, DIMMED) };

    await dispatch(chart, 'mousemove', ...first);
    await refresh();
    await dispatch(chart, 'mousemove', ...second);
    expect({ names: emphasised(chart), dimmed: count(chart, DIMMED) }).toEqual(expected);

    await leave(chart);
    expect([count(chart, DIMMED), count(chart, EMPHASIS)]).toEqual([0, 0]);
  });

  it('leaves no emphasis on the last mark of a force graph that does not dim', async () => {
    const force = PANELS['force graph'];
    const { chart, refresh } = await renderPanel({
      ...force,
      options: { ...force.options, relationsFocusAdjacency: false },
    });
    await dispatch(chart, 'mousemove', ...markPoint(chart, 'node', 0));
    const [first] = emphasised(chart);
    await refresh();
    expect(emphasised(chart)).toEqual([first]);

    await dispatch(chart, 'mousemove', ...markPoint(chart, 'node', 5));
    expect(emphasised(chart)).toHaveLength(1);
    expect(emphasised(chart)).not.toEqual([first]);
  });

  it.each([
    ['the same nodes', ['a', 'b', 'c']],
    ['the nodes in another order', ['c', 'b', 'a']],
  ])('keeps the hidden edge values of a hovered node with %s', async (_, ids) => {
    const nodes = toDataFrame({
      name: 'nodes',
      fields: [
        { name: 'id', type: FieldType.string, values: ids },
        { name: 'mainstat', type: FieldType.number, values: [1, 2, 3] },
      ],
    });
    const { chart, refresh } = await renderPanel({
      seriesType: 'graph',
      family: 'relations',
      frames: () => asPipelineWould([overlappingNodesFrame, overlappingEdgesFrame]),
      options: { relationsLayout: 'circular', relationsShowEdgeValues: true },
    });
    const values = () =>
      chart
        .getZr()
        .storage.getDisplayList(true)
        .flatMap(({ style }) => ('text' in style ? [String(style.text)] : []))
        .filter((text) => overlappingValues.includes(text))
        .sort();
    expect(values()).toHaveLength(1);
    await dispatch(chart, 'mousemove', ...markPoint(chart, 'node', 0));
    expect(values()).toEqual(overlappingValues);

    await refresh(asPipelineWould([nodes, overlappingEdgesFrame]));
    expect(values()).toEqual(overlappingValues);

    await leave(chart);
    expect(values()).toHaveLength(1);
  });

  it.each([
    ['slice', 'pie', slices(['d', 'c', 'b', 'a'])],
    ['layer', 'river', layers(['new', 'a', 'b', 'c'])],
    ['row', 'stream bubbles', layers(['new', 'a', 'b', 'c'])],
  ])('follows the hovered %s of a %s when the new data moves it', async (_, panel, newData) => {
    const { chart, refresh } = await renderPanel(PANELS[panel]);
    await findFocusPoint(chart);
    const names = emphasised(chart);
    expect(names).toHaveLength(1);

    await refresh(newData);
    expect(emphasised(chart)).toEqual(names);
  });

  it('gives the emphasis of a pinned slice that is gone to no other slice, through more than one refresh', async () => {
    const { chart, refresh } = await renderPanel(PANELS.pie);
    await clickAt(chart, ...(await findFocusPoint(chart)));
    const [name] = emphasised(chart);
    await leave(chart);
    const text = tooltipText();
    // The slice `e` takes the index of the pinned slice.
    const replaced = slices(['a', 'b', 'c', 'd'].map((slice) => (name.endsWith(` ${slice}`) ? 'e' : slice)));

    for (let i = 0; i < 3; i++) {
      await refresh(replaced);
      expect(emphasised(chart)).toEqual([]);
      expect(count(chart, DIMMED)).toBe(0);
      expect(tooltipText()).toBe(text);
    }

    await pressEscape();
    expect([count(chart, DIMMED), count(chart, EMPHASIS)]).toEqual([0, 0]);
  });

  it('dims nothing when the new data does not have the hovered slice', async () => {
    const { chart, refresh } = await renderPanel(PANELS.pie);
    await findFocusPoint(chart);
    const [name] = emphasised(chart);
    const kept = ['a', 'b', 'c', 'd'].filter((slice) => !name.endsWith(` ${slice}`));
    expect(kept).toHaveLength(3);

    await refresh(slices(kept));
    expect([count(chart, DIMMED), count(chart, EMPHASIS)]).toEqual([0, 0]);
  });
});
