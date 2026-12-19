import { colorManipulator } from '@grafana/data';

type Properties = Record<string, unknown>;
function object(value: unknown): value is Properties {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Apply only the extra channels that native panel options cannot express.
// ECharts itemStyle.opacity fades both fill and stroke, so set color alpha separately.
// https://echarts.apache.org/en/option.html#series-pie.itemStyle
function paintItem(item: Properties, paint: Properties, inherited: Properties = {}) {
  const style = { ...inherited, ...(object(item.itemStyle) ? item.itemStyle : {}) };
  const color = style.color;
  const border = style.borderColor ?? color;
  if (typeof paint.fill === 'number' && typeof color === 'string') {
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

export function applyRendererPaint(series: unknown, rules: unknown) {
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
    } else if (paint && entry.type === 'bar') {
      const inherited = object(entry.itemStyle) ? entry.itemStyle : {};
      paintItem(entry, paint);
      if (Array.isArray(entry.data)) {
        for (const point of entry.data) {
          if (object(point) && object(point.itemStyle)) {
            paintItem(point, paint, inherited);
          }
        }
      }
    } else if (['pie', 'graph', 'radar'].includes(String(entry.type)) && Array.isArray(entry.data)) {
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
          paintItem(item, channels);
        }
      }
    }
  }
}
