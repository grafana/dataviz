import { type AbsoluteTimeRange, dateTime } from '@grafana/data';
import { format } from 'echarts/core';
import { getTimeXTicks } from 'lib/echarts/axes/timeXTicks';
import { type EChartsType } from 'lib/echarts/echarts';
import { AXIS_FONT_SIZE } from 'lib/echarts/options/base';
import { getPlotRect } from 'lib/echarts/plotArea';
import { rangeTransform, X_AXIS_LABEL_BAND } from 'lib/echarts/timePan';
import { readGridRect } from 'lib/echarts/touchNav';

/** The distance in px from the plot to the labels of the x axis (the ECharts default of `axisLabel.margin`). */
const LABEL_MARGIN = 8;

/** The px out of the plot that move with it: half of a point at the top, and half of an annotation marker (5 px). */
const EDGE = 5;

/**
 * The px at each side of the plot that hold the line of a y axis ("Show border"). The line is 1 px wide on the edge
 * of the grid. The edge is not on a whole px, and `readGridRect` gives it to 1 px, so the line can be in the first
 * px of the plot. With a pixel ratio of 3 it can be 1/6 px more.
 */
const AXIS_LINE = 2;

/** The tick options of the time x axis for `range` (`getTimeXTicks`). */
export function rangeTicks({ from, to }: AbsoluteTimeRange, timeZone: string, plotWidth: number) {
  const timeRange = { from: dateTime(from), to: dateTime(to), raw: { from: dateTime(from), to: dateTime(to) } };
  return getTimeXTicks(timeRange, timeZone, plotWidth);
}

/** A picture of the chart that shows a moved y axis during a drag. */
export interface ValueAxisPreview {
  /** Move the picture of the plot by `dragPixels`, and draw the labels of `ticks` for `limits`. */
  show: (dragPixels: number, ticks: readonly number[], limits: { min: number; max: number }) => void;
  /** Remove the picture and show the chart again. */
  clear: () => void;
}

export interface ValueAxisPreviewOptions {
  yAxisIndex: number;
  side: 'left' | 'right';
  offset: number;
  /** The old labels of the axis, whose width is cleared in the picture. */
  labels: readonly string[];
  /** The font of the axis labels (`axisLabel` style). */
  font: string;
  /** The distance in px from the axis line to its labels (ECharts `axisLabel.margin`). */
  margin?: number;
  formatter: (value: number) => string;
  color?: string;
}

/**
 * Show a moved y range during a drag with no `setOption`, which lays out and draws every series again (65 ms for
 * 200 series). The chart has no new data until the release, so the pixels of the plot only move vertically.
 * A copy of the canvas goes over the chart: the plot area moves with a CSS transform, and the labels of the y axis
 * are DOM text. The chart itself does not change, so `clear` shows the range of `start` again. `null` when the
 * chart has no grid.
 * shortcut: only a chart with one y axis uses the picture. With more, the copy of the plot would also move the
 * series of the other axes, so the drag sets the option on each move (`useValueAxisPan`).
 * https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage
 */
