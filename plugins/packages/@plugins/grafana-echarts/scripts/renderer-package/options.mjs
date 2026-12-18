// Build and test only. Ship precompiled validators so consumers need neither Ajv nor eval.
import { createRequire } from 'node:module';
import Ajv from 'ajv';
import standaloneCode from 'ajv/dist/standalone/index.js';

import { marks } from './marks.mjs';

const charts = createRequire(import.meta.url)('../../src/renderer/chartOptions.json');
const families = {
  line: 'cartesian',
  bar: 'cartesian',
  scatter: 'cartesian',
  effectScatter: 'cartesian',
  boxplot: 'cartesian',
  candlestick: 'cartesian',
  histogram: 'cartesian',
  donut: 'pie',
  treemap: 'hierarchy',
  sunburst: 'hierarchy',
  graph: 'relations',
  sankey: 'relations',
  chord: 'relations',
  matrix: 'heatmap',
  streamgraph: 'stream',
  bubble: 'stream',
  stateTimeline: 'timeline',
  statusHistory: 'timeline',
};
const aliases = {
  flamegraph: 'sunburst',
  line: 'timeseries',
  scatter: 'timeseries',
  effectScatter: 'timeseries',
  bar: 'barchart',
  pie: 'piechart',
  donut: 'piechart',
  graph: 'nodeGraph',
  map: 'geomap',
  matrix: 'heatmap',
  stateTimeline: 'state-timeline',
  statusHistory: 'status-history',
};

// GVS view properties and the single mark's properties sit beside vizType.
// All other panel paths stay nested under options. One writable path per setting.
function publicPath(vizType, path) {
  if (path.startsWith('performance.') || path.startsWith('legend.') || path.startsWith('tooltip.') || path === 'sort') {
    return path;
  }
  if (path === 'pieType' || path === 'relationsLayout') {
    return 'layout';
  }
  if (path === 'rowHeight') {
    return 'rowFill';
  }
  if (path === 'mergeValues' || path === 'showValue') {
    return path;
  }
  if (vizType === 'bar' && path === 'showValues') {
    return 'showValue';
  }
  if (vizType === 'bar' && path === 'orientation') {
    return path;
  }
  if (vizType === 'stat' && ['textMode', 'colorMode', 'graphMode', 'justifyMode', 'showPercentChange'].includes(path)) {
    return path;
  }
  if (path === 'displayLabels' && ['pie', 'donut'].includes(vizType)) {
    return path;
  }
  return `options.${families[vizType] ?? vizType}.${path}`;
}

const cartesianStyles = new Set([
  ...Object.values(marks.bar.bar),
  ...Object.values(marks.line.line),
  ...Object.values(marks.line.point),
]);
const group = () => ({ type: 'object', additionalProperties: false, properties: {} });
// Use the standard field schemas shared by the panels that register them.
const fieldDefaults = group();
for (const key of ['unit', 'decimals', 'min', 'max', 'color', 'thresholds', 'fieldMinMax', 'noValue', 'mappings']) {
  const { schema } = charts.timeseries.fieldConfig.find((entry) => entry.path === key);
  if (key === 'mappings') {
    // Exact values are arbitrary keys. Each has the same result shape as a range.
    const mappings = structuredClone(schema);
    const variant = (type) =>
      mappings.items.anyOf.find((item) => item.properties.type.enum.includes(type)).properties.options;
    variant('value').additionalProperties = variant('range').properties.result;
    fieldDefaults.properties[key] = mappings;
  } else {
    fieldDefaults.properties[key] = schema;
  }
}

// Share one validator and declaration across charts with the same capabilities.
export function presentationKey(type) {
  const fields = charts[aliases[type] ?? type].fieldConfig;
  if (fields.some((item) => item.path === 'custom.thresholdsStyle.mode')) {
    return 'Guides';
  }
  if (families[type] === 'relations') {
    return 'Relations';
  }
  return fields.some((item) => item.path === 'custom.hideFrom') ? 'Series' : 'Basic';
}

function presentationSchema(key) {
  const result = structuredClone(fieldDefaults);
  const fields = result.properties;
  if (key === 'Relations') {
    delete fields.noValue;
  }
  if (key === 'Guides') {
    const { schema } = charts.timeseries.fieldConfig.find((item) => item.path === 'custom.thresholdsStyle.mode');
    // A guide can use thresholds supplied by the field or a preceding rule.
    fields.thresholds.properties.show = schema;
    fields.thresholds = {
      anyOf: [fields.thresholds, { ...group(), properties: { show: schema }, required: ['show'] }],
    };
  }
  const rule = { ...group(), required: ['field'], minProperties: 2 };
  rule.properties = { ...fields, field: { type: 'string', pattern: '.' }, displayName: { type: 'string' } };
  if (key !== 'Basic') {
    rule.properties.visibility = {
      ...group(),
      minProperties: 1,
      properties: { viz: { type: 'boolean' }, legend: { type: 'boolean' }, tooltip: { type: 'boolean' } },
    };
  }
  fields.overrides = { type: 'array', items: rule };
  return result;
}
export const presentations = Object.fromEntries(
  ['Guides', 'Relations', 'Series', 'Basic'].map((key) => [key, presentationSchema(key)])
);
export const fieldKeys = Object.keys(presentations.Guides.properties);
export const presentationFor = (type) => validatorFor(presentationKey(type));

