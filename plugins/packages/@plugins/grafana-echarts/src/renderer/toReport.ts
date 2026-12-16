// The chart report: a text of the chart on screen, for the model (`renderer.102` to `renderer.110`).
import { colorManipulator, type DataFrame, type Field, getFieldDisplayName, type GrafanaTheme2 } from '@grafana/data';
import constants from '@grafana/viz-contract/registry/constants.json';
import chartTypes from '@grafana/viz-contract/registry/chart-types.json';
import { type VizLegendItem } from '@grafana/ui';
import { type ChartReportSource } from 'lib/components/chartReportContext';
import { type EChartsType } from 'lib/echarts/echarts';
import { readGridRect } from 'lib/echarts/touchNav';
import { isObject } from 'lib/grafana/panelChange/objects';
import chartOptionLists from './chartOptions.json';

const MAX_SERIES = constants.maxReportSeries.value;
const MAX_VALUE_CHARS = constants.maxMessageValueChars.value;

export interface ReportInput {
  source: ChartReportSource;
  /** `panel.type` and `panel.options` of the viz spec, as the spec gives them. */
  panelType: string;
  specOptions: Record<string, unknown>;
  specFieldConfig: Record<string, unknown>;
  /** The options and the field config defaults after the defaults of the panel. */
  options: Record<string, unknown>;
  fieldDefaults: Record<string, unknown>;
  theme: GrafanaTheme2;
}

export function chartReport(input: ReportInput): string {
  const chart = input.source.chart.current;
  if (!chart) {
    throw new Error('toReport: the chart has no instance');
  }
  const items = reportItems(input.source);
  return [
    optionsLine(input),
    ...axisLines(chart, items),
    ...seriesLines(chart, items, input.theme),
    `Legend: ${input.source.legendShown ? 'shown' : 'not shown'}`,
    plotLine(chart),
  ].join('\n');
}

interface ReportItem {
  item: VizLegendItem;
  /** The field of the item, for an item that is a field. */
  field?: Field;
  /** The place of the field in the frames, for the order of `renderer.106`. */
  place?: number;
}

/** `renderer.106`: the items of the legend, also when the chart shows none (`renderer.70`), fields in frame order. */
function reportItems({ chartModule, chartContext }: ChartReportSource): ReportItem[] {
  const frames = chartContext.frames;
  const items = chartModule.buildLegendItems(chartContext, []).map((item) => ({ item, ...fieldOf(item, frames) }));
  const order = ({ place }: ReportItem) => place ?? Number.MAX_SAFE_INTEGER;
  return items.every((item) => item.place !== undefined) ? [...items].sort((a, b) => order(a) - order(b)) : items;
}

/**
 * The field of a legend item. A family gives `fieldIndex`, or a key `<frame>-<field>`. The index can be of other
 * frames than the frames of the chart, so the field counts only if its display name is the label of the item.
 * https://grafana.com/developers/plugin-tools/reference/grafana-data/getfielddisplayname
 */
function fieldOf(item: VizLegendItem, frames: DataFrame[]): { field?: Field; place?: number } {
  const named = (frameIndex: number, fieldIndex: number) => {
    const field = frames[frameIndex]?.fields[fieldIndex];
    // A chord, a node graph or a sankey names an item by a text field: only a number field has the points.
    return field?.type === 'number' && getFieldDisplayName(field, frames[frameIndex], frames) === item.label
      ? { field, place: frameIndex * 1e6 + fieldIndex }
      : undefined;
  };
  const key = /^(\d+)-(\d+)$/.exec(item.getItemKey?.() ?? '');
  const found =
    (item.fieldIndex && named(item.fieldIndex.frameIndex, item.fieldIndex.fieldIndex)) ||
    (key && named(Number(key[1]), Number(key[2])));
  // A node of a chord, a node graph or a sankey is not a field. Their frames can have a number field with the name
  // of a node (`relations/chartModule.ts`).
  if (found || item.getItemKey?.().startsWith('relations-')) {
    return found || {};
  }
  for (const [frameIndex, frame] of frames.entries()) {
    for (const fieldIndex of frame.fields.keys()) {
      const byName = named(frameIndex, fieldIndex);
      if (byName) {
        return byName;
      }
    }
  }
  return {};
}

