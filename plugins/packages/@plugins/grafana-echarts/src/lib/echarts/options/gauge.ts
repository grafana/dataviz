// Builds the ECharts gauge series of one gauge from the plain gauge model and its pixel layout.
// This file has no Grafana code. https://echarts.apache.org/en/option.html#series-gauge
import { type CustomSeriesOption, type GaugeSeriesOption } from 'echarts';
import { type GaugeShape } from 'editor/types';
import { type GaugeValue, type GaugeValueAffixes } from 'lib/echarts/converters/gauge';
import { getStatHitElement } from 'lib/echarts/options/stat';
import { type GaugeGeometry, type GaugeTextLayout, type GaugeValueTextLine } from 'lib/grafana/gauge/layout';
import { type RepeaterCell } from 'lib/grafana/repeater/layout';

/** The start and end of the arc, in the degrees of ECharts: 0 is to the right, and the angle grows to the left. */
export interface GaugeAngles {
  startAngle: number;
  endAngle: number;
}

/**
 * The angles of a shape. An arc gauge covers 220 degrees with the opening down, as core Gauge. A circle starts at
 * the top and goes around one time.
 */
export function getGaugeAngles(shape: GaugeShape): GaugeAngles {
  return shape === 'circle' ? { startAngle: 90, endAngle: -270 } : { startAngle: 200, endAngle: -20 };
}

/** The colors and the font of a gauge, as CSS values. */
export interface GaugeStyle {
  /** The part of the bar that the value does not fill. */
  trackColor: string;
  valueTextColor: string;
  nameTextColor: string;
  fontFamily: string;
}

/** One gauge, ready to draw. */
export interface GaugeItem {
  value: GaugeValue;
  /** The center of the gauge, in pixels from the top left corner of the chart. */
  center: [number, number];
  geometry: GaugeGeometry;
  text: GaugeTextLayout;
}

/** What all gauges of a panel share. */
export interface GaugeSeriesContext {
  angles: GaugeAngles;
  style: GaugeStyle;
  /** The number of segments of the bar, as core Gauge `segmentCount`. 1 draws a bar with no segments. */
  segmentCount: number;
  /** The space between the segments, as core Gauge `segmentSpacing`. */
  segmentSpacing: number;
  /** The canvas layer of the series (`zLevel.series` of the panel options). */
  zlevel?: number;
}

/** The parts of an ECharts gauge that core Gauge does not have. */
const NO_SCALE_PARTS = {
  pointer: { show: false },
  axisTick: { show: false },
  splitLine: { show: false },
  axisLabel: { show: false },
} satisfies GaugeSeriesOption;

/**
 * The threshold band: a thin ring outside the value bar, with the color of each threshold step. It has no data.
 * https://echarts.apache.org/en/option.html#series-gauge.axisLine.lineStyle.color
 */
export function getGaugeBandSeries(item: GaugeItem, { angles, zlevel }: GaugeSeriesContext): GaugeSeriesOption {
  return {
    type: 'gauge',
    ...NO_SCALE_PARTS,
    ...angles,
    zlevel,
    silent: true,
    center: item.center,
    radius: item.geometry.bandOuterRadius,
    axisLine: {
      lineStyle: {
        width: item.geometry.bandWidth,
        color: item.value.thresholds.map((stop) => [stop.to, stop.color]),
      },
    },
    detail: { show: false },
    title: { show: false },
    data: [],
  };
}

type GaugeDetail = NonNullable<GaugeSeriesOption['detail']>;

/** The name of the rich text style of the prefix and the suffix. */
const UNIT_STYLE = 'unit';
/** A rich text part, `{style|text}`. A `}` ends the text of a part. */
const RICH_TEXT_PART = /\{[a-zA-Z0-9_]+\|[^}]*\}/;

/** The parts can go into rich text when they have no part syntax of their own. */
const isRichTextSafe = ({ prefix, body, suffix }: GaugeValueAffixes) =>
  !prefix.includes('}') && !suffix.includes('}') && !RICH_TEXT_PART.test(body);

/**
 * The value text. A prefix and a suffix draw in a smaller font, as rich text. A value with no prefix and no
 * suffix has no rich text.
 * https://echarts.apache.org/en/option.html#series-gauge.detail.rich
 */
export function getGaugeValueText(
  value: GaugeValue,
  line: GaugeValueTextLine,
  style: GaugeStyle
): Pick<GaugeDetail, 'formatter' | 'rich'> {
  const { affixes } = value;
  if (!affixes || !isRichTextSafe(affixes)) {
    // A function, because ECharts reads `{...}` in a string as a template.
    return { formatter: () => value.text };
  }
  const unit = (text: string) => (text ? `{${UNIT_STYLE}|${text}}` : '');
  return {
    formatter: () => `${unit(affixes.prefix)}${affixes.body}${unit(affixes.suffix)}`,
    // A rich text style does not read the font of `detail`, so it has the full font.
    rich: {
      [UNIT_STYLE]: {
        fontSize: line.unitFontSize,
        fontWeight: 'normal',
        fontFamily: style.fontFamily,
        color: style.valueTextColor,
      },
    },
  };
}

