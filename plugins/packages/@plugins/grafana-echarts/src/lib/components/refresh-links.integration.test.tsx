import {
  type DataFrame,
  DataTopic,
  type Field,
  type FieldDTO,
  FieldType,
  getLinksSupplier,
  type InterpolateFunction,
  LoadingState,
  toDataFrame,
} from '@grafana/data';
import { SortOrder, TooltipDisplayMode } from '@grafana/schema';
import { act, render, screen } from '@testing-library/react';
import { type EChartsType } from 'echarts';
import { streamChartTypePath } from 'editor/stream';
import { type SeriesType } from 'editor/types';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import { registerGeoChart } from 'lib/echarts/geo/chart';
import { getChart } from 'test/canvas';
import { applyTestFieldConfig } from 'test/fieldConfig';
import { registerTestBasemap } from 'test/geo';
import { leRowsFrame, matrixFrame } from 'test/heatmapCanvas';
import { defaultTimeRange, getComponent, waitForFinished } from 'test/panel';
import { crowdedEdgesFrame, crowdedNodesFrame } from 'test/relations';
import { asPipelineWould } from 'test/relationsCanvas';
import { statusGridFrame, stringsFrame } from 'test/timelineCanvas';
import { clickAt, dispatch, DISPATCH_SETTLE_MS, tooltipEl, tooltipText } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

const { Single, Multi } = TooltipDisplayMode;

interface Panel {
  seriesType: SeriesType;
  family: ChartFamily;
  frames: DataFrame[];
  annotations?: DataFrame[];
  options?: Partial<PanelOptions>;
}

const from = defaultTimeRange.from.valueOf();
const step = (defaultTimeRange.to.valueOf() - from) / 5;
const times = [1, 2, 3, 4].map((n) => from + n * step);

const frame = (...fields: FieldDTO[]) => toDataFrame({ fields });
const time: FieldDTO = { name: 'time', type: FieldType.time, values: times };
const numbers = (name: string, values: number[]): FieldDTO => ({ name, type: FieldType.number, values });
const strings = (name: string, values: string[]): FieldDTO => ({ name, type: FieldType.string, values });
const packed = (...names: string[]) =>
  frame(time, ...names.map((name, i) => numbers(name, [10 * i + 11, 10 * i + 12, 10 * i + 13, 10 * i + 14])));

const a = numbers('a', [20, 21, 22, 23]);
const b = numbers('b', [32, 33, 34, 35]);
const c = numbers('c', [44, 45, 46, 47]);
const services = strings('service', ['api', 'db', 'web']);
const profile = frame(
  numbers('level', [0]),
  numbers('value', [100]),
  numbers('self', [100]),
  strings('label', ['main'])
);
const cities = frame(
  strings('city', ['Berlin']),
  numbers('lat', [52.5]),
  numbers('lon', [13.5]),
  numbers('value', [90])
);
const geoOptions = {
  view: { id: 'coords', lat: 52.5, lon: 13.5, zoom: 4 },
  layers: [{ type: 'markers', name: 'Cities', location: { mode: 'auto' } }],
  tooltip: { mode: 'details' },
} as unknown as Partial<PanelOptions>;

const cartesian = (seriesType: SeriesType, item = frame(time, a, b, c)): Panel => ({
  seriesType,
  family: 'cartesian',
  frames: [item],
});
const heatmap: Panel = { seriesType: 'heatmap', family: 'heatmap', frames: [leRowsFrame] };
const timeline: Panel = { seriesType: 'custom', family: 'timeline', frames: [stringsFrame()] };
const history: Panel = { seriesType: 'custom', family: 'status-history', frames: [statusGridFrame()] };
const stream: Panel = {
  seriesType: 'themeRiver',
  family: 'stream',
  frames: [a, b, c].map((field) => frame(time, field)),
};
const pie: Panel = {
  seriesType: 'pie',
  family: 'part-to-whole',
  frames: [frame(services, numbers('value', [20, 30, 40]))],
  options: { reduceOptions: { values: true, calcs: [] } },
};
const radar: Panel = { seriesType: 'radar', family: 'multivariate', frames: [frame(services, a, b, c)] };
const treemap: Panel = { seriesType: 'treemap', family: 'hierarchy', frames: pie.frames };
const chord: Panel = {
  seriesType: 'chord',
  family: 'relations',
  frames: asPipelineWould([crowdedNodesFrame, crowdedEdgesFrame]),
};

