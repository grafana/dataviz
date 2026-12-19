import { toPercent } from './paint.mjs';
import { lowerPresentation } from './presentation.mjs';
import { pathsFor, percentPaths, validatorFor } from './options.mjs';

// v0alpha0 is a closed preview. Reject unknown choices instead of drawing a different chart.
function target(value) {
  return (
    value && typeof value === 'object' && Object.keys(value).length === 1 && text(value.refId) && Boolean(value.refId)
  );
}
const text = (value) => typeof value === 'string';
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
  targets: (items) => Array.isArray(items) && items.every(target),
};

// Only walk authored settings. Arrays and objects such as mappings or map layers
// are opaque once their registered native path is reached.
function lowerSettings(settings, paths, options, custom) {
  for (const [key, value] of Object.entries(settings)) {
    const path = paths[key];
    if (!Array.isArray(path)) {
      lowerSettings(value, path, options, custom);
      continue;
    }
    const field = path[0] === 'custom';
    let target = field ? custom : options;
    for (let i = field ? 1 : 0; i < path.length - 1; i++) {
      target = target[path[i]] ??= {};
    }
    const name = path.at(-1);
    if (name === 'view' && value.padding !== undefined) {
      target[name] = { ...value, padding: toPercent(value.padding) };
    } else {
      target[name] = percentPaths.has(name) ? toPercent(value) : value;
    }
  }
}

export function resolvePanel(spec) {
  if (spec != null && Object.hasOwn(spec, 'task')) {
    throw new TypeError('The intent extension (spec.task) is unavailable in this renderer');
  }
  if (!spec || !Object.hasOwn(spec, 'vizType')) {
    throw new TypeError('Expected an explicit vizType');
  }
  const { vizType, title, targets, ...settings } = spec;
  for (const [key, validate] of Object.entries(supported)) {
    if (Object.hasOwn(spec, key) && !validate(spec[key])) {
      throw new TypeError('Unsupported spec.' + key);
    }
  }
  const native = {};
  const custom = {};
  const fieldConfig = lowerPresentation(vizType, settings, native, custom);
  const validate = validatorFor(vizType);
  if (!validate(settings)) {
    const error = validate.errors[0];
    const key = error.params.additionalProperty;
    const path = error.instancePath.replaceAll('/', '.') + (key ? '.' + key : '');
    throw new TypeError(`Unsupported spec${path} for ${vizType}: ${error.message}`);
  }
  const scale = settings.scales?.y;
  if (scale?.base !== undefined && scale.type !== 'log') {
    throw new TypeError('scales.y.base requires type "log"');
  }
  const { type, options: defaults } = panels[vizType];
  lowerSettings(settings, pathsFor(vizType), native, custom);
  const options = { ...defaults, ...native };
  if (native.reduceOptions && defaults.reduceOptions) {
    options.reduceOptions = { ...defaults.reduceOptions, ...native.reduceOptions };
  }
  if (options.legend?.displayMode !== undefined) {
    const visible = options.legend.displayMode !== 'none';
    options.legend.showLegend = visible;
    if (!visible) {
      options.legend.displayMode = 'list';
    }
  }
  let resolvedFields = fieldConfig;
  if (Object.keys(custom).length) {
    resolvedFields = {
      overrides: [],
      ...fieldConfig,
      defaults: { ...fieldConfig?.defaults, custom: { ...fieldConfig?.defaults?.custom, ...custom } },
    };
  }
  return { type, title, targets, fieldConfig: resolvedFields, options };
}
