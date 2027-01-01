import { type CallbackDataParams, type TopLevelFormatterParams } from 'echarts/types/dist/shared';
import { timeAtSingleAxisPixel } from 'lib/echarts/annotationGestures';
import { type EChartsType } from 'lib/echarts/echarts';
import { getModel, getPlotRect, isInPlotArea, plotValueAtPixel, type Rect } from 'lib/echarts/plotArea';
import {
  emitMarkTooltip,
  findPinnedMark,
  getBaseValue,
  getMarkBox,
  identifyMark,
  isOnMark,
  type LiveMark,
  locateMark,
  type MarkTarget,
  type PinnedMark,
} from './pinnedMark';

type Point = Pick<Rect, 'x' | 'y'>;

type AxisName = 'xAxis' | 'yAxis' | 'singleAxis';

interface Span {
  center: number;
  size: number;
}

interface AxisSpot {
  axis: AxisName;
  value: number;
  span: Span;
  category?: { label: string; repeat: number };
}

interface PinPlace {
  offset: Point;
  anchor: Rect | null;
}

export type TooltipPin = PinPlace & { inPlot: boolean } & (
    | { kind: 'pointer'; spot: AxisSpot; mark?: PinnedMark; value: [number, number] }
    | { kind: 'axis'; spot: AxisSpot; mark?: PinnedMark }
    | { kind: 'item'; spot?: AxisSpot; mark: PinnedMark; box?: Rect; onMark: boolean }
  );

export interface FoundPin extends PinPlace {
  mark?: LiveMark;
  span?: Span;
}

const SCAN_STEP = 4;

const clamp = (at: number, start: number, size: number) => Math.min(Math.max(at, start), start + size);

const toSpan = (start: number, size: number): Span => ({ center: start + size / 2, size });

function clampToPlot({ x, y }: Point, plot: Rect): Point {
  return { x: clamp(x, plot.x + 1, plot.width - 2), y: clamp(y, plot.y + 1, plot.height - 2) };
}

function getCategories(chart: EChartsType, axis: AxisName): string[] {
  const categories = axis === 'singleAxis' ? undefined : getModel(chart).getComponent(axis)?.getCategories();
  return (categories ?? []).map(String);
}

function getAxisSpan(chart: EChartsType, axis: AxisName, value: number, isBand: boolean): Span {
  const [center, next] = [value, value + 1].map((at) => {
    const pixel: unknown = chart.convertToPixel({ [`${axis}Index`]: 0 }, at);
    return Number(Array.isArray(pixel) ? pixel[0] : pixel);
  });
  const plot = getPlotRect(chart);
  const length = (axis === 'yAxis' ? plot?.height : plot?.width) ?? 0;
  return { center, size: isBand ? Math.abs(next - center) || length : 0 };
}

function readSpot(chart: EChartsType, axis: AxisName, value: number): AxisSpot {
  const labels = getCategories(chart, axis);
  const spot = { axis, value, span: getAxisSpan(chart, axis, value, labels.length > 0) };
  if (labels.length === 0) {
    return spot;
  }
  const label = labels[value];
  return { ...spot, category: { label, repeat: labels.slice(0, value).filter((other) => other === label).length } };
}

function findSpan(chart: EChartsType, { axis, value, category }: AxisSpot, plot: Rect): Span | undefined {
  const rows = getCategories(chart, axis).flatMap((label, row) => (label === category?.label ? [row] : []));
  const at = category ? rows.at(category.repeat) : value;
  if (at === undefined) {
    return undefined;
  }
  const { center, size } = getAxisSpan(chart, axis, at, category !== undefined);
  const inside = axis === 'yAxis' ? clamp(center, plot.y, plot.height) : clamp(center, plot.x, plot.width);
  return Math.abs(center - inside) < 1 ? { center, size } : undefined;
}