export function startValueAxisPreview(
  chart: EChartsType,
  {
    yAxisIndex,
    side,
    offset,
    labels: oldLabels,
    font,
    margin = LABEL_MARGIN,
    formatter,
    color,
  }: ValueAxisPreviewOptions
): ValueAxisPreview | null {
  const grid = readGridRect(chart);
  const plot = getPlotRect(chart);
  const dom = chart.getDom();
  const canvases = Array.from(dom.querySelectorAll('canvas')).filter((c) => c.width > 0 && c.height > 0);
  if (!grid || !plot || canvases.length === 0) {
    return null;
  }
  // Canvas pixels for each CSS pixel.
  const ratio = canvases[0].width / chart.getWidth();
  const copy = (x: number, y: number, width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px`;
    const ctx = canvas.getContext('2d');
    for (const source of canvases) {
      ctx?.drawImage(source, x * ratio, y * ratio, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    }
    return { canvas, ctx };
  };
  const position = (x: number, y: number, width: number, height: number) =>
    `position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px;`;
  const bottom = grid.y + grid.height;
  const still = copy(0, 0, chart.getWidth(), chart.getHeight());
  // The plot, with the points that are half out of its top edge. The x axis strip and its annotation markers stay.
  const plotArea = {
    x: grid.x + AXIS_LINE,
    y: grid.y - EDGE,
    width: grid.width - 2 * AXIS_LINE,
    height: grid.height + EDGE,
  };
  still.ctx?.clearRect(plotArea.x * ratio, plotArea.y * ratio, plotArea.width * ratio, plotArea.height * ratio);
  const plotCanvas = copy(plotArea.x, plotArea.y, plotArea.width, plotArea.height).canvas;
  const clip = document.createElement('div');
  clip.style.cssText = `${position(plotArea.x, plotArea.y, plotArea.width, plotArea.height)}overflow:hidden`;
  clip.append(plotCanvas);
  // The labels of the moved axis are drawn again. Clear only the width of the widest old label, so the axis name
  // and the rest of the picture stay. The labels of the other axes are not in this strip, as there is one y axis.
  const bandTop = Math.max(0, grid.y - AXIS_FONT_SIZE);
  const bandBottom = Math.min(chart.getHeight(), bottom + AXIS_FONT_SIZE);
  const bandHeight = bandBottom - bandTop;
  const labelWidth = oldLabels.reduce((width, label) => Math.max(width, format.getTextRect(label, font).width), 0);
  const plotRight = plot.x + plot.width;
  const rightEdge = grid.x + grid.width;
  const start = side === 'left' ? Math.max(0, plot.x - offset - margin - labelWidth) : rightEdge + offset + AXIS_LINE;
  const end =
    side === 'left'
      ? Math.max(0, grid.x - offset - AXIS_LINE)
      : Math.min(chart.getWidth(), plotRight + offset + margin + labelWidth);
  still.ctx?.clearRect(start * ratio, bandTop * ratio, Math.max(0, end - start) * ratio, bandHeight * ratio);
  const labels = document.createElement('div');
  labels.style.cssText = 'position:absolute;inset:0';
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  root.append(still.canvas, clip, labels);
  dom.append(root);
  // The chart stays in the page and gets the events, but the copy is the only picture.
  canvases.forEach((c) => (c.style.opacity = '0'));
  // ECharts places the labels at the true edge of the plot plus `axisLabel.margin`, on both sides.
  const x = side === 'left' ? plot.x - offset - margin : plotRight + offset + margin;
  const transform = side === 'left' ? 'translate(-100%, -50%)' : 'translate(0, -50%)';

  return {
    show: (dragPixels, ticks, limits) => {
      plotCanvas.style.transform = `translateY(${dragPixels}px)`;
      labels.replaceChildren(
        ...ticks.flatMap((value) => {
          if (value < limits.min || value > limits.max) {
            return [];
          }
          const y = Number(chart.convertToPixel({ yAxisIndex }, value)) + dragPixels;
          if (!Number.isFinite(y) || y < grid.y - AXIS_FONT_SIZE / 2 || y > bottom + AXIS_FONT_SIZE / 2) {
            return [];
          }
          const text = document.createElement('span');
          text.textContent = formatter(value);
          text.style.cssText = `position:absolute;left:${x}px;top:${y}px;transform:${transform};font-size:${AXIS_FONT_SIZE}px;line-height:1;white-space:nowrap${color ? `;color:${color}` : ''}`;
          return [text];
        })
      );
    },
    clear: () => {
      root.remove();
      canvases.forEach((c) => (c.style.opacity = ''));
    },
  };
}

/** A picture of the chart that shows a time range during a gesture. */
export interface RangePreview {
  /** Show `range`: move and scale the picture of the plot, and write the labels of the x axis. */
  show: (range: AbsoluteTimeRange) => void;
  /** Remove the picture and show the chart again. */
  clear: () => void;
}

/**
 * Show a moved time range during a pan or a pinch with no `setOption`, which lays out and draws every series again
 * (85 ms for 500 series). The chart has no new data until the release, so the pixels of the series only move.
 * A copy of the canvas goes over the chart: the plot area moves with a CSS transform, and the labels of the x axis
 * are DOM text from `getTimeXTicks`. The chart itself does not change, so `clear` shows the range of `start` again.
 * A pinch stretches the lines of the copy until the release. `null` when the chart has no grid.
 *
 * shortcut: the labels take the color and the font of the page. Give the label style of the axis to this function
 * if a host shows a difference.
 * https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage
 */
export function startRangePreview(
  chart: EChartsType,
  start: AbsoluteTimeRange,
  timeZone: string,
  plotWidth: number
): RangePreview | null {
  const grid = readGridRect(chart);
  const dom = chart.getDom();
  const canvases = Array.from(dom.querySelectorAll('canvas')).filter((c) => c.width > 0 && c.height > 0);
  if (!grid || canvases.length === 0) {
    return null;
  }
  // Canvas pixels for each CSS pixel.
  const ratio = canvases[0].width / chart.getWidth();
  const copy = (x: number, y: number, width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px`;
    const ctx = canvas.getContext('2d');
    for (const source of canvases) {
      ctx?.drawImage(source, x * ratio, y * ratio, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    }
    return { canvas, ctx };
  };
  type Area = { x: number; y: number; width: number; height: number };
  const position = (r: Area) => `position:absolute;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;`;
  const bottom = grid.y + grid.height;
  // The parts that do not move: all of the chart without the parts that move and the labels of the x axis.
  const still = copy(0, 0, chart.getWidth(), chart.getHeight());
  still.ctx?.clearRect(
    grid.x * ratio,
    (bottom + LABEL_MARGIN) * ratio,
    grid.width * ratio,
    (X_AXIS_LABEL_BAND - LABEL_MARGIN) * ratio
  );
  /** A part of the picture that moves in its own area. `originX` is the left edge of the plot in the part. */
  const moving = (area: Area, originX: number) => {
    still.ctx?.clearRect(area.x * ratio, area.y * ratio, area.width * ratio, area.height * ratio);
    const { canvas } = copy(area.x, area.y, area.width, area.height);
    // The scale of a pinch is from the left edge of the plot.
    canvas.style.transformOrigin = `${originX}px 0`;
    const clip = document.createElement('div');
    clip.style.cssText = `${position(area)}overflow:hidden`;
    clip.append(canvas);
    return { canvas, clip };
  };
  // The plot, with the points that are half out of its top edge. The tick marks and the line of a y axis are at the
  // sides of the plot, and they do not move: the part stops `AXIS_LINE` px in from each side and goes that far
  // under the plot, so the line of the y axis is in no part that moves.
  const plot = moving(
    {
      x: grid.x + AXIS_LINE,
      y: grid.y - EDGE,
      width: grid.width - 2 * AXIS_LINE,
      height: grid.height + EDGE + AXIS_LINE,
    },
    -AXIS_LINE
  );
  // The strip between the plot and the labels, which has the tick marks of the x axis and the annotation markers.
  // A marker on an edge of the plot is half out of it.
  const strip = moving(
    { x: grid.x - EDGE, y: bottom + AXIS_LINE, width: grid.width + 2 * EDGE, height: LABEL_MARGIN - AXIS_LINE },
    EDGE
  );
  const labels = document.createElement('div');
  labels.style.cssText = `${position({ ...grid, y: bottom + LABEL_MARGIN, height: 0 })}font-size:${AXIS_FONT_SIZE}px;line-height:1;white-space:nowrap`;
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  root.append(still.canvas, plot.clip, strip.clip, labels);
  dom.append(root);
  // The chart stays in the page and gets the events, but the copy is the only picture.
  canvases.forEach((c) => (c.style.opacity = '0'));

  return {
    show: (range) => {
      const { scale, shift } = rangeTransform(start, range, grid.width);
      plot.canvas.style.transform = strip.canvas.style.transform = `translateX(${shift}px) scaleX(${scale})`;
      const { formatter, ...label } = rangeTicks(range, timeZone, plotWidth).axisLabel;
      const values = 'customValues' in label ? label.customValues : [];
      const hidden = (i: number) =>
        ('showMinLabel' in label && i === 0) || ('showMaxLabel' in label && i === values.length - 1);
      labels.replaceChildren(
        ...values.flatMap((value, i) => {
          const x = ((value - range.from) / (range.to - range.from)) * grid.width;
          if (hidden(i) || x < 0 || x > grid.width) {
            return [];
          }
          const text = document.createElement('span');
          text.textContent = formatter(value);
          text.style.cssText = `position:absolute;left:${x}px;transform:translateX(-50%)`;
          return [text];
        })
      );
    },
    clear: () => {
      root.remove();
      canvases.forEach((c) => (c.style.opacity = ''));
    },
  };
}