export function optionSchema(vizType) {
  const root = group();
  const chart = charts[aliases[vizType] ?? vizType];
  const stylePaths = new Set();
  for (const [mark, settings] of Object.entries(marks[vizType] ?? {})) {
    const fields = group();
    for (const [key, path] of Object.entries(settings)) {
      const catalog = path.startsWith('custom.') ? chart.fieldConfig : chart.options;
      // Histograms draw bars in bucket coordinates and share the bar width scale.
      const source = vizType === 'histogram' && path === 'barWidth' ? charts.barchart.options : catalog;
      const entry = source.find((item) => item.path === path || path.startsWith(item.path + '.'));
      stylePaths.add(entry.path);
      const part = path.slice(entry.path.length + 1);
      const value = part
        ? { ...entry.schema.properties[part], description: entry.description, default: entry.default?.[part] }
        : { ...entry.schema, description: entry.description, default: entry.default };
      if (path === 'barWidthFactor') {
        value.minimum *= 100;
        value.maximum *= 100;
        if (value.default !== undefined) {
          value.default *= 100;
        }
        value.description = 'Gauge bar width as a percentage of the radius.';
      }
      fields.properties[key] = value;
    }
    const [groupKey, axis] = mark.split('.');
    if (axis) {
      root.properties[groupKey] ??= group();
      root.properties[groupKey].properties[axis] = fields;
    } else {
      root.properties.options ??= group();
      root.properties.options.properties[groupKey] = fields;
    }
  }
  for (const { path, schema, description, default: initial } of chart.options) {
    // Motion belongs to a future extension. Only line series use downsampling.
    if (
      path.startsWith('animation.') ||
      path === 'relationsLayoutAnimation' ||
      (path === 'performance.downsampling' && vizType !== 'line')
    ) {
      continue;
    }
    // Flame graphs share hierarchy controls. Matrix cells use category axes.
    if (vizType === 'flamegraph' && !path.startsWith('legend.') && !path.startsWith('tooltip.')) {
      continue;
    }
    if (vizType === 'matrix' && (path.startsWith('yAxis.') || path.startsWith('rowsFrame.'))) {
      continue;
    }
    // The Cartesian catalog includes styles for other series in a mixed panel.
    if (stylePaths.has(path) || (families[vizType] === 'cartesian' && cartesianStyles.has(path))) {
      continue;
    }
    if ((vizType === 'donut' && path === 'pieType') || (vizType === 'matrix' && path === 'heatmapLayout')) {
      continue;
    }
    const keys = publicPath(vizType, path).split('.');
    const last = keys.pop();
    let parent = root;
    for (const key of keys) {
      parent = parent.properties[key] ??= group();
    }
    const value = { ...schema, description, default: initial };
    if (path === 'legend.displayMode') {
      value.enum = [...schema.enum, 'hidden'];
    }
    if (last === 'displayLabels' && parent === root) {
      // GVS uses an array even for a single label.
      parent.properties[last] = {
        type: 'array',
        items: { type: 'string', ...schema.anyOf.find((s) => s.type === 'array').items },
        uniqueItems: true,
        description,
      };
    } else {
      parent.properties[last] = value;
    }
  }
  return root;
}

const ajv = new Ajv({ ownProperties: true, code: { source: true, esm: true }, strict: false });
export function validatorFor(type) {
  if (!ajv.getSchema(type)) {
    ajv.addSchema(presentations[type] ?? optionSchema(type), type);
  }
  return ajv.getSchema(type);
}

export function validatorModule(names) {
  const keys = Object.fromEntries(names.map((name) => [name, presentationKey(name)]));
  names = [...names, ...Object.keys(presentations)];
  for (const name of names) {
    validatorFor(name);
  }
  const code = standaloneCode(ajv, Object.fromEntries(names.map((name) => [name, name])));
  if (code.includes('require(')) {
    throw Error('Panel validators must run without Node dependencies');
  }
  return (
    code +
    `\nexport const fieldKeys = ${JSON.stringify(fieldKeys)};\nconst keys = ${JSON.stringify(keys)};\nexport const presentationFor = type => validatorFor(keys[type]);\n` +
    '\nconst validators = {' +
    names.join(',') +
    '};\nexport const validatorFor = type => validators[type];\n'
  );
}
