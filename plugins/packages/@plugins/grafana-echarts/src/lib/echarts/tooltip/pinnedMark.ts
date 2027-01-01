import { type ECElementEvent } from 'echarts/core';
import type SeriesData from 'echarts/types/src/data/SeriesData';
import {
  type CallbackDataParams,
  type ParsedValue,
  type SeriesDataType,
  type SeriesTooltipOption,
} from 'echarts/types/src/util/types';
import { type EChartsType } from 'lib/echarts/echarts';
import { getSeries, type LiveSeries } from 'lib/echarts/liveMark';
import { isSymbolSeriesType } from 'lib/echarts/options/cartesian';
import { getModel, type Rect } from 'lib/echarts/plotArea';
import { readLiveForceLayout } from 'lib/echarts/relations/options/forcePositions';
import { type TooltipSource } from './types';

export type MarkTarget = Pick<ECElementEvent, 'seriesIndex' | 'dataIndex' | 'dataType'>;

type PinnableSeries = LiveSeries & {
  get(path: 'tooltip', ignoreParent: true): SeriesTooltipOption | undefined;
  getDataParams(
    index: number,
    dataType: SeriesDataType | undefined,
    element: ReturnType<SeriesData['getItemGraphicEl']>
  ): CallbackDataParams & { info?: TooltipSource };
};

export interface LiveMark {
  series: PinnableSeries;
  data: SeriesData;
  index: number;
  target: MarkTarget & { dataIndex: number };
}

export interface PinnedMark {
  seriesId: string;
  dataType: MarkTarget['dataType'];
  row: number;
  name?: string;
  base?: ParsedValue;
  values: ParsedValue[];
}

const UNNAMED_ID_PREFIX = 'e\0\0';

const toEdgeType = (dataType: MarkTarget['dataType']) => (dataType === 'edge' ? dataType : undefined);

const getAllRows = (series: LiveSeries, dataType: MarkTarget['dataType']): SeriesData =>
  dataType === 'edge' ? series.getData(dataType) : series.getRawData();

const getBaseAxis = (series: LiveSeries) => series.coordinateSystem?.getBaseAxis?.();

function getBaseReader(series: LiveSeries, rows: SeriesData): (row: number) => ParsedValue | undefined {
  const axis = getBaseAxis(series);
  const dim = axis && rows.mapDimension(axis.dim);
  return (row) => (dim === undefined ? undefined : rows.get(dim, row));
}

export function getBaseValue({ series, data, index }: LiveMark): number {
  return Number(getBaseReader(series, data)(index));
}

export function locateMark(chart: EChartsType, { seriesIndex, dataIndex, dataType }: MarkTarget): LiveMark | undefined {
  const series = getSeries(chart).find((model) => model.seriesIndex === seriesIndex);
  if (series == null || dataIndex == null) {
    return undefined;
  }
  const data = series.getData(toEdgeType(dataType));
  const index = series.getLayerSeries ? dataIndex : data.indexOfRawIndex(dataIndex);
  return { series, data, index, target: { seriesIndex, dataIndex, dataType } };
}

export function identifyMark({ series, target: { dataIndex: row, dataType } }: LiveMark): PinnedMark {
  const mark = { seriesId: series.id, dataType, row };
  if (series.getLayerSeries) {
    return { ...mark, name: series.getLayerSeries()[row]?.name, values: [] };
  }
  const rows = getAllRows(series, dataType);
  const id = rows.getId(row);
  return id.startsWith(UNNAMED_ID_PREFIX)
    ? { ...mark, base: getBaseReader(series, rows)(row), values: rows.getValues(row) }
    : { ...mark, name: id, values: [] };
}

function findNearestTime(times: number[], time: number): number | undefined {
  let before = -Infinity;
  let after = Infinity;
  for (const other of times) {
    before = other <= time ? Math.max(before, other) : before;
    after = other >= time ? Math.min(after, other) : after;
  }
  if (before === -Infinity || after === Infinity) {
    return undefined;
  }
  return time - before <= after - time ? before : after;
}