export function readPin(
  chart: EChartsType,
  { offset, anchor }: PinPlace,
  params: TopLevelFormatterParams | undefined,
  pinnedItem: MarkTarget | null
): TooltipPin | null {
  const { x, y } = offset;
  const place = { offset, anchor, inPlot: isInPlotArea(chart, x, y) };
  if (params !== undefined && !Array.isArray(params)) {
    const mark = locateMark(chart, params);
    if (mark == null) {
      return null;
    }
    const time = mark.series.getLayerSeries ? timeAtSingleAxisPixel(chart, x, y) : null;
    return {
      ...place,
      kind: 'item',
      mark: identifyMark(mark),
      box: getMarkBox(mark),
      onMark: isOnMark(chart, mark, offset),
      spot: time == null ? undefined : readSpot(chart, 'singleAxis', time),
    };
  }
  const focused = pinnedItem ? locateMark(chart, pinnedItem) : undefined;
  const mark = focused && identifyMark(focused);
  if (params === undefined) {
    const value = plotValueAtPixel(chart, x, y);
    return value ? { ...place, kind: 'pointer', mark, value, spot: readSpot(chart, 'xAxis', value[0]) } : null;
  }
  const [first]: Array<CallbackDataParams & { axisDim?: string }> = params;
  const shown = first && locateMark(chart, first);
  if (shown == null) {
    return null;
  }
  const axis = first.axisDim === 'y' ? 'yAxis' : 'xAxis';
  return { ...place, kind: 'axis', mark, spot: readSpot(chart, axis, getBaseValue(shown)) };
}

function follow(at: number, from: Span, to: Span): number {
  const distance = at - from.center;
  const isInside = from.size > 0 && to.size > 0 && Math.abs(distance) <= from.size / 2;
  return to.center + (isInside ? (distance / from.size) * to.size : distance);
}

function listPlaces({ x, y, width, height }: Rect, near: Point): Point[] {
  const scan = (start: number, size: number) =>
    Array.from({ length: Math.floor(size / SCAN_STEP) + 1 }, (_, step) => start + step * SCAN_STEP);
  const column = clamp(near.x, x + width * 0.1, width * 0.8);
  const row = clamp(near.y, y + height * 0.1, height * 0.8);
  const distance = (at: Point) => Math.hypot(at.x - near.x, at.y - near.y);
  return [
    ...scan(y, height).map((down) => ({ x: column, y: down })),
    ...scan(x, width).map((across) => ({ x: across, y: row })),
  ].sort((a, b) => distance(a) - distance(b));
}

export function findPin(chart: EChartsType, pin: TooltipPin): FoundPin | undefined {
  const { offset, anchor, spot } = pin;
  const plot = getPlotRect(chart, true);
  const mark = pin.mark && findPinnedMark(chart, pin.mark);
  const span = spot && plot && findSpan(chart, spot, plot);
  if ((pin.kind === 'item' && mark == null) || (spot && span == null)) {
    return undefined;
  }
  const from = pin.kind === 'item' ? pin.box : undefined;
  const to = mark && getMarkBox(mark);
  const found: FoundPin = { mark, span, anchor, offset };
  let places: Point[] = [];
  if (spot && span && plot) {
    const dim = spot.axis === 'yAxis' ? 'y' : 'x';
    found.offset = { ...offset, [dim]: follow(offset[dim], spot.span, span) };
    places = [found.offset, ...listPlaces({ ...plot, x: found.offset.x, width: 0 }, found.offset)];
  } else if (from && to) {
    found.offset = {
      x: follow(offset.x, toSpan(from.x, from.width), toSpan(to.x, to.width)),
      y: follow(offset.y, toSpan(from.y, from.height), toSpan(to.y, to.height)),
    };
    found.anchor = anchor && { ...anchor, x: anchor.x + to.x - from.x, y: anchor.y + to.y - from.y };
    places = [offset, found.offset, ...listPlaces(to, offset)];
  }
  const onMark =
    pin.kind === 'item' && pin.onMark && mark ? places.find((place) => isOnMark(chart, mark, place)) : undefined;
  return { ...found, offset: onMark ?? (pin.inPlot && plot ? clampToPlot(found.offset, plot) : found.offset) };
}

export function emitPinnedTooltip(chart: EChartsType, { kind, spot }: TooltipPin, found: FoundPin): void {
  const { mark, span, offset } = found;
  const plot = getPlotRect(chart);
  if (kind === 'item' && mark) {
    emitMarkTooltip(chart, mark);
  } else if (spot && span && plot) {
    chart.dispatchAction({
      type: 'updateAxisPointer',
      ...clampToPlot(spot.axis === 'yAxis' ? { x: offset.x, y: span.center } : { x: span.center, y: offset.y }, plot),
    });
  }
}
