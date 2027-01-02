import type { ComposeOption, GridComponentOption, LegendComponentOption, SeriesOption } from 'echarts';
import type { XAXisOption, YAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { type EChartsType, init } from 'lib/echarts/echarts';
import { ANNOTATION_MARKER_SERIES_ID } from 'lib/echarts/options/annotationMarkers';
import { ANNOTATION_SERIES_ID } from 'lib/echarts/options/annotations';
import { getPlotRect, type Rect } from 'lib/echarts/plotArea';

export type ValueAxisPreview = ReturnType<typeof startPreview>;
export type StartValueAxisPreview = (chart: EChartsType) => ValueAxisPreview | undefined;
type Axes = ComposeOption<XAXisOption | YAXisOption | GridComponentOption>;
type Picture = { canvas: HTMLCanvasElement; grid: Rect; min: number; max: number };

// A point can extend past the grid. Stay inside the 8 px margin to the labels.
const EDGE = 7;

/**
 * A picture can move all series together only on a single y axis. Keep live drawing on smaller charts
 * (100 series of 2,000 points took 32 ms per move) and where the x range needs the data for its layout.
 * Read the axes here because getOption during the drag would copy every point.
 */
export function prepareValueAxisPreview(
  option: ComposeOption<XAXisOption | YAXisOption | GridComponentOption | SeriesOption | LegendComponentOption> | null
): StartValueAxisPreview | undefined {
  // An animated chart can still be drawing when the first picture is taken.
  if (!Array.isArray(option?.series) || option.series.length < 100 || option.animation === true) {
    return undefined;
  }
  const { xAxis, yAxis, grid, legend } = option;
  const time = Array.isArray(xAxis) ? xAxis[0] : xAxis;
  if (time?.type !== 'time' || !Array.isArray(yAxis) || yAxis.length !== 1) {
    return undefined;
  }
  // A native legend or a time annotation has parts outside the plot that must stay in place.
  if (
    [legend].flat().some((item) => item?.show) ||
    option.series.some(({ id }) => id === ANNOTATION_SERIES_ID || id === ANNOTATION_MARKER_SERIES_ID)
  ) {
    return undefined;
  }
  const axes = { xAxis: time, yAxis, grid, useUTC: option.useUTC === true };
  let original: Picture | undefined;
  return (chart) => {
    const rect = getPlotRect(chart);
    // An x pan moves the time range before its data arrives. Its pixels do not match these axes.
    const timeAt = (x: number) => Math.round(Number(chart.convertFromPixel({ xAxisIndex: 0 }, x)));
    if (!rect || timeAt(rect.x) !== time.min || timeAt(rect.x + rect.width) !== time.max) {
      return undefined;
    }
    // The current plot can show data beyond the original limits. Keep the original for a reverse pan.
    // shortcut: data outside both pictures appears on release.
    // https://echarts.apache.org/en/api.html#echartsInstance.renderToCanvas
    const current = {
      canvas: chart.renderToCanvas(),
      grid: { ...rect },
      min: Number(chart.convertFromPixel({ yAxisIndex: 0 }, rect.y + rect.height)),
      max: Number(chart.convertFromPixel({ yAxisIndex: 0 }, rect.y)),
    };
    original ??= current;
    const pictures = original.min < current.min || original.max > current.max ? [original, current] : [current];
    return startPreview(chart, axes, pictures);
  };
}

/**
 * Draw only the axes with ECharts, so the fonts, units, grid lines and margins match the final chart.
 * https://echarts.apache.org/en/api.html#echarts.init
 */
function startPreview(chart: EChartsType, axes: Axes, pictures: Picture[]) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const ratio = chart.getDevicePixelRatio();
  const width = chart.getWidth();
  const height = chart.getHeight();
  const preview = init(canvas, undefined, { width, height, devicePixelRatio: ratio });
  preview.setOption({ ...axes, animation: false }, { lazyUpdate: true });
  canvas.style.cssText = `position:absolute;inset:0;pointer-events:none;width:${width}px;height:${height}px`;
  const dom = chart.getDom();
  const originals = dom.querySelectorAll('canvas');
  originals.forEach((c) => (c.style.opacity = '0'));
  dom.append(canvas);
  return {
    chart: preview,
    show(view: YAXisOption) {
      preview.setOption({ yAxis: view });
      const grid = getPlotRect(preview)!;
      const ctx = canvas.getContext('2d')!;
      for (const picture of pictures) {
        const top = Number(preview.convertToPixel({ yAxisIndex: 0 }, picture.max));
        const bottom = Number(preview.convertToPixel({ yAxisIndex: 0 }, picture.min));
        const src = picture.grid;
        ctx.save();
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.beginPath();
        // Each picture has its own grid. Replace the overlap and keep new lines in the exposed area.
        const y = Math.max(grid.y, top);
        ctx.rect(grid.x - EDGE, y, grid.width + 2 * EDGE, Math.max(0, Math.min(bottom, grid.y + grid.height) - y));
        ctx.clip();
        ctx.globalCompositeOperation = 'copy';
        ctx.translate(grid.x, top);
        ctx.scale(grid.width / src.width, (bottom - top) / src.height);
        ctx.drawImage(picture.canvas, -src.x, -src.y, picture.canvas.width / ratio, picture.canvas.height / ratio);
        ctx.restore();
      }
    },
    clear() {
      preview.dispose();
      canvas.remove();
      originals.forEach((c) => (c.style.opacity = ''));
    },
  };
}
