import { type CustomSeriesOption, type CustomSeriesRenderItem } from 'echarts';
import { SILENT_TOOLTIP_CHROME, seriesTooltip } from 'lib/echarts/tooltip/option';
import { type TooltipModel, type TooltipSink } from 'lib/echarts/tooltip/types';

// The exemplar markers: a square of 6 px at the time and the value of each exemplar, as core Heatmap
// (`heatmapPathsPoints` in public/app/plugins/panel/heatmap/utils.ts). A custom series draws them, so a marker has
// hover events, and the grid clips it as core clips it to the plot.
// https://echarts.apache.org/en/option.html#series-custom

/** The id and name of the exemplar series. A name is necessary: ECharts names an unnamed series `series\0<index>`. */
export const EXEMPLAR_SERIES_ID = '__exemplars';

const MARKER_SIZE = 6;
/**
 * The hover box of core: a white border of 1 px in the marker and a fill of 30% white on it (`cursor.points` in
 * `prepConfig`). The box is 1 px smaller than the marker, so its stroke of 1 px is in the marker. It is
 * transparent until a hover, because the emphasis state of an element of a custom series sets its style only.
 */
const HOVER_BOX = { fill: 'rgba(255, 255, 255, 0.3)', stroke: 'white', lineWidth: 1 };

interface ExemplarMarkerOptions {
  /** A CSS color. */
  color: string;
  /** The tooltip content of the marker at this index of `points`. */
  tooltip?: (index: number) => TooltipModel;
  sink?: TooltipSink;
  zlevel?: number;
}

/**
 * One custom series with a marker for each point, or `undefined` when there is no point. The Y value of a point is
 * not in the data dimensions of the axes, so a marker does not change the Y axis. Core extends the Y axis to an
 * exemplar out of its range. The series has its own item tooltip, so an "All" (axis) tooltip does not list it as a
 * row. The panel tooltip mode applies to it: in the Hidden mode a marker has no tooltip, as core.
 * https://echarts.apache.org/en/option.html#series-custom.tooltip
 */
export function buildExemplarMarkerSeries(
  points: Array<{ x: number; y: number }>,
  { color, tooltip, sink, zlevel }: ExemplarMarkerOptions
): CustomSeriesOption | undefined {
  if (points.length === 0) {
    return undefined;
  }

  const renderItem: CustomSeriesRenderItem = (_params, api) => {
    const [x, y] = api.coord([api.value(0), api.value(2)]);
    // A value of 0 or less has no place on a log axis.
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return;
    }
    const half = MARKER_SIZE / 2;
    const box = half - 0.5;
    return {
      type: 'group',
      children: [
        {
          type: 'rect',
          shape: { x: x - half, y: y - half, width: MARKER_SIZE, height: MARKER_SIZE },
          style: { fill: color },
        },
        {
          type: 'rect',
          shape: { x: x - box, y: y - box, width: 2 * box, height: 2 * box },
          style: { ...HOVER_BOX, opacity: 0 },
          emphasis: { style: { opacity: 1 } },
        },
      ],
    };
  };

  return {
    id: EXEMPLAR_SERIES_ID,
    name: EXEMPLAR_SERIES_ID,
    type: 'custom',
    // The second value is `NaN`, so the markers add nothing to the Y axis extent. The third value is the Y.
    data: points.map(({ x, y }) => [x, NaN, y]),
    encode: { x: 0, y: 1 },
    renderItem,
    clip: true,
    // ECharts clips a custom series only when it draws all items in one pass. Without this, it draws more than 3000
    // items in steps, and the markers out of the plot show.
    // https://echarts.apache.org/en/option.html#series-custom.progressive
    progressive: 0,
    zlevel,
    // Over the cells (2) and a line series (3), also when a hover lifts them, and under the annotation lines (a
    // markLine, 5), as core. A hover lifts an element in its own `z` only.
    // https://echarts.apache.org/en/option.html#series-custom.z
    z: 4,
    legendHoverLink: false,
    tooltip: {
      trigger: 'item',
      ...SILENT_TOOLTIP_CHROME,
      // An item tooltip gives one item, not an array.
      ...(tooltip && seriesTooltip((params) => tooltip(Array.isArray(params) ? 0 : params.dataIndex), sink)),
    },
  };
}
