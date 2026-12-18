import { type FieldConfigSource } from '@grafana/data';
import { type ECElementEvent } from 'echarts/core';
import { type ChartContext } from 'lib/echarts/charts/types';
import { type EChartsType } from 'lib/echarts/echarts';

import { type MarkPosition, setMarkPositionsConfig } from 'lib/grafana/fields/seriesConfig';
import { useEffect, useRef } from 'react';
import { type PanelOptions } from 'types';

import { type RelationsNodeItem } from 'lib/echarts/relations/tooltip/types';
import { readLiveRelationsView } from 'lib/echarts/relations/options/view';

/** Wait time before an interaction is saved, in milliseconds. */
const PERSIST_DEBOUNCE_MS = 400;

/** Relations panels render one series. */
const SERIES_INDEX = 0;

interface Options {
  chartContext: ChartContext;
  onFieldConfigChange: (fieldConfig: FieldConfigSource) => void;
  onOptionsChange: (options: PanelOptions) => void;
}

/** A relations node item as it comes back off an ECharts element event. */
function asNodeItem(value: unknown): RelationsNodeItem | undefined {
  return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
    ? // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- narrowed above
      (value as RelationsNodeItem)
    : undefined;
}

export function useRelationsPersistence(
  chart: EChartsType | null,
  { chartContext, onFieldConfigChange, onOptionsChange }: Options
): void {
  // Keep handlers stable during data refreshes.
  const latest = useRef({ chartContext, onFieldConfigChange, onOptionsChange });
  useEffect(() => {
    latest.current = { chartContext, onFieldConfigChange, onOptionsChange };
  }, [chartContext, onFieldConfigChange, onOptionsChange]);

  useEffect(() => {
    if (!chart) {
      return;
    }
    const zr = chart.getZr();
    let positionTimer: ReturnType<typeof setTimeout> | null = null;
    let viewTimer: ReturnType<typeof setTimeout> | null = null;
    /** Positions that a burst of dragNode actions awaits one write. */
    const pendingPositions = new Map<string, MarkPosition>();

    const persistPositions = (positions: ReadonlyMap<string, MarkPosition>) => {
      const { chartContext: ctx, onFieldConfigChange: write } = latest.current;
      if (positions.size === 0) {
        return;
      }
      write(setMarkPositionsConfig(ctx.fieldConfig, positions));
    };

    /** Coalesce a burst of dragNode actions into one write of every dragged node. */
    const schedulePositions = () => {
      if (positionTimer != null) {
        clearTimeout(positionTimer);
      }
      positionTimer = setTimeout(() => {
        positionTimer = null;
        const positions = new Map(pendingPositions);
        pendingPositions.clear();
        persistPositions(positions);
      }, PERSIST_DEBOUNCE_MS);
    };

    /** Coalesce a burst of roam events into one view write with the latest options. */
    const scheduleView = (view: { zoom?: number | null; center?: [number, number] | null }) => {
      if (viewTimer != null) {
        clearTimeout(viewTimer);
      }
      viewTimer = setTimeout(() => {
        viewTimer = null;
        const { chartContext: ctx, onOptionsChange: write } = latest.current;
        if (ctx.options.relationsRememberView !== true || chart.isDisposed()) {
          return;
        }
        write({
          ...ctx.options,
          ...(view.zoom != null ? { relationsViewZoom: view.zoom } : {}),
          ...(view.center != null ? { relationsViewCenter: view.center } : {}),
        });
      }, PERSIST_DEBOUNCE_MS);
    };

    /** The graph drag, reconstructed. */
    let grabbed: { id: string; from: RelationsNodeItem; pointer: [number, number] } | null = null;

    const onMouseDown = (params: ECElementEvent) => {
      grabbed = null;
      if (latest.current.chartContext.options.relationsDraggable !== true) {
        return;
      }
      const item = params.dataType === 'edge' ? undefined : asNodeItem(params.data);
      // Only a fixed graph reads stored `x` and `y` coordinates.
      if (item?.x == null || item.y == null || params.event == null) {
        return;
      }
      grabbed = { id: item.id, from: item, pointer: [params.event.offsetX, params.event.offsetY] };
    };

    const onDragEnd = (event: { offsetX: number; offsetY: number }) => {
      const grab = grabbed;
      grabbed = null;
      if (grab == null || chart.isDisposed()) {
        return;
      }
      const from = chart.convertFromPixel({ seriesIndex: SERIES_INDEX }, grab.pointer);
      const to = chart.convertFromPixel({ seriesIndex: SERIES_INDEX }, [event.offsetX, event.offsetY]);
      if (!Array.isArray(from) || !Array.isArray(to)) {
        return;
      }
      // Save all positions because the fixed layout seeds unpinned nodes again.
      const positions = readNodePositions(chart);
      positions.set(grab.id, {
        x: (grab.from.x ?? 0) + (to[0] - from[0]),
        y: (grab.from.y ?? 0) + (to[1] - from[1]),
      });
      persistPositions(positions);
    };

    /** Handle the ECharts sankey node-drag action. */
    const onDragNode = (payload: unknown) => {
      const { chartContext: ctx } = latest.current;
      if (ctx.seriesType !== 'sankey' || ctx.options.relationsDraggable !== true) {
        return;
      }
      if (typeof payload !== 'object' || payload === null) {
        return;
      }
      const dataIndex: unknown = 'dataIndex' in payload ? payload.dataIndex : undefined;
      const localX: unknown = 'localX' in payload ? payload.localX : undefined;
      const localY: unknown = 'localY' in payload ? payload.localY : undefined;
      if (typeof dataIndex !== 'number' || typeof localX !== 'number' || typeof localY !== 'number') {
        return;
      }
      const id = readNodeIdAt(chart, dataIndex);
      if (id != null) {
        pendingPositions.set(id, { x: localX, y: localY });
        schedulePositions();
      }
    };

    /** Save pan and zoom changes. */
    const onRoam = () => {
      const { chartContext: ctx } = latest.current;
      if (ctx.options.relationsRememberView !== true || chart.isDisposed()) {
        return;
      }
      const view = readLiveRelationsView(chart);
      if (view == null) {
        return;
      }
      scheduleView(view);
    };

    chart.on('mousedown', onMouseDown);
    chart.on('dragnode', onDragNode);
    chart.on('graphroam', onRoam);
    chart.on('sankeyroam', onRoam);
    zr.on('dragend', onDragEnd);

    return () => {
      if (positionTimer != null) {
        clearTimeout(positionTimer);
      }
      if (viewTimer != null) {
        clearTimeout(viewTimer);
      }
      pendingPositions.clear();
      if (!chart.isDisposed()) {
        chart.off('mousedown', onMouseDown);
        chart.off('dragnode', onDragNode);
        chart.off('graphroam', onRoam);
        chart.off('sankeyroam', onRoam);
        zr.off('dragend', onDragEnd);
      }
    };
  }, [chart]);
}

/** The rendered series' node items, read back off the merged option. */
function readNodeItems(chart: EChartsType): unknown[] {
  const series: unknown = chart.getOption()?.series;
  const first: unknown = Array.isArray(series) ? series[SERIES_INDEX] : undefined;
  if (typeof first !== 'object' || first === null || !('data' in first)) {
    return [];
  }
  const data: unknown = first.data;
  return Array.isArray(data) ? data : [];
}

/** The mark id at a node index of the rendered series, read back off the option. */
function readNodeIdAt(chart: EChartsType, dataIndex: number): string | undefined {
  return asNodeItem(readNodeItems(chart)[dataIndex])?.id;
}

/** Every node's position as the option currently states it, keyed by mark id. */
function readNodePositions(chart: EChartsType): Map<string, MarkPosition> {
  const positions = new Map<string, MarkPosition>();
  for (const item of readNodeItems(chart)) {
    const node = asNodeItem(item);
    if (node != null && typeof node.x === 'number' && typeof node.y === 'number') {
      positions.set(node.id, { x: node.x, y: node.y });
    }
  }
  return positions;
}
