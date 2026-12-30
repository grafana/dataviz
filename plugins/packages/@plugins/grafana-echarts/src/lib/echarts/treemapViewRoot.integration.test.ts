import { type TreemapSeriesOption } from 'echarts';
import { type EChartsType, init } from 'lib/echarts/echarts';
import { type TreemapViewRoot } from 'lib/echarts/extensions/treemapViewRoot';
import { registerTestFamily } from 'test/registerTestFamily';
import { tileBox } from 'test/treemap';

registerTestFamily('hierarchy');

// ECharts draws a view root only when it has laid out each node on the way down to it. It does not lay out the nodes
// below `leafDepth`, and the tiles smaller than `visibleMin` (10 px2). `registerTreemapViewRoot` draws each root.
// https://echarts.apache.org/en/api.html#action.treemap.treemapRootToNode

type Item = NonNullable<TreemapSeriesOption['data']>[number];

/** A chain of nodes from `n0` to `n29`. */
const chain = (level = 0): Item => ({
  id: `n${level}`,
  name: `n${level}`,
  value: 100,
  children: level < 29 ? [chain(level + 1)] : [],
});

/** At the top level, `small` has 0.12 px2 of the 120,000 px2. */
const smallTile: Item[] = [
  { id: 'big', name: 'big', value: 999_999 },
  { id: 'small', name: 'small', value: 1, children: [{ id: 'leaf', name: 'leaf', value: 1 }] },
];

const WHOLE_CHART = { x: 0, y: 0, width: 400, height: 300 };

describe('registerTreemapViewRoot', () => {
  let dom: HTMLDivElement;
  let chart: EChartsType;

  beforeEach(() => {
    dom = document.createElement('div');
    document.body.appendChild(dom);
    chart = init(dom, undefined, { renderer: 'canvas', width: 400, height: 300 });
  });

  afterEach(() => {
    chart.dispose();
    dom.remove();
  });

  const setTreemap = (option: TreemapSeriesOption & TreemapViewRoot) => {
    const series: TreemapSeriesOption = {
      type: 'treemap',
      animation: false,
      breadcrumb: { show: false },
      upperLabel: { show: true },
      levels: [{ upperLabel: { show: false } }],
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      ...option,
    };
    chart.setOption({ series: [series] }, { notMerge: true });
  };
  const setRoot = (targetNodeId: string) =>
    chart.dispatchAction({ type: 'treemapRootToNode', seriesIndex: 0, targetNodeId });

  it.each([1, 5, 10])('starts at a root below the first %i levels', (leafDepth) => {
    setTreemap({ data: [chain()], leafDepth, viewRootId: 'n15' });

    expect(tileBox(chart, 'n14')).toBeUndefined();
    expect(tileBox(chart, 'n15')).toEqual(WHOLE_CHART);
    expect(tileBox(chart, `▶ n${15 + leafDepth}`)).toBeDefined();
  });

  it('starts at a root with a tile that is too small for the top level', () => {
    setTreemap({ data: smallTile });
    expect(tileBox(chart, 'big')).toBeDefined();
    expect(tileBox(chart, 'small')).toBeUndefined();

    setTreemap({ data: smallTile, viewRootId: 'small' });
    expect(tileBox(chart, 'big')).toBeUndefined();
    expect(tileBox(chart, 'small')).toEqual(WHOLE_CHART);
    expect(tileBox(chart, 'leaf')).toBeDefined();
  });

  it('keeps the root that an action sets after the start, until the next option', () => {
    setTreemap({ data: [chain()], leafDepth: 5, viewRootId: 'n15' });

    for (const root of ['n2', 'n25']) {
      setRoot(root);
      expect(tileBox(chart, root)).toEqual(WHOLE_CHART);
      chart.resize({ height: 200 });
      expect(tileBox(chart, root)).toEqual({ ...WHOLE_CHART, height: 200 });
      chart.resize({ height: 300 });
    }

    setTreemap({ data: [chain()], leafDepth: 5 });
    expect(tileBox(chart, 'n25')).toBeUndefined();
    expect(tileBox(chart, 'n0')).toEqual(WHOLE_CHART);
  });

  it('starts at the top when the data does not have the node', () => {
    setTreemap({ data: [chain()], leafDepth: 5, viewRootId: 'other' });

    expect(tileBox(chart, 'n0')).toEqual(WHOLE_CHART);
  });
});
