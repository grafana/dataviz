import { timeAtPixel } from 'lib/echarts/annotationGestures';
import { type EChartsType } from 'lib/echarts/echarts';
import { AXIS_PADDING } from 'lib/echarts/options/stream';
import { getSingleAxisRects, type Rect, toWholePixels } from 'lib/echarts/plotArea';
import { readGridRect } from 'lib/echarts/touchNav';

/** The plot of a chart with a time axis, and the conversions between its times and its pixels. */
export interface TimePlot {
  /** In whole pixels. */
  rect: Rect;
  timeToX: (time: number) => number;
  /** `null` when the pixel is out of the plot. */
  timeAt: (x: number, y: number) => number | null;
}

/** The time plot of the first grid, or of the single axes (the stream family). `null` for a chart with no axis. */
export function readTimePlot(chart: EChartsType): TimePlot | null {
  return readGridPlot(chart) ?? readSingleAxisPlot(chart);
}

function readGridPlot(chart: EChartsType): TimePlot | null {
  const rect = readGridRect(chart);
  return (
    rect && {
      rect,
      // https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
      timeToX: (time) => Number(chart.convertToPixel({ xAxisIndex: 0 }, time)),
      timeAt: (x, y) => timeAtPixel(chart, x, y),
    }
  );
}

/**
 * The river has one axis that fills the plot. The bubbles have one axis for each row, and its height is only 2 % of
 * the chart (`getStreamBubbleAxes`), so the plot goes over all the rows.
 */
function readSingleAxisPlot(chart: EChartsType): TimePlot | null {
  const rows = getSingleAxisRects(chart);
  const firstRow = rows.at(0);
  const lastRow = rows.at(-1);
  if (!firstRow || !lastRow) {
    return null;
  }

  const { x: left, width } = firstRow;
  // The first row of bubbles is below the top of the plot, so the plot starts at the padding, as the river. With many
  // rows in a low chart, the first row can be above the padding.
  const top = Math.min(firstRow.y, AXIS_PADDING);
  const spaceAboveFirstRow = firstRow.y - top;
  const lastAxisLine = lastRow.y + lastRow.height;
  // The bubbles of the last row also go below its axis line, so the pointer has the same space there as above the first
  // row. The river has no such space, so the labels of its axis are not in the plot.
  const isInPlot = (x: number, y: number) =>
    x >= left && x <= left + width && y >= top && y <= lastAxisLine + spaceAboveFirstRow;

  return {
    rect: toWholePixels({ x: left, y: top, width, height: lastAxisLine - top }),
    // All the rows have the same time range, so the first axis (`'singleAxis'`) is sufficient for the conversions.
    // https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
    timeToX: (time) => chart.convertToPixel('singleAxis', [time])[0],
    // https://echarts.apache.org/en/api.html#echartsInstance.convertFromPixel
    timeAt: (x, y) => (isInPlot(x, y) ? chart.convertFromPixel('singleAxis', [x, y])[0] : null),
  };
}
