import type * as core from 'echarts/core';
import type Axis2D from 'echarts/types/src/coord/cartesian/Axis2D';
import { getNextTickIncrement, getTicksInRange } from 'lib/echarts/axes/yTicks';
import type { EChartsExtension } from 'lib/echarts/extensions/initializeECharts';
import { AXIS_FONT_SIZE } from 'lib/echarts/options/base';
import { measureTextWidth } from 'lib/grafana/fitFontSize';

/**
 * A key that this extension adds to a linear value axis along x. ECharts can only hide a label. The grid must have
 * its padding and its `outerBounds` in pixels, and `outerBoundsMode: 'none'` (see `getHorizontalBarGrid`).
 */
export interface AxisLabelGap {
  /** The minimum space in pixels between two tick labels. */
  labelGap?: number;
}

/** The parts of an axis option that this extension reads and writes. */
interface SpacedAxis extends Axis2D {
  model: Axis2D['model'] & {
    option: { labelGap: number; axisLabel: { customValues?: number[] }; axisTick: { customValues?: number[] } };
  };
}

/** The axis of the category names of horizontal bars. */
interface CategoryAxis extends Axis2D {
  model: Axis2D['model'] & { option: { axisLabel: { show?: boolean } } };
}

interface Padding {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The layout of a grid has no public type. */
interface GridModel {
  option: Padding & { outerBounds: Padding; outerBoundsMode?: string };
  coordinateSystem: {
    getAxes(): Axis2D[];
    getRect(): Box;
    resize(model: GridModel, api: ChartSize): void;
  };
}

interface ChartSize {
  getWidth(): number;
  getHeight(): number;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The parts of a bar series that this extension reads. */
interface BarSeries {
  coordinateSystem?: { getAxis?(dim: 'x'): object | undefined };
  /** `large` is true when ECharts draws all bars as one shape, with no labels. */
  pipelineContext?: { large?: boolean };
  getBaseAxis(): { dim: string };
  getData(): {
    count(): number;
    get(dimension: string, index: number): unknown;
    getCalculationInfo(key: 'stackedDimension' | 'stackResultDimension'): string;
    mapDimension(dim: 'x'): string;
  };
  getFormattedLabel(index: number): string;
  getModel(path: string): { get(path: string): unknown };
}

interface SeriesList {
  eachSeriesByType(type: 'bar', callback: (series: BarSeries) => void): void;
}

/** The value label of a horizontal bar, at the end of the bar. */
interface ValueLabel {
  axis: Axis2D;
  /** The value of the axis at the end of the bar. */
  value: number;
  /** The space in pixels from the end of the bar, for the label and the gaps at its two sides. */
  space: number;
  isLeft: boolean;
}

/** The ticks that this extension gives to an axis. */
interface Spacing {
  step: number;
  ticks: number[];
}

/**
 * The start of the `anid` of a tick label. This and `axisBuilder` are internal to ECharts 6.1.0, so check them when
 * ECharts changes. Without them, no axis is crowded, and the ticks of ECharts stay.
 * https://github.com/apache/echarts/blob/6.1.0/src/component/axis/AxisBuilder.ts
 */
const LABEL_ID = 'label_';

/** More pixels than a category name can go past the top or the bottom of a panel. */
const OPEN_BOUNDS = 10000;

/** The minimum width in pixels of the grid, for the bars. */
const MIN_GRID_WIDTH = 40;

/** The ECharts gap between a bar and its label. https://echarts.apache.org/en/option.html#series-bar.label.distance */
const LABEL_DISTANCE = 5;

/** The space in pixels from a value label to the edge of the chart. A browser can draw a text wider than it measures it. */
const LABEL_PADDING = 4;

/** The space for a label at one side moves the labels at the other side. The third round changes less than 1 px. */
const FIT_ROUNDS = 3;

/** More layouts than an axis needs: each one gives it the next of the 4 steps in a power of 10. */
const MAX_LAYOUTS = 20;

function isGrid(model: object): model is GridModel {
  return 'coordinateSystem' in model;
}

function isSpaced(axis: Axis2D): axis is SpacedAxis {
  return 'labelGap' in axis.model.option && axis.model.option.labelGap != null;
}

function isCategory(axis: Axis2D): axis is CategoryAxis {
  return axis.dim === 'y' && axis.type === 'category';
}

function setTicks({ model }: SpacedAxis, ticks?: number[]): void {
  model.option.axisLabel.customValues = ticks;
  model.option.axisTick.customValues = ticks;
}

/** True when two labels of the axis are nearer than its gap. A label that ECharts hides counts too. */
function isCrowded({ axisBuilder, model }: SpacedAxis): boolean {
  const labels: Array<{ start: number; end: number }> = [];
  axisBuilder?.group.traverse((part) => {
    if (part.anid?.startsWith(LABEL_ID)) {
      const half = part.getBoundingRect().width / 2;
      labels.push({ start: part.x - half, end: part.x + half });
    }
  });
  // With `min` above the data, the axis goes from right to left.
  labels.sort((a, b) => a.start + a.end - b.start - b.end);
  return labels.some(({ start }, i) => i > 0 && start - labels[i - 1].end < model.option.labelGap);
}

/**
 * The next ticks with more space, and their step: the multiples of the next step of core after `last`. Undefined when
 * there are none.
 */
function getWiderTicks({ scale }: SpacedAxis, last: Spacing | undefined): Spacing | undefined {
  const ticks = last?.ticks ?? scale.getTicks().map(({ value }) => value);
  // A tick of ECharts at a fixed end can be nearer to the next tick than the step.
  const current = last?.step ?? Math.max(0, ...ticks.slice(1).map((tick, i) => tick - ticks[i]));
  const step = getNextTickIncrement(current, last == null);
  const [min, max] = scale.getExtent();
  const wider = step != null ? getTicksInRange(min, max, step) : [];
  if (step != null && wider.length > 1) {
    return { step, ticks: wider };
  }
  // One label shows no scale. Around 0, for example from -1000 to 1000, the two ends have more space.
  return ticks.length > 2 ? { step: Infinity, ticks: [ticks[0], ticks[ticks.length - 1]] } : undefined;
}

/**
 * The value labels beside the horizontal bars of a grid. As in ECharts, `outside` is the side to which the bar goes.
 * https://echarts.apache.org/en/option.html#series-bar.label.position
 */
function getValueLabels(allSeries: SeriesList, { coordinateSystem: grid }: GridModel): ValueLabel[] {
  const labels: ValueLabel[] = [];
  allSeries.eachSeriesByType('bar', (series) => {
    const label = series.getModel('label');
    const position = label.get('position');
    const axis = grid.getAxes().find((gridAxis) => gridAxis === series.coordinateSystem?.getAxis?.('x'));
    const isBeside = position === 'outside' || position === 'right';
    const isDrawn = Boolean(label.get('show')) && !series.pipelineContext?.large;
    if (!axis || series.getBaseAxis().dim !== 'y' || !isDrawn || !isBeside) {
      return;
    }
    const data = series.getData();
    const dimension = data.mapDimension('x');
    const isStacked = data.getCalculationInfo('stackedDimension') === dimension;
    const end = isStacked ? data.getCalculationInfo('stackResultDimension') : dimension;
    const style = {
      fontSize: Number(label.get('fontSize') ?? AXIS_FONT_SIZE),
      fontFamily: String(label.get('fontFamily')),
    };
    for (let i = 0; i < data.count(); i++) {
      const value = Number(data.get(end, i));
      const text = series.getFormattedLabel(i);
      if (text) {
        const isLeft = position === 'outside' && value < 0 !== axis.inverse;
        const textWidth = Math.max(...text.split('\n').map((line) => measureTextWidth({ text: line, ...style }) ?? 0));
        labels.push({ axis, value, space: LABEL_DISTANCE + textWidth + LABEL_PADDING, isLeft });
      }
    }
  });
  return labels;
}

/**
 * Make the box smaller, so that each value label is in the chart. The box keeps `minWidth`. The label of a short bar can
 * use the space beside the bar.
 */
function fitValueLabels(box: Box, labels: ValueLabel[], chartWidth: number, minWidth: number): Box {
  let { x, width } = box;
  const ends = labels.map(({ axis, value, ...label }) => {
    const part = axis.dataToCoord(value) / box.width;
    return { ...label, part: Math.min(1, Math.max(0, part)) };
  });
  for (let round = 0; round < FIT_ROUNDS; round++) {
    for (const { part, space, isLeft } of ends) {
      const edge = x + part * width;
      const missing = isLeft ? space - edge : edge + space - chartWidth;
      const moves = isLeft ? 1 - part : part;
      if (missing > 0 && moves > 0) {
        const step = Math.min(missing / moves, Math.max(0, width - minWidth));
        x += isLeft ? step : 0;
        width -= step;
      }
    }
  }
  return { ...box, x, width };
}

/**
 * Set the top and the bottom of the grid, and open its `outerBounds` there, so that the next layouts change only the
 * width.
 *
 * The height of a category name does not count, as with `containLabel`: the first and the last name can use the padding,
 * and a long rotated name can be cut. ECharts reads the position of a label of an `inverse` axis from the wrong end, so
 * 5 px of the last name can make the grid 170 px smaller. So this layout has no names.
 * https://github.com/apache/echarts/blob/6.1.0/src/coord/cartesian/Grid.ts
 */
function fitHeight(gridModel: GridModel, api: ChartSize, { model }: CategoryAxis): void {
  const { coordinateSystem: grid, option } = gridModel;
  const { outerBounds } = option;
  const { axisLabel } = model.option;
  Object.assign(option, { top: outerBounds.top, bottom: outerBounds.bottom, outerBoundsMode: 'auto' });
  model.option.axisLabel = { ...axisLabel, show: false };
  grid.resize(gridModel, api);
  model.option.axisLabel = axisLabel;

  const { y, height } = grid.getRect();
  const open = -OPEN_BOUNDS;
  Object.assign(option, {
    top: y,
    bottom: api.getHeight() - y - height,
    outerBounds: { ...outerBounds, top: open, bottom: open },
  });
}

/**
 * Lay out the grid, with each label inside its `outerBounds`, and with the value label of each bar in the chart.
 *
 * ECharts measures the labels in the box of the option, then makes the grid smaller. That moves a label that is not at
 * an end of the axis, and it can go past the edge again. So lay out the grid a second time, in the box of the first
 * layout.
 *
 * When the labels do not fit in the panel, the grid keeps `MIN_GRID_WIDTH` and the labels are cut, as in core. It gets
 * that width from the space at its two sides. `outerBoundsClampWidth` moves the grid past the box of the option.
 * https://echarts.apache.org/en/option.html#grid.outerBounds
 */
function layOut(gridModel: GridModel, api: ChartSize, valueLabels: ValueLabel[]): void {
  const { coordinateSystem: grid, option } = gridModel;
  const { left, right, top, bottom, outerBoundsMode } = option;
  const space = api.getWidth() - left - right;
  const minWidth = Math.min(MIN_GRID_WIDTH, space);
  const setBox = ({ x, y, width, height }: Box) => {
    Object.assign(option, { left: x, right: api.getWidth() - x - width, top: y, bottom: api.getHeight() - y - height });
    grid.resize(gridModel, api);
  };
  grid.resize(gridModel, api);
  setBox(fitValueLabels(grid.getRect(), valueLabels, api.getWidth(), minWidth));

  const box = grid.getRect();
  const { x, width } = box;
  if (width < minWidth) {
    option.outerBoundsMode = 'none';
    setBox({ ...box, x: x - ((minWidth - width) * (x - left)) / (space - width), width: minWidth });
  }
  Object.assign(option, { left, right, top, bottom, outerBoundsMode });
}

/**
 * Lay out the grid of horizontal bars, and give each axis with a `labelGap` the smallest tick step of core that keeps its
 * labels apart.
 *
 * The labels of all axes of a grid set its size, so the length of an axis is known only after ECharts lays out the
 * grid. This reads the labels from that layout, gives each crowded axis its next step, and lays out the grid again.
 * The step of an axis only grows, and a step above its range gives no ticks, so the loop ends before `MAX_LAYOUTS`.
 * https://echarts.apache.org/en/option.html#xAxis.axisLabel.customValues
 * https://github.com/apache/echarts/blob/6.1.0/src/coord/cartesian/Grid.ts
 */
function spaceLabels(gridModel: GridModel, api: ChartSize, valueLabels: ValueLabel[]): void {
  const { coordinateSystem: grid, option } = gridModel;
  const { top, bottom, outerBounds, outerBoundsMode } = option;
  const category = grid.getAxes().find(isCategory);
  // A matrix heatmap has category names along y too, but ECharts lays out its grid.
  if (!category || outerBoundsMode !== 'none') {
    return;
  }
  const axes = grid.getAxes().filter(isSpaced);
  // The option keeps the ticks of the last update, which can have a different size.
  axes.forEach((axis) => setTicks(axis));
  fitHeight(gridModel, api, category);
  const spacings = new Map<Axis2D, Spacing>();
  let changed = true;
  for (let layouts = 0; changed && layouts < MAX_LAYOUTS; layouts++) {
    layOut(gridModel, api, valueLabels);
    changed = false;
    for (const axis of axes.filter(isCrowded)) {
      const spacing = getWiderTicks(axis, spacings.get(axis));
      if (spacing) {
        spacings.set(axis, spacing);
        setTicks(axis, spacing.ticks);
        changed = true;
      }
    }
  }
  Object.assign(option, { top, bottom, outerBounds, outerBoundsMode });
}

function install(runtime: Pick<typeof core, 'use'>): void {
  runtime.use(({ registerLayout, PRIORITY }) => {
    // ECharts runs the layout of the series, which reads the size of the grid, at `PRIORITY.VISUAL.LAYOUT`.
    registerLayout(PRIORITY.VISUAL.LAYOUT - 1, {
      overallReset: (ecModel, api) => {
        ecModel.eachComponent('grid', (model: object) => {
          if (isGrid(model)) {
            spaceLabels(model, api, getValueLabels(ecModel, model));
          }
        });
      },
    });
  });
}

export const registerAxisLabelGap: EChartsExtension = {
  id: '@grafana/axis-label-gap',
  revision: 1,
  afterUse: install,
};