/** `renderer.104`: the options of the chart that are not the default, in the order of `chart-options.json`. */
function optionsLine(input: ReportInput): string {
  const all: Partial<Record<string, Record<'options' | 'fieldConfig', ReportOption[]>>> = chartOptionLists;
  const lists = all[chartName(input)];
  const pick = (list: ReportOption[], drawn: Record<string, unknown>, spec: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const option of list ?? []) {
      const value = valueAt(drawn, option.path);
      const set = 'default' in option ? !equal(value, option.default) : valueAt(spec, option.path) !== undefined;
      if (value !== undefined && set) {
        out[option.path] = value;
      }
    }
    return out;
  };
  const specDefaults = isObject(input.specFieldConfig.defaults) ? input.specFieldConfig.defaults : {};
  const text = JSON.stringify({
    options: pick(lists?.options ?? [], input.options, input.specOptions),
    fieldConfig: pick(lists?.fieldConfig ?? [], input.fieldDefaults, specDefaults),
  });
  // `renderer.109`: step 1 of `state.23` on the text.
  return `Options: ${removeHidden(text)}`;
}

/** The part of an option of `chart-options.json` that the options line reads. */
interface ReportOption {
  path: string;
  default?: unknown;
}

/** The chart row of the panel: the row of the panel type whose options the panel has. */
function chartName({ panelType, options }: ReportInput): string {
  const rows = chartTypes.charts.filter((row) => row.panel === panelType);
  const matches = (row: (typeof rows)[number]) =>
    Object.entries(row.options ?? {}).every(([key, value]) =>
      // The Renderer draws the `histogram` switch as the `histogram` series type (`histogramOption.ts`).
      key === 'histogram' ? options.seriesType === 'histogram' : equal(options[key], value)
    );
  return (rows.find(matches) ?? rows[0])?.name ?? '';
}

interface AxisModel {
  axis?: { scale: { getExtent(): [number, number] } };
}

/**
 * The range that an axis shows. ECharts gives the extent of the scale only in its model, which has no public API.
 * https://github.com/apache/echarts/blob/master/src/scale/Scale.ts
 */
function extentOf(chart: EChartsType, main: 'xAxis' | 'yAxis', index: number): [number, number] | undefined {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the model of ECharts has no public type
  const model = (chart as unknown as { getModel(): { getComponent(main: string, index: number): AxisModel | null } })
    .getModel()
    .getComponent(main, index);
  return model?.axis?.scale.getExtent();
}

/** `renderer.105`: the x axes first, then the y axes. */
function axisLines(chart: EChartsType, items: ReportItem[]): string[] {
  const option: unknown = chart.getOption();
  const lines: string[] = [];
  for (const main of ['xAxis', 'yAxis'] as const) {
    const list: unknown = isObject(option) ? option[main] : undefined;
    const axes = Array.isArray(list) ? list.filter(isObject) : [];
    axes.forEach((axis, index) => {
      if (axis.show === false) {
        return;
      }
      const extent = extentOf(chart, main, index);
      if (!extent) {
        return;
      }
      const name = main === 'xAxis' ? 'x' : 'y';
      const [low, high] = extent;
      if (axis.type === 'time') {
        lines.push(`Axis ${name}: time, ${new Date(low).toISOString()} to ${new Date(high).toISOString()}`);
      } else if (axis.type === 'category') {
        lines.push(`Axis ${name}: category, ${Math.round(high - low) + 1} categories`);
      } else if (laneCount(axis) !== undefined) {
        lines.push(`Axis ${name}: category, ${laneCount(axis)} categories`);
      } else {
        const scale = axis.type === 'log' ? 'log' : 'linear';
        const unit = unitOf(chart, items, main, index);
        lines.push(
          `Axis ${name}: ${scale}, ${reportNumber(low)} to ${reportNumber(high)}, unit ${unit ? reportText(unit) : 'null'}`
        );
      }
    });
  }
  return lines;
}