const CASES: Array<[string, TooltipDisplayMode, Panel]> = [
  ['line', Single, cartesian('line')],
  ['line', Multi, cartesian('line')],
  ['bar', Single, cartesian('bar')],
  ['bar', Multi, cartesian('bar')],
  ['scatter', Single, cartesian('scatter')],
  ['candlestick', Single, cartesian('candlestick', packed('low', 'open', 'close', 'high'))],
  ['boxplot', Single, cartesian('boxplot', packed('min', 'q1', 'median', 'q3', 'max'))],
  ['heatmap', Single, heatmap],
  ['heatmap', Multi, heatmap],
  ['matrix', Single, { ...heatmap, frames: [matrixFrame], options: { heatmapLayout: 'matrix' } }],
  ['state timeline', Single, timeline],
  ['state timeline', Multi, timeline],
  ['status history', Single, history],
  ['status history', Multi, history],
  ['river', Single, stream],
  ['stream bubbles', Single, { ...stream, options: { [streamChartTypePath]: 'bubble' } }],
  ['pie', Single, pie],
  ['funnel', Single, { ...pie, seriesType: 'funnel' }],
  ['radar', Single, radar],
  ['parallel', Single, { ...radar, seriesType: 'parallel' }],
  ['treemap', Single, treemap],
  ['sunburst', Single, { ...treemap, seriesType: 'sunburst' }],
  ['flame graph', Single, { ...treemap, seriesType: 'flamegraph', frames: [profile] }],
  ['graph', Single, { ...chord, seriesType: 'graph', options: { relationsLayout: 'circular' } }],
  ['sankey', Single, { ...chord, seriesType: 'sankey' }],
  ['chord', Single, chord],
  ['geo', Single, { seriesType: 'map', family: 'geo', frames: [cities], options: geoOptions }],
];

const replaceVariables: InterpolateFunction = (text, scopedVars) => {
  const { frame, field, rowIndex = -1, calculatedValue } = scopedVars?.__dataContext?.value ?? {};
  const variables: Record<string, unknown> = {
    name: field?.name,
    time: frame?.fields.find(({ type }: Field) => type === FieldType.time)?.values[rowIndex],
    value: calculatedValue ? calculatedValue.numeric : field?.values[rowIndex],
  };
  return text.replace(/name|time|value/g, (variable) => String(variables[variable]));
};

const withLinks = (frames: DataFrame[]) => {
  const copies = frames.map((item) => ({
    ...item,
    fields: item.fields.map((field) => ({ ...field, values: [...field.values] })),
  }));
  return applyTestFieldConfig(copies).map((item) => {
    for (const field of item.fields) {
      field.config.links = [{ title: 'Open', url: '/value/name/time' }];
      field.getLinks = getLinksSupplier(item, field, {}, replaceVariables);
    }
    return item;
  });
};

const addToValues = (item: DataFrame, add: number): DataFrame => ({
  ...item,
  fields: item.fields.map((field) =>
    field.type === FieldType.number && !['level', 'lat', 'lon'].includes(field.name)
      ? { ...field, values: field.values.map((value) => value + add) }
      : field
  ),
});

const renderPanel = async (panel: Panel, mode: TooltipDisplayMode) => {
  const { seriesType, family, frames, annotations = [], options } = panel;
  let drawn: DataFrame[] = [];
  const getPanel = (next: DataFrame[]) => {
    drawn.forEach(({ fields }) => fields.forEach(({ values }) => (values.length = 0)));
    const data = {
      state: LoadingState.Done,
      series: withLinks(next),
      annotations: withLinks(annotations),
      timeRange: defaultTimeRange,
    };
    drawn = [...data.series, ...data.annotations];
    const panelOptions = { animation: { enabled: false }, tooltip: { mode, sort: SortOrder.None }, ...options };
    return getComponent([], seriesType, panelOptions, {}, { data, replaceVariables }, family);
  };
  const { container, rerender } = render(getPanel(frames));
  const chart = getChart(container).chart!;
  await waitForFinished(chart);
  let count = 0;
  const refresh = async (next?: DataFrame[]) => {
    count += 1;
    rerender(getPanel(next ?? frames.map((item) => addToValues(item, count))));
    await act(() => new Promise((resolve) => setTimeout(resolve, DISPATCH_SETTLE_MS)));
  };
  return { chart, refresh };
};

