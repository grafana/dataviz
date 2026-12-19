import { colorManipulator } from '@grafana/data';

type Properties = Record<string, unknown>;
function object(value: unknown): value is Properties {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Apply only the extra channels that native panel options cannot express.
// ECharts itemStyle.opacity fades both fill and stroke, so set color alpha separately.
// https://echarts.apache.org/en/option.html#series-pie.itemStyle
function paintItem(item: Properties, paint: Properties, inherited: Properties = {}, flowNode = false) {
  const style = { ...inherited, ...(object(item.itemStyle) ? item.itemStyle : {}) };
  const color = style.color;
  const border = style.borderColor ?? color;
  if (flowNode && typeof paint.fill === 'number') {
    // Sankey and chord use endpoint colors for links, including gradients.
    style.opacity = paint.fill;
  } else if (typeof paint.fill === 'number' && typeof color === 'string') {
    style.color = colorManipulator.alpha(colorManipulator.asHexString(color), paint.fill);
  }
  if (typeof paint.width === 'number') {
    style.borderWidth = paint.width;
  }
  if (typeof border === 'string') {
    style.borderColor =
      typeof paint.opacity === 'number'
        ? colorManipulator.alpha(colorManipulator.asHexString(border), paint.opacity)
        : border;
  }
  if (paint.style !== undefined) {
    style.borderType = paint.style;
  }
  item.itemStyle = style;
}

// ECharts draws rising and falling candles with independent colors. These
// are the unthemed defaults from CandlestickSeries, used only for missing colors.
// https://echarts.apache.org/en/option.html#series-candlestick.itemStyle
function paintCandles(entry: Properties, paint: Properties) {
  const style = {
    color: '#eb5454',
    color0: '#47b262',
    borderColor: '#eb5454',
    borderColor0: '#47b262',
    ...(object(entry.itemStyle) ? entry.itemStyle : {}),
  };
  const falling = { itemStyle: { color: style.color0, borderColor: style.borderColor0 } };
  paintItem(falling, paint);
  entry.itemStyle = { ...style, color0: falling.itemStyle.color, borderColor0: falling.itemStyle.borderColor };
  paintItem(entry, paint);
  // Large mode draws only a line and cannot display painted candle bodies.
  entry.large = false;
}

function paintLine(item: Properties, paint: Properties) {
  const style = object(item.lineStyle) ? { ...item.lineStyle } : {};
  if (paint.width !== undefined) {
    style.width = paint.width;
  }
  if (paint.opacity !== undefined) {
    style.opacity = paint.opacity;
  }
  if (paint.style !== undefined) {
    style.type = paint.style;
  }
  item.lineStyle = style;
  if (paint.fill !== undefined) {
    item.areaStyle = { opacity: paint.fill };
  }
}

export function applyRendererPaint(series: unknown, rules: unknown, seriesType?: string) {
  if (!Array.isArray(rules)) {
    return;
  }
  const defaults: Properties = {};
  const overrides = new Map<string, Properties>();
  for (const rule of rules) {
    if (!object(rule)) {
      continue;
    }
    if (typeof rule.field === 'string') {
      overrides.set(rule.field, { ...overrides.get(rule.field), ...rule });
    } else {
      Object.assign(defaults, rule);
    }
  }
  const hasDefaults = Object.keys(defaults).length > 0;
  const resolve = (name: unknown) =>
    typeof name === 'string' && overrides.has(name)
      ? { ...defaults, ...overrides.get(name) }
      : hasDefaults
        ? defaults
        : undefined;
  for (const entry of Array.isArray(series) ? series : [series]) {
    if (!object(entry)) {
      continue;
    }
    const paint = resolve(entry.name);
    if (paint && (entry.type === 'line' || entry.type === 'parallel')) {
      paintLine(entry, paint);
    } else if (paint && entry.type === 'candlestick') {
      paintCandles(entry, paint);
    } else if (paint && entry.type === 'boxplot') {
      paintItem(entry, paint);
    } else if (paint && (entry.type === 'bar' || entry.type === 'scatter' || entry.type === 'effectScatter')) {
      // Box plots use separate scatter series for mean and outlier markers.
      if (seriesType === 'boxplot') {
        continue;
      }
      const inherited = object(entry.itemStyle) ? entry.itemStyle : {};
      paintItem(entry, paint);
      if (Array.isArray(entry.data)) {
        for (const point of entry.data) {
          if (object(point) && object(point.itemStyle)) {
            paintItem(point, paint, inherited);
          }
        }
      }
    } else if (
      ['pie', 'graph', 'radar', 'funnel', 'sankey', 'chord'].includes(String(entry.type)) &&
      Array.isArray(entry.data)
    ) {
      for (const item of entry.data) {
        if (!object(item)) {
          continue;
        }
        const channels = resolve(item.name);
        if (!channels) {
          continue;
        }
        if (entry.type === 'radar') {
          paintLine(item, channels);
        } else {
          paintItem(item, channels, {}, entry.type === 'sankey' || entry.type === 'chord');
        }
      }
    }
  }
}