/**
 * The lanes of a state timeline or a status history: a value axis from 0 to 1 with a label at each lane
 * (`getTimelineYAxis`).
 */
function laneCount(axis: Record<string, unknown>): number | undefined {
  const values = isObject(axis.axisLabel) ? axis.axisLabel.customValues : undefined;
  const lanes = axis.type === 'value' && axis.min === 0 && axis.max === 1 && axis.inverse === true;
  return lanes && Array.isArray(values) && values.length > 0 ? values.length : undefined;
}

/** The series that ECharts draws, as the chart gives them. */
function drawnSeries(chart: EChartsType): Array<Record<string, unknown>> {
  const option: unknown = chart.getOption();
  const list: unknown = isObject(option) ? option.series : undefined;
  return Array.isArray(list) ? list.filter(isObject) : [];
}

/**
 * The drawn series of each item. A series has the label of its item as its name. Items with the same label get
 * their series in the same order.
 */
function seriesOfItems(chart: EChartsType, items: ReportItem[]): Array<Record<string, unknown> | undefined> {
  const series = drawnSeries(chart);
  const seen = new Map<unknown, number>();
  return items.map(({ item }) => {
    const nth = seen.get(item.label) ?? 0;
    seen.set(item.label, nth + 1);
    return series.filter(({ name }) => name === item.label)[nth];
  });
}

/**
 * The unit of the first item on the axis. A series names its axis with `xAxisIndex` or `yAxisIndex`. A horizontal
 * bar chart has its value axes on x.
 */
function unitOf(chart: EChartsType, items: ReportItem[], main: 'xAxis' | 'yAxis', index: number): string | undefined {
  for (const [i, series] of seriesOfItems(chart, items).entries()) {
    const unit = items[i].field?.config.unit;
    if (series && (series[`${main}Index`] ?? 0) === index && unit) {
      return unit;
    }
  }
  return undefined;
}

/** `renderer.106`: the count line and one line for each of the first `maxReportSeries` items. */
function seriesLines(chart: EChartsType, items: ReportItem[], theme: GrafanaTheme2): string[] {
  const paired = seriesOfItems(chart, items);
  const hidden = items.filter(isHidden).length;
  const lines = [`Series: ${items.length - hidden} shown, ${hidden} hidden`];
  for (const [i, reportItem] of items.slice(0, MAX_SERIES).entries()) {
    const { item, field } = reportItem;
    const points = field
      ? field.values.filter((value) => typeof value === 'number' && Number.isFinite(value)).length
      : 1;
    const color = item.gradient || !item.color || drawsMixed(paired[i]) ? 'mixed' : hexColor(item.color, theme);
    lines.push(`${isHidden(reportItem) ? 'hidden' : 'shown'} ${color} ${points} points: ${reportText(item.label)}`);
  }
  if (items.length > MAX_SERIES) {
    lines.push(`… ${items.length - MAX_SERIES} more not shown`);
  }
  return lines;
}

/** `renderer.69`: a legend override or an override of the viz spec hides the item from the chart. */
const isHidden = ({ item, field }: ReportItem) => item.disabled === true || hiddenInViz(field?.config.custom);

const hiddenInViz = (custom: unknown) => isObject(custom) && isObject(custom.hideFrom) && custom.hideFrom.viz === true;

/** A candlestick draws its up and down candles in two colors. */
const drawsMixed = (series: Record<string, unknown> | undefined) =>
  series?.type === 'candlestick' || drawnColors(series).size > 1;

/**
 * The colors of the points that a series draws in a color of their own, as the thresholds color mode of a bar
 * chart does. https://echarts.apache.org/en/option.html#series-bar.data.itemStyle.color
 */
function drawnColors(series: Record<string, unknown> | undefined): Set<string> {
  const data = series?.data;
  const colors = new Set<string>();
  for (const point of Array.isArray(data) ? data : []) {
    const color = isObject(point) && isObject(point.itemStyle) ? point.itemStyle.color : undefined;
    if (typeof color === 'string') {
      colors.add(color);
    }
  }
  return colors;
}