function findRow(series: LiveSeries, { dataType, row: lastRow, name, base, values }: PinnedMark): number | undefined {
  const rows = getAllRows(series, dataType);
  const axis = series.subType === 'custom' ? undefined : getBaseAxis(series);
  const drawn = Array.from({ length: rows.count() }, (_, row) => row).filter((row) => !axis || rows.hasValue(row));
  if (name !== undefined) {
    return drawn.find((row) => rows.getId(row) === name);
  }
  const readBase = getBaseReader(series, rows);
  const rowsAt = (value: unknown) => drawn.filter((row) => Object.is(readBase(row), value));
  let candidates = rowsAt(base);
  if (candidates.length === 0 && axis?.type === 'time') {
    const times = drawn.map((row) => Number(readBase(row)));
    candidates = rowsAt(findNearestTime(times, Number(base)));
  }
  const countSame = (row: number) => rows.getValues(row).filter((value, dim) => Object.is(value, values[dim])).length;
  return candidates.sort((a, b) => countSame(b) - countSame(a) || Math.abs(a - lastRow) - Math.abs(b - lastRow))[0];
}

function findDrawnRow(data: SeriesData, row: number): number {
  if (data.indexOfRawIndex(row) >= 0) {
    return row;
  }
  let nearest = -Infinity;
  for (let index = 0; index < data.count(); index++) {
    const drawn = data.getRawIndex(index);
    nearest = Math.abs(drawn - row) < Math.abs(nearest - row) ? drawn : nearest;
  }
  return nearest;
}

export function findPinnedMark(chart: EChartsType, mark: PinnedMark): LiveMark | undefined {
  const series = getSeries(chart).find(({ id }) => id === mark.seriesId);
  if (series == null) {
    return undefined;
  }
  const { seriesIndex } = series;
  const { dataType } = mark;
  if (series.getLayerSeries) {
    const dataIndex = series.getLayerSeries().findIndex(({ name }) => name === mark.name);
    return dataIndex < 0 ? undefined : locateMark(chart, { seriesIndex, dataIndex, dataType });
  }
  const row = findRow(series, mark);
  if (row === undefined) {
    return undefined;
  }
  return locateMark(chart, {
    seriesIndex,
    dataIndex: findDrawnRow(series.getData(toEdgeType(dataType)), row),
    dataType,
  });
}

function getDrawnDimension(data: SeriesData, name: string) {
  const dim = data.mapDimension(name);
  return dim === data.getCalculationInfo('stackedDimension') ? data.getCalculationInfo('stackResultDimension') : dim;
}

function getDataPoint({ series, data, index }: LiveMark): number[] | undefined {
  const { coordinateSystem, subType } = series;
  const isOnAxes = coordinateSystem?.type === 'cartesian2d' || coordinateSystem?.type === 'single';
  if (!isOnAxes || (data.getItemGraphicEl(index) && !isSymbolSeriesType(subType))) {
    return undefined;
  }
  const dims = coordinateSystem.dimensions.map((name) => getDrawnDimension(data, name));
  return coordinateSystem.dataToPoint(data.getValues(dims, index));
}

export function getMarkBox(mark: LiveMark): Rect | undefined {
  const point = getDataPoint(mark);
  if (point) {
    return { x: point[0], y: point[1], width: 0, height: 0 };
  }
  const element = mark.data.getItemGraphicEl(mark.index);
  const box = element?.getBoundingRect().clone();
  const transform = element?.getComputedTransform();
  if (box && transform) {
    box.applyTransform(transform);
  }
  return box;
}

export function isAnimating(chart: EChartsType): boolean {
  const { animation, storage } = chart.getZr();
  let isRunning = false;
  if (!animation.isFinished()) {
    storage.traverse(({ animators }) => {
      isRunning ||= animators.some((animator) => !animator.getLoop());
    });
  }
  return isRunning;
}

export const isMoving = (chart: EChartsType): boolean =>
  readLiveForceLayout(chart).isLayouting === true || isAnimating(chart);

export function isOnMark(chart: EChartsType, { data, index }: LiveMark, { x, y }: Pick<Rect, 'x' | 'y'>): boolean {
  const mark = data.getItemGraphicEl(index);
  let element: NonNullable<ECElementEvent['event']>['target'] | undefined = chart.getZr().findHover(x, y)?.target;
  while (element != null && !Object.is(element, mark)) {
    element = element.__hostTarget ?? element.parent;
  }
  return element != null;
}

export function getMarkSource({ series, data, index, target }: LiveMark): TooltipSource | undefined {
  return series.getDataParams(index, toEdgeType(target.dataType), data.getItemGraphicEl(index)).info;
}

export function emitMarkTooltip(chart: EChartsType, { series, index, target }: LiveMark): void {
  const formatter = series.get('tooltip', true)?.formatter ?? getModel(chart).getComponent('tooltip')?.get('formatter');
  if (typeof formatter === 'function') {
    formatter(series.getDataParams(index, toEdgeType(target.dataType)), '');
  }
}
