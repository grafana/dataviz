// v0alpha0 is a closed preview. Reject unknown choices instead of drawing a different chart.
function check(value, shape, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Expected an object at ${path}`);
  }
  for (const [key, item] of Object.entries(value)) {
    if (!Object.hasOwn(shape, key) || !shape[key](item)) {
      throw new TypeError(`Unsupported ${path}.${key}`);
    }
  }
  return true;
}

const oneOf =
  (...choices) =>
  (value) =>
    choices.includes(value);
const text = (value) => typeof value === 'string';
const fields = {
  unit: text,
  decimals: (value) => Number.isInteger(value) && value >= 0,
  min: Number.isFinite,
  max: Number.isFinite,
};

function override(rule) {
  check(rule, { matcher: Boolean, properties: Array.isArray }, 'override');
  check(rule.matcher, { id: oneOf('byName'), options: text }, 'matcher');
  return (
    rule.matcher.id === 'byName' &&
    text(rule.matcher.options) &&
    rule.properties?.every((property) => {
      check(property, { id: text, value: () => true }, 'property');
      return Object.hasOwn(fields, property.id) && fields[property.id](property.value);
    })
  );
}

const legendOptions = {
  showLegend: (value) => typeof value === 'boolean',
  displayMode: oneOf('list', 'table', 'hidden'),
  placement: oneOf('bottom', 'right'),
  calcs: (values) => Array.isArray(values) && values.every(oneOf('min', 'max', 'mean', 'sum', 'last', 'lastNotNull')),
};

const supported = {
  title: text,
  vizType: oneOf('line', 'bar', 'scatter', 'effectScatter', 'candlestick', 'boxplot', 'histogram'),
  targets: (items) =>
    Array.isArray(items) && items.every((target) => check(target, { refId: text }, 'target') && Boolean(target.refId)),
  legend: (value) => check(value, legendOptions, 'legend'),
  tooltip: (value) => check(value, { mode: oneOf('single', 'multi', 'none') }, 'tooltip'),
  fieldConfig: (value) =>
    check(
      value,
      {
        defaults: (defaults) => check(defaults, fields, 'fieldConfig.defaults'),
        overrides: (rules) => Array.isArray(rules) && rules.every(override),
      },
      'fieldConfig'
    ),
};

export function cartesianPanel(spec) {
  if (spec != null && Object.hasOwn(spec, 'task')) {
    throw new TypeError('The intent extension (spec.task) is unavailable in this renderer');
  }
  check(spec, supported, 'spec');
  if (!Object.hasOwn(spec, 'vizType')) {
    throw new TypeError('Expected an explicit Cartesian vizType');
  }
  const options = { seriesType: spec.vizType };
  if (spec.legend) {
    options.legend =
      spec.legend.displayMode === 'hidden' ? { ...spec.legend, displayMode: 'list', showLegend: false } : spec.legend;
  }
  if (spec.tooltip) {
    options.tooltip = spec.tooltip;
  }
  const { title, targets, fieldConfig } = spec;
  return { type: 'grafana-echartscartesian-panel', title, targets, fieldConfig, options };
}