/** A color as `#RRGGBB`, with no opacity. https://grafana.com/developers/plugin-tools/reference/theme */
function hexColor(color: string, theme: GrafanaTheme2): string {
  const hex = colorManipulator.asHexString(theme.visualization.getColorByName(color));
  // `asHexString` keeps the short forms `#RGB` and `#RGBA`.
  const full = /^#[0-9a-f]{3,4}$/i.test(hex) ? `#${[...hex.slice(1, 4)].map((digit) => digit + digit).join('')}` : hex;
  return full.slice(0, 7).toUpperCase();
}

/** `renderer.107`: the size of the plot area. A chart with no grid draws in all of the chart. */
function plotLine(chart: EChartsType): string {
  const rect = readGridRect(chart);
  const width = rect?.width ?? chart.getWidth();
  const height = rect?.height ?? chart.getHeight();
  return `Plot: ${Math.round(width)}x${Math.round(height)}`;
}

function valueAt(object: Record<string, unknown>, path: string): unknown {
  let value: unknown = object;
  for (const key of path.split('.')) {
    if (!isObject(value)) {
      return undefined;
    }
    value = value[key];
  }
  return value;
}

/**
 * Equal values as JSON, with the keys of an object in any order. Grafana gives `-Infinity` for the `null` value of
 * the first threshold step, and JSON writes both as `null`.
 */
const equal = (a: unknown, b: unknown) => sameJson(asJson(a), asJson(b));

const asJson = (value: unknown): unknown => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, i) => sameJson(value, b[i]))
    );
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && sameJson(a[key], b[key]));
  }
  return Object.is(a, b);
}

/** The four steps of `state.23` on a value from the data source (`renderer.109`). */
export function reportText(value: string): string {
  const chars = [...removeHidden(value)];
  const joiner = (char: string | undefined) => char === '\u200C' || char === '\u200D';
  const kept = chars.filter(
    (char, i) => !joiner(char) || (i > 0 && i < chars.length - 1 && !joiner(chars[i - 1]) && !joiner(chars[i + 1]))
  );
  const cut = kept.length > MAX_VALUE_CHARS ? [...kept.slice(0, MAX_VALUE_CHARS - 1), '…'] : kept;
  return JSON.stringify(cut.join(''));
}

/** Step 1 of `state.23`: the characters that do not show, and the control characters. */
const HIDDEN =
  /[\p{Cc}\p{Zl}\p{Zp}\uFE00-\uFE0F\u{E0100}-\u{E01EF}\u115F\u1160\u2800\u3164\uFFA0]|(?![\u200C\u200D])\p{Cf}/gu;

export const removeHidden = (value: string) => value.replace(HIDDEN, '');

/**
 * A number with 4 significant digits at most, as `JSON.stringify` writes it (`tool.56`). It rounds the shortest
 * decimal text, half away from zero.
 */
export function reportNumber(value: number): string {
  if (value === 0) {
    return '0';
  }
  const sign = value < 0 ? '-' : '';
  const [mantissa, expText] = Math.abs(value).toExponential().split('e');
  let exp = Number(expText);
  let digits = mantissa.replace('.', '').split('').map(Number);
  if (digits.length > 4) {
    let up = digits[4] >= 5;
    digits = digits.slice(0, 4);
    for (let i = 3; up && i >= 0; i--) {
      digits[i] = (digits[i] + 1) % 10;
      up = digits[i] === 0;
    }
    if (up) {
      digits = [1, ...digits.slice(0, 3)];
      exp++;
    }
  }
  while (digits.length > 1 && digits[digits.length - 1] === 0) {
    digits.pop();
  }
  const text = digits.join('');
  if (exp >= 21 || exp < -6) {
    const lead = text.length > 1 ? `${text[0]}.${text.slice(1)}` : text;
    return `${sign}${lead}e${exp >= 0 ? '+' : ''}${exp}`;
  }
  if (exp < 0) {
    return `${sign}0.${'0'.repeat(-exp - 1)}${text}`;
  }
  return text.length <= exp + 1
    ? `${sign}${text}${'0'.repeat(exp + 1 - text.length)}`
    : `${sign}${text.slice(0, exp + 1)}.${text.slice(exp + 1)}`;
}