const hover = async (chart: EChartsType): Promise<[number, number]> => {
  for (const y of [0.4, 0.5, 0.65, 0.25, 0.04]) {
    for (const x of [0.5, 0.62, 0.36, 0.25]) {
      const at: [number, number] = [Math.round(chart.getWidth() * x), Math.round(chart.getHeight() * y)];
      await dispatch(chart, 'mousemove', ...at);
      if (tooltipText() !== '') {
        return at;
      }
    }
  }
  throw new Error('No item under the pointer');
};

const links = () => screen.getAllByRole('menuitem', { name: 'Open' }).map((link) => link.getAttribute('href') ?? '');
const linkValues = () => links().map((href) => decodeURIComponent(href.split('/')[1]));
const shownWords = () =>
  [...tooltipEl()!.querySelectorAll('*')]
    .filter(({ childElementCount }) => childElementCount === 0)
    .flatMap(({ textContent }) => textContent?.split(' ') ?? []);

describe('data links through a refresh', () => {
  beforeAll(() => {
    registerGeoChart();
    registerTestBasemap();
  });

  it.each(CASES)(
    'pins the links of the item that the tooltip shows, and keeps them: %s, %s',
    async (_, mode, panel) => {
      const { chart, refresh } = await renderPanel(panel, mode);
      const at = await hover(chart);
      await refresh();
      await clickAt(chart, ...at);
      expect(shownWords()).toEqual(expect.arrayContaining(linkValues()));
      const pinned = { links: links(), text: tooltipText() };

      await refresh();
      expect({ links: links(), text: tooltipText() }).toEqual(pinned);
    }
  );

  it.each([
    ['moves', [c, a, b]],
    ['removes', [a, c]],
  ])('keeps the links of the pinned series of an All tooltip when a refresh %s it', async (_, fields) => {
    const { chart, refresh } = await renderPanel(cartesian('line'), Multi);
    const [x, y] = chart.convertToPixel({ seriesIndex: 1 }, [times[1], 33]);
    await dispatch(chart, 'mousemove', x, y);
    await clickAt(chart, x, y);
    expect(links()).toEqual([`/33/b/${times[1]}`]);

    await refresh([frame(time, ...fields)]);
    expect(links()).toEqual([`/33/b/${times[1]}`]);
  });

  const events = toDataFrame({
    meta: { dataTopic: DataTopic.Annotations },
    fields: [
      { ...time, values: [times[1], times[1] + 60_000] },
      strings('title', ['Deploy', 'Rollback']),
      { name: 'tags', type: FieldType.other, values: [[], []] },
    ],
  });
  const exemplars = toDataFrame({
    name: 'exemplar',
    meta: { dataTopic: DataTopic.Annotations, custom: { resultType: 'exemplar' } },
    fields: [{ ...time, values: [times[1]] }, numbers('Value', [38]), strings('traceID', ['4bf92f'])],
  });

  it.each<[string, DataFrame, number, number, string[]]>([
    ['an annotation', events, -1, 0, ['Rollback']],
    ['a cluster of annotations', events, 1, 0, ['Deploy', 'Rollback']],
    ['an exemplar', exemplars, -1, 38, ['4bf92f']],
  ])('keeps the links of the open tooltip of %s', async (_, annotation, clustering, value, expected) => {
    const panel = { ...cartesian('bar'), annotations: [annotation], options: { annotations: { clustering } } };
    const { chart, refresh } = await renderPanel(panel, Single);
    const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [times[1], value]);
    await dispatch(chart, 'mousemove', x, y + 3);
    expect(linkValues()).toEqual(expect.arrayContaining(expected));
    const before = links();

    await refresh();
    expect(links()).toEqual(before);
    await clickAt(chart, x, y + 3);
    await refresh();
    expect(links()).toEqual(before);
  });
});
