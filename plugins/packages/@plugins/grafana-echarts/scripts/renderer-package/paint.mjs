// Each leaf maps to a panel option, a custom field setting, or an identically
// named renderer paint channel when the native panel has no equivalent.
const outline = { width: 'width', opacity: 'opacity', style: 'style' };
const item = { fill: 'fill', ...outline };
const mark = { defaults: item, rule: item };
// Flow diagrams derive link colors from node colors. Apply opacity to the
// node as a whole, leaving the shared endpoint color intact.
const node = { fill: 'fill', width: 'width', style: 'style' };
const flow = { defaults: node, rule: node };
const field = { fill: 'custom.fillOpacity', width: 'custom.lineWidth' };
const pie = { defaults: { ...item, width: 'sliceBorderWidth' }, rule: item };
const line = { ...field, style: 'custom.lineStyle', opacity: 'opacity' };
export const paint = {
  line: { defaults: { ...line, fill: 'fillOpacity', width: 'lineWidth' }, rule: line },
  bar: {
    defaults: { ...item, fill: 'barFillOpacity', width: 'lineWidth' },
    rule: { ...item, width: 'custom.lineWidth' },
  },
  histogram: { defaults: { ...field, fill: 'barFillOpacity' }, rule: field },
  stateTimeline: { defaults: field, rule: field },
  statusHistory: { defaults: field, rule: field },
  pie,
  donut: pie,
  graph: mark,
  boxplot: mark,
  scatter: mark,
  effectScatter: mark,
  bubble: mark,
  candlestick: mark,
  funnel: mark,
  sankey: flow,
  chord: flow,
  radar: { defaults: { ...item, width: 'radarLineWidth' }, rule: item },
  parallel: { defaults: { ...outline, width: 'parallelLineWidth', opacity: 'parallelLineOpacity' } },
  streamgraph: { defaults: { fill: 'streamFillOpacity', width: 'streamBorderWidth' } },
};

export function lowerPaint(type, { fill, stroke }, options, custom, fieldName) {
  if (!fill && !stroke) {
    return;
  }
  const routes = fieldName === undefined ? paint[type].defaults : paint[type].rule;
  const extra = {};
  for (const [key, value] of Object.entries({ ...stroke, fill: fill?.opacity })) {
    if (value === undefined) {
      continue;
    }
    const path = routes[key];
    const native = key === 'fill' || key === 'opacity' ? toPercent(value) : value;
    if (path === key) {
      extra[key] = value;
    } else if (path.startsWith('custom.')) {
      custom[path.slice(7)] =
        key === 'style' ? { fill: { solid: 'solid', dashed: 'dash', dotted: 'dot' }[value] } : native;
    } else {
      options[path] = native;
    }
  }
  if (Object.keys(extra).length) {
    (options.rendererPaint ??= []).push({ ...extra, ...(fieldName !== undefined && { field: fieldName }) });
  }
}

// Avoid turning 0.29 into 28.999999999999996 while preserving fractional percentages.
export function toPercent(fraction) {
  const percent = fraction * 100;
  const nearest = Math.round(percent);
  return Math.abs(percent - nearest) <= Number.EPSILON * percent ? nearest : percent;
}