/**
 * The axis line stops of a segmented bar: one stop for each segment, and a transparent stop for each space
 * between the segments. A segment that starts before the value has the color of its start value, and a
 * segment that starts at or after the value has the track color, as core Gauge. A small gauge gets fewer
 * segments than `segmentCount`, so that a segment and its space fit the bar.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/RadialGauge/RadialBarSegmented.tsx
 * https://echarts.apache.org/en/option.html#series-gauge.axisLine.lineStyle.color
 */
export function getGaugeSegmentStops(
  item: GaugeItem,
  { angles, style, segmentCount, segmentSpacing }: GaugeSeriesContext
): Array<[number, string]> {
  const { value, geometry } = item;
  const range = Math.abs(angles.startAngle - angles.endAngle);
  // The space between two segments, in degrees. Core limits it to a part of a segment, and to 2 degrees.
  const angleBetween = segmentSpacing * Math.max(range / 1.5 / segmentCount, 2);
  const innerRadius = geometry.radius - geometry.barWidth / 2;
  const circumference = Math.PI * innerRadius * 2 * (range / 360);
  const count = Math.min(Math.floor(circumference / (angleBetween + 3)), segmentCount);
  if (count < 1) {
    return [[1, 'transparent']];
  }
  const valueFraction = (value.numeric - value.min) / (value.max - value.min);
  // Core starts each segment 0.01 degrees after the start of its part of the bar.
  const startOffset = 0.01 / range;
  const segmentLength = Math.max(1 / count - angleBetween / range, 0);
  const stops: Array<[number, string]> = [];
  for (let i = 0; i < count; i++) {
    const start = i / count + startOffset;
    const color = i / count < valueFraction ? value.colorAt(i / count) : style.trackColor;
    stops.push([Math.min(start + segmentLength, (i + 1) / count), color], [(i + 1) / count, 'transparent']);
  }
  return stops;
}

/**
 * The value bar: a track for the full range, and a progress arc from the minimum to the value. A value outside
 * the range draws at the nearest limit. A value that is not a number draws the track only.
 * https://echarts.apache.org/en/option.html#series-gauge.progress
 */
export function getGaugeBarSeries(item: GaugeItem, context: GaugeSeriesContext): GaugeSeriesOption {
  const { angles, style, segmentCount, zlevel } = context;
  const { value, geometry, text } = item;
  const hasNumber = Number.isFinite(value.numeric);

  return {
    type: 'gauge',
    ...NO_SCALE_PARTS,
    ...angles,
    zlevel,
    center: item.center,
    radius: geometry.outerRadius,
    min: value.min,
    max: value.max,
    axisLine: {
      lineStyle: {
        width: geometry.barWidth,
        color: segmentCount > 1 ? getGaugeSegmentStops(item, context) : [[1, style.trackColor]],
      },
    },
    // A segmented bar has its colors in the axis line, so it has no progress arc.
    progress: { show: hasNumber && segmentCount <= 1, width: geometry.barWidth, itemStyle: { color: value.color } },
    detail: text.value
      ? {
          show: true,
          ...getGaugeValueText(value, text.value, style),
          offsetCenter: [0, text.value.offsetY],
          fontSize: text.value.fontSize,
          fontWeight: 'normal',
          fontFamily: style.fontFamily,
          color: style.valueTextColor,
        }
      : { show: false },
    // https://echarts.apache.org/en/option.html#series-gauge.title
    title: text.name
      ? {
          show: true,
          offsetCenter: [0, text.name.offsetY],
          width: text.name.width,
          overflow: 'truncate',
          ellipsis: '…',
          fontSize: text.name.fontSize,
          fontFamily: style.fontFamily,
          color: style.nameTextColor,
        }
      : { show: false },
    data: [
      { value: hasNumber ? Math.min(Math.max(value.numeric, value.min), value.max) : value.min, name: value.name },
    ],
  };
}

/**
 * The pointer targets of the gauges with data links: one data item for each value, and the invisible rectangle
 * of its cell for a value with links (`cells` has no cell for a value with no link). The series is above the
 * gauge series, so a click in a cell gives the `dataIndex` of its value. It must be the first series
 * (`useDataLinkClicks`).
 * https://echarts.apache.org/en/option.html#series-custom.z
 */
export function getGaugeHitSeries(cells: Array<RepeaterCell | undefined>, zlevel?: number): CustomSeriesOption {
  return {
    type: 'custom',
    coordinateSystem: 'none',
    zlevel,
    // A gauge series has the z of 2.
    z: 3,
    data: cells.map((_, index) => index),
    renderItem: (params) => {
      const cell = cells[params.dataIndex];
      return cell && getStatHitElement(cell);
    },
  };
}

/** The series of one gauge: the threshold band, when it has one, then the value bar. */
export function getGaugeSeries(item: GaugeItem, context: GaugeSeriesContext): GaugeSeriesOption[] {
  const bar = getGaugeBarSeries(item, context);
  return item.geometry.bandWidth > 0 ? [getGaugeBandSeries(item, context), bar] : [bar];
}
