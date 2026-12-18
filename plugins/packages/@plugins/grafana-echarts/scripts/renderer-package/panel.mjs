import { lowerSettings } from './marks.mjs';
import { supportsVisibility, validatorFor } from './options.mjs';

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
function validateFields(value) {
  const validate = validatorFor('fieldDefaults');
  if (!validate(value)) {
    const error = validate.errors[0];
    throw new TypeError(`Invalid fieldConfig${error.instancePath.replaceAll('/', '.')}: ${error.message}`);
  }
  return true;
}

function override(rule) {
  check(rule, { matcher: Boolean, properties: Array.isArray }, 'override');
  check(rule.matcher, { id: oneOf('byName'), options: text }, 'matcher');
  return (
    rule.matcher.id === 'byName' &&
    text(rule.matcher.options) &&
    rule.properties?.every((property) => {
      check(property, { id: text, value: () => true }, 'property');
      if (property.id === 'custom.hideFrom') {
        const flag = (value) => typeof value === 'boolean';
        return (
          check(property.value, { viz: flag, legend: flag, tooltip: flag }, 'custom.hideFrom') &&
          Object.keys(property.value).length > 0
        );
      }
      if (property.id === 'displayName') {
        return text(property.value);
      }
      return text(property.id) && property.value !== undefined && validateFields({ [property.id]: property.value });
    })
  );
}

export const panels = {
  line: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'line' } },
  bar: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'bar' } },
  scatter: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'scatter' } },
  effectScatter: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'effectScatter' } },
  candlestick: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'candlestick' } },
  boxplot: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'boxplot' } },
  histogram: { type: 'grafana-echartscartesian-panel', options: { seriesType: 'histogram' } },
  pie: {
    type: 'grafana-echartsparttowhole-panel',
    options: { reduceOptions: { values: true, calcs: [] }, seriesType: 'pie' },
  },
  donut: {
    type: 'grafana-echartsparttowhole-panel',
    options: { reduceOptions: { values: true, calcs: [] }, seriesType: 'pie', pieType: 'donut' },
  },
  funnel: {
    type: 'grafana-echartsparttowhole-panel',
    options: { reduceOptions: { values: true, calcs: [] }, seriesType: 'funnel' },
  },
  treemap: { type: 'grafana-echartshierarchy-panel', options: { seriesType: 'treemap' } },
  sunburst: { type: 'grafana-echartshierarchy-panel', options: { seriesType: 'sunburst' } },
  flamegraph: { type: 'grafana-echartshierarchy-panel', options: { seriesType: 'flamegraph' } },
  radar: { type: 'grafana-echartsmultivariate-panel', options: { seriesType: 'radar' } },
  parallel: { type: 'grafana-echartsmultivariate-panel', options: { seriesType: 'parallel' } },
  graph: { type: 'grafana-relations-panel', options: { seriesType: 'graph' } },
  sankey: { type: 'grafana-relations-panel', options: { seriesType: 'sankey' } },
  chord: { type: 'grafana-relations-panel', options: { seriesType: 'chord' } },
  heatmap: { type: 'grafana-echartsheatmap-panel', options: {} },
  matrix: { type: 'grafana-echartsheatmap-panel', options: { heatmapLayout: 'matrix' } },
  map: { type: 'grafana-echartsgeo-panel', options: {} },
  streamgraph: { type: 'grafana-echartsstream-panel', options: { streamChartType: 'river' } },
  bubble: { type: 'grafana-echartsstream-panel', options: { streamChartType: 'bubble' } },
  gauge: { type: 'grafana-echartsgauge-panel', options: {} },
  stat: { type: 'grafana-echartsstat-panel', options: {} },
  stateTimeline: { type: 'grafana-echartsstatetimeline-panel', options: {} },
  statusHistory: { type: 'grafana-echartsstatushistory-panel', options: {} },
};

const supported = {
  title: text,
  vizType: (value) => text(value) && Object.hasOwn(panels, value),
  targets: (items) =>
    Array.isArray(items) && items.every((target) => check(target, { refId: text }, 'target') && Boolean(target.refId)),
  fieldConfig: (value) =>
    check(
      value,
      {
        defaults: validateFields,
        overrides: (rules) => Array.isArray(rules) && rules.every(override),
      },
      'fieldConfig'
    ),
};

export function resolvePanel(spec) {
  if (spec != null && Object.hasOwn(spec, 'task')) {
    throw new TypeError('The intent extension (spec.task) is unavailable in this renderer');
  }
  if (!spec || !Object.hasOwn(spec, 'vizType')) {
    throw new TypeError('Expected an explicit vizType');
  }
  const { vizType, title, targets, fieldConfig, ...settings } = spec;
  for (const [key, validate] of Object.entries(supported)) {
    if (Object.hasOwn(spec, key) && !validate(spec[key])) {
      throw new TypeError('Unsupported spec.' + key);
    }
  }
  if (
    panels[vizType].type === 'grafana-relations-panel' &&
    (fieldConfig?.defaults?.noValue !== undefined ||
      fieldConfig?.overrides?.some((rule) => rule.properties.some((property) => property.id === 'noValue')))
  ) {
    throw new TypeError(`Unsupported fieldConfig.noValue for ${vizType}`);
  }
  if (
    !supportsVisibility(vizType) &&
    fieldConfig?.overrides?.some((rule) => rule.properties.some((property) => property.id === 'custom.hideFrom'))
  ) {
    throw new TypeError(`Unsupported custom.hideFrom for ${vizType}`);
  }
  const validate = validatorFor(vizType);
  if (!validate(settings)) {
    const error = validate.errors[0];
    const key = error.params.additionalProperty;
    const path = error.instancePath.replaceAll('/', '.') + (key ? '.' + key : '');
    throw new TypeError(`Unsupported spec${path} for ${vizType}: ${error.message}`);
  }
  const scale = settings.options?.scales?.y;
  if (scale?.log !== undefined && scale.type !== 'log') {
    throw new TypeError('options.scales.y.log requires type "log"');
  }
  const { type, options: defaults } = panels[vizType];
  const { options: groups, layout, rowFill, showValue, ...shared } = settings;
  const { options: native, fieldConfig: resolvedFields } = lowerSettings(vizType, groups, fieldConfig);
  const options = { ...defaults, ...native, ...shared };
  if (native?.reduceOptions && defaults.reduceOptions) {
    options.reduceOptions = { ...defaults.reduceOptions, ...native.reduceOptions };
  }
  if (layout !== undefined) {
    options[vizType === 'graph' ? 'relationsLayout' : 'pieType'] = layout;
  }
  if (rowFill !== undefined) {
    options.rowHeight = rowFill;
  }
  if (showValue !== undefined) {
    options[vizType === 'bar' ? 'showValues' : 'showValue'] = showValue;
  }
  if (options.legend?.displayMode === 'hidden') {
    options.legend = { ...options.legend, displayMode: 'list', showLegend: false };
  }
  return { type, title, targets, fieldConfig: resolvedFields, options };
}
