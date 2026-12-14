import { colorManipulator } from '@grafana/data';
import { type CustomSeriesOption } from 'echarts';
import { type ECElementEvent } from 'echarts/core';
import { type ChartViewport } from 'lib/echarts/charts/types';
import { type HierarchyData, type HierarchyNode } from 'lib/echarts/converters/hierarchy';
import {
  type HierarchySeriesContext,
  hierarchyLabel,
  hierarchyTooltip,
  makeHierarchyColorResolver,
} from 'lib/echarts/options/hierarchy';
import { resolveContrastLabelColor } from 'lib/echarts/options/labels';
import { type HierarchyTreeItem } from 'lib/echarts/tooltip/types';

const FLAME_GRAPH_SERIES_ID = 'flamegraph';
const ROW_HEIGHT = 22;
const MAX_CHART_HEIGHT = 16_000;
const FRAME_GAP = 1;
const MIN_FRAME_WIDTH = 0.5;
const MUTED_FRAME_WIDTH = 10;
const MIN_LABEL_WIDTH = 20;
const LABEL_PADDING = 4;
const ANCESTOR_OPACITY = 0.6;

interface FlameFrame {
  id: string;
  node: HierarchyNode;
  index: number;
  start: number;
  value: number;
}

interface Bar {
  shape: { x: number; y: number; width: number; height: number };
  fill: string;
  opacity: number;
  text?: string;
}

function placeFrames(nodes: HierarchyNode[] = [], start = 0, parentId = '', hidden?: Set<string>): FlameFrame[] {
  const repeats = new Map<string, number>();
  const frames: FlameFrame[] = [];
  let next = start;
  nodes.forEach((node, index) => {
    if (hidden?.has(node.name)) {
      return;
    }
    const repeat = repeats.get(node.name) ?? 0;
    repeats.set(node.name, repeat + 1);
    const value = node.value != null && node.value > 0 ? node.value : 0;
    frames.push({ id: `${parentId}${JSON.stringify([node.name, repeat])}`, node, index, start: next, value });
    next += value;
  });
  return frames;
}

function findFrame(roots: FlameFrame[], id?: string): FlameFrame | undefined {
  let frames = roots;
  while (id !== undefined && frames.length > 0) {
    const frame = frames.find((candidate) => id.startsWith(candidate.id));
    if (!frame || frame.id === id) {
      return frame;
    }
    frames = placeFrames(frame.node.children, frame.start, frame.id);
  }
  return undefined;
}

function resolveView(data: HierarchyData, hiddenRoots?: Set<string>, viewRoot?: string) {
  const roots = placeFrames(data.roots, 0, '', hiddenRoots);
  const onlyRoot = roots.length === 1 ? roots[0] : undefined;
  const found = findFrame(roots, viewRoot);
  const focused = found && found.value > 0 ? found : onlyRoot;
  return {
    roots,
    focused,
    isZoomed: focused !== onlyRoot,
    start: focused?.start ?? 0,
    value: focused?.value ?? roots.reduce((sum, root) => sum + root.value, 0),
  };
}

export function getFlameGraphViewport(
  data: HierarchyData,
  hiddenRoots?: Set<string>,
  viewRoot?: string
): ChartViewport {
  const { roots, isZoomed } = resolveView(data, hiddenRoots, viewRoot);
  let levels = 0;
  for (let row = roots.map(({ node }) => node); row.length > 0; row = row.flatMap((node) => node.children ?? [])) {
    levels++;
  }
  return { minHeight: Math.min(levels * ROW_HEIGHT, MAX_CHART_HEIGHT), isZoomed };
}

export function flameGraphFrameId(params: ECElementEvent): string | undefined {
  const data: unknown = params.seriesId === FLAME_GRAPH_SERIES_ID ? params.data : undefined;
  return data != null && typeof data === 'object' && 'id' in data && typeof data.id === 'string' ? data.id : undefined;
}

export function getFlameGraphSeries(
  data: HierarchyData,
  ctx: HierarchySeriesContext,
  width: number,
  viewRoot?: string
): CustomSeriesOption {
  const { theme } = ctx;
  const view = resolveView(data, ctx.hiddenRoots, viewRoot);
  const scale = view.value > 0 ? width / view.value : 0;
  const resolveColor = makeHierarchyColorResolver(theme, ctx.fieldConfig, ctx.valueFields?.[0]);
  const mutedColor = colorManipulator.emphasize(theme.colors.background.secondary, 0.1);
  const label = hierarchyLabel(data, ctx);
  const items: HierarchyTreeItem[] = [];
  const bars: Bar[] = [];

  const addFrames = (frames: FlameFrame[], depth: number, parentColor: string, parentValue?: number) => {
    for (const { id, node, index, start, value } of frames) {
      const { name, self, sourceRowIndex, sourceFieldIndex } = node;
      const left = (start - view.start) * scale;
      const x = Math.max(0, left);
      const visibleWidth = Math.min(width, left + value * scale) - x;
      if (visibleWidth < MIN_FRAME_WIDTH) {
        continue;
      }
      const color = resolveColor(name, node.value, index, depth) ?? parentColor;
      const muted = visibleWidth <= MUTED_FRAME_WIDTH;
      const gap = muted ? 0 : FRAME_GAP;
      const fill = muted ? mutedColor : color;
      const isViewRoot = id === view.focused?.id;
      const hasLabel = label?.show !== false && visibleWidth - gap >= MIN_LABEL_WIDTH;
      bars.push({
        shape: { x: x + gap / 2, y: depth * ROW_HEIGHT, width: visibleWidth - gap, height: ROW_HEIGHT - FRAME_GAP },
        fill,
        opacity: !isViewRoot && view.focused?.id.startsWith(id) ? ANCESTOR_OPACITY : 1,
        text: hasLabel ? (label?.formatter?.({ name, value }) ?? name).replace(/\s+/g, ' ') : undefined,
      });
      const itemId = isViewRoot ? undefined : id;
      const itemStyle = { color: fill };
      items.push({ id: itemId, name, value, self, parentValue, sourceRowIndex, sourceFieldIndex, itemStyle });
      addFrames(placeFrames(node.children, start, id), depth + 1, color, value);
    }
  };
  addFrames(view.roots, 0, mutedColor);

  return {
    id: FLAME_GRAPH_SERIES_ID,
    type: 'custom',
    coordinateSystem: 'none',
    progressive: 0,
    zlevel: ctx.options.zLevel?.series,
    data: items,
    renderItem: ({ dataIndex }) => {
      const { shape, fill, opacity, text } = bars[dataIndex];
      const rect = { type: 'rect' as const, shape, style: { fill, opacity } };
      if (text === undefined) {
        return rect;
      }
      return {
        type: 'group',
        children: [
          rect,
          {
            type: 'text',
            silent: true,
            z2: 1,
            style: {
              x: shape.x + LABEL_PADDING,
              y: shape.y + shape.height / 2,
              text,
              fill: resolveContrastLabelColor(theme, fill),
              font: `12px ${theme.typography.fontFamily}`,
              verticalAlign: 'middle',
              width: shape.width - 2 * LABEL_PADDING,
              overflow: 'truncate',
              ellipsis: '',
            },
          },
        ],
      };
    },
    tooltip: hierarchyTooltip(data, ctx),
  };
}
