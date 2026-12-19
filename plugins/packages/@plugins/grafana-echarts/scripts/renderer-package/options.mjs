// Build and test only. Ship precompiled validators so consumers need neither Ajv nor eval.
import { createRequire } from 'node:module';
import Ajv from 'ajv';
import standaloneCode from 'ajv/dist/standalone/index.js';

import { paint } from './paint.mjs';
import { marks, optionPaths } from './marks.mjs';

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
  if (Object.hasOwn(optionPaths, path)) {
    return 'options.' + optionPaths[path];
  }
  if (path === 'legend.displayMode') {
    return 'legend.mode';
  }
  if (path === 'legend.enableFacetedFilter') {
    return 'legend.facetedFilter';
  }
  if (path.startsWith('performance.') || path.startsWith('legend.') || path.startsWith('tooltip.') || path === 'sort') {
    return path;
  }
  if (path === 'pieType' || path === 'relationsLayout') {
    return 'layout';
  }
  if (path === 'rowHeight') {
    return 'rowFill';
  }
  if (path === 'mergeValues' || path === 'showValue' || path === 'stacking') {
    return path;
  }
  if (vizType === 'bar' && path === 'showValues') {
    return 'showValue';
  }
  if (['orientation', 'funnelOrient', 'relationsSankeyOrient', 'parallelLayout'].includes(path)) {
    return 'orientation';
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
  ...Object.values(paint.line.defaults),
  ...Object.values(paint.bar.defaults),
  ...Object.values(marks.bar.bar),
  ...Object.values(marks.line.line),
  ...Object.values(marks.line.point),
]);
const group = () => ({ type: 'object', additionalProperties: false, properties: {} });
// Use the standard field schemas shared by the panels that register them.
const fieldDefaults = group();
const fieldSchema = (key) => charts.timeseries.fieldConfig.find((entry) => entry.path === key).schema;
fieldDefaults.properties.domain = {
  ...group(),
  minProperties: 1,
  properties: {
    min: fieldSchema('min'),
    max: fieldSchema('max'),
    infer: { enum: ['shared', 'perField'] },
  },
};
for (const key of ['unit', 'decimals', 'color', 'thresholds', 'noValue', 'mappings']) {
  const schema = fieldSchema(key);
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

const color = fieldSchema('color');
const modes = color.properties.mode.enum;
const colorVariant = (ids, extra = {}) => ({
  ...color,
  properties: { ...color.properties, mode: { enum: ids }, ...extra },
});
fieldDefaults.properties.color = {
  anyOf: [
    colorVariant(
      [
        ...modes.filter((id) => id.startsWith('continuous-')),
        'continuous-viridis',
        'continuous-magma',
        'continuous-plasma',
        'continuous-inferno',
        'continuous-cividis',
      ],
      { reverse: { type: 'boolean' } }
    ),
    colorVariant(
      [
        ...modes.filter((id) => id.startsWith('palette-')),
        'palette-categorical-next',
        'palette-categorical-next-2',
        'palette-categorical-next-3',
        'palette-colorblind',
      ],
      { assignment: { enum: ['seriesIndex', 'seriesName', 'value'] } }
    ),
    colorVariant(modes.filter((id) => !/^(continuous|palette)-/.test(id))),
  ],
};

// Percentage thresholds are fractions in the preview. Absolute steps stay in data units.
fieldDefaults.properties.thresholds = {
  ...fieldDefaults.properties.thresholds,
  if: { properties: { mode: { const: 'percentage' } } },
  then: { properties: { steps: { items: { properties: { value: { minimum: 0, maximum: 1 } } } } } },
};

// Share one validator and declaration across charts with the same capabilities.
function basePresentation(type) {
  if (type === 'pie' || type === 'donut') {
    return 'Pie';
  }
  const fields = charts[aliases[type] ?? type].fieldConfig;
  if (fields.some((item) => item.path === 'custom.thresholdsStyle.mode')) {
    return 'Guides';
  }
  if (families[type] === 'relations') {
    return 'Relations';
  }
  return fields.some((item) => item.path === 'custom.hideFrom') ? 'Series' : 'Basic';
}

export function presentationKey(type) {
  return Object.hasOwn(paint, type) ? type[0].toUpperCase() + type.slice(1) + 'Presentation' : basePresentation(type);
}

function paintSchema(routes, chart) {
  if (!routes) {
    return {};
  }
  const result = {};
  const opacity = { type: 'number', minimum: 0, maximum: 1 };
  if (routes.fill) {
    result.fill = { ...group(), required: ['opacity'], properties: { opacity } };
  }
  const properties = {};
  if (routes.width) {
    const catalog = routes.width.startsWith('custom.') ? chart.fieldConfig : chart.options;
    properties.width =
      routes.width === 'width'
        ? fieldSchema('custom.lineWidth')
        : catalog.find((entry) => entry.path === routes.width).schema;
  }
  if (routes.opacity) {
    properties.opacity = opacity;
  }
  if (routes.style) {
    properties.style = { enum: ['solid', 'dashed', 'dotted'] };
  }
  result.stroke = { ...group(), minProperties: 1, properties };
  return result;
}

function presentationSchema(key, routes, chart) {
  const result = structuredClone(fieldDefaults);
  const fields = result.properties;
  if (key === 'Pie') {
    fields.color.anyOf.push(colorVariant(['gradient'], { gradientColorTo: { type: 'string' } }));
  }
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
  Object.assign(fields, paintSchema(routes?.defaults, chart));
  Object.assign(rule.properties, paintSchema(routes?.rule, chart));
  fields.overrides = { type: 'array', items: rule };
  return result;
}
export const presentations = Object.fromEntries([
  ...['Guides', 'Relations', 'Series', 'Basic'].map((key) => [key, presentationSchema(key)]),
  ...Object.entries(paint).map(([type, routes]) => [
    presentationKey(type),
    presentationSchema(basePresentation(type), routes, charts[aliases[type] ?? type]),
  ]),
]);
export const fieldKeys = Object.keys(presentations.Guides.properties);
export const presentationFor = (type) => validatorFor(presentationKey(type));

// Only these panel options use percentage points. Other ratios (gauge width,
// edge opacity, group width, etc.) already have the public scale.
export const percentPaths = new Set([
  'fillOpacity',
  'barFillOpacity',
  'barWidth',
  'parallelLineOpacity',
  'innerRadius',
  'outerRadius',
  'centerX',
  'centerY',
  'funnelMinSize',
  'funnelMaxSize',
  'streamBoundaryGap',
  'streamFillOpacity',
]);

function fractionSchema(schema) {
  const minimum = schema.minimum / 100;
  const maximum = schema.maximum / 100;
  return {
    ...schema,
    type: 'number',
    minimum,
    maximum,
    default: schema.default === undefined ? undefined : schema.default / 100,
    description:
      schema.description
        .replace(' (0–100)', '')
        .replace('as a percentage of', 'as a fraction of')
        .replace('100%', '1')
        .replace('0%', '0') +
      ' (' +
      minimum +
      '–' +
      maximum +
      ')',
  };
}

// Register each leaf once for the editor, validators, declarations and native plan.
const registrations = new Map();
function registration(vizType) {
  if (registrations.has(vizType)) {
    return registrations.get(vizType);
  }
  const root = group();
  const paths = {};
  function add(publicName, nativeName, schema) {
    const keys = publicName.split('.');
    const last = keys.pop();
    let parent = root;
    let target = paths;
    for (const key of keys) {
      parent = parent.properties[key] ??= group();
      target = target[key] ??= {};
    }
    if (Object.hasOwn(target, last)) {
      throw Error('Duplicate ' + vizType + ' setting ' + publicName);
    }
    parent.properties[last] = percentPaths.has(nativeName) ? fractionSchema(schema) : schema;
    target[last] = nativeName.split('.');
  }
  const chart = charts[aliases[vizType] ?? vizType];
  const stylePaths = new Set(Object.values(paint[vizType]?.defaults ?? {}));
  for (const [mark, settings] of Object.entries(marks[vizType] ?? {})) {
    const prefix = mark.includes('.') ? mark : 'options.' + mark;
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
        value.description = 'Gauge bar width as a fraction of the radius (0.1–1).';
      }
      add(prefix + '.' + key, path, value);
    }
  }
  for (const { path, schema, description, default: initial } of chart.options) {
    // Motion belongs to a future extension. Only line series use downsampling.
    if (
      path === 'legend.showLegend' ||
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
    // The shared Cartesian catalog also describes mixed panels. Explicit charts
    // only expose the arrangement controls their series can use.
    if (path === 'orientation' && families[vizType] === 'cartesian' && vizType !== 'bar') {
      continue;
    }
    if (path === 'stacking' && !['line', 'bar', 'histogram'].includes(vizType)) {
      continue;
    }
    if (stylePaths.has(path) || (families[vizType] === 'cartesian' && cartesianStyles.has(path))) {
      continue;
    }
    if ((vizType === 'donut' && path === 'pieType') || (vizType === 'matrix' && path === 'heatmapLayout')) {
      continue;
    }
    const name = publicPath(vizType, path);
    const value = { ...schema, description, default: initial };
    if (vizType === 'map' && path === 'view') {
      value.properties = {
        ...schema.properties,
        padding: {
          type: 'number',
          minimum: 0,
          maximum: 1,
          default: 0.05,
          description: 'Padding around the data as a fraction of its extent (0–1).',
        },
      };
    }
    if (path === 'legend.displayMode') {
      value.enum = [...schema.enum, 'none'];
      value.description = 'Show a list or table, or hide the legend.';
    }
    if (name === 'displayLabels') {
      // GVS uses an array even for a single label.
      add(name, path, {
        type: 'array',
        items: { type: 'string', ...schema.anyOf.find((s) => s.type === 'array').items },
        uniqueItems: true,
        description,
      });
    } else {
      add(name, path, value);
    }
  }
  const entry = { root, paths };
  registrations.set(vizType, entry);
  return entry;
}

export const optionSchema = (type) => registration(type).root;
export const pathsFor = (type) => registration(type).paths;

// Compile large shared field validators once for the entire standalone bundle.
const ajv = new Ajv({ inlineRefs: false, ownProperties: true, code: { source: true, esm: true }, strict: false });
const sharedValidators = new Map();
function validationSchema(type) {
  if (!presentations[type]) {
    return optionSchema(type);
  }
  const schema = structuredClone(presentations[type]);
  const fields = schema.properties;
  for (const key of ['mappings', 'color', 'thresholds']) {
    const shape = JSON.stringify(fields[key]);
    let id = sharedValidators.get(shape);
    if (!id) {
      id = 'shared' + sharedValidators.size;
      sharedValidators.set(shape, id);
      ajv.addSchema(fields[key], id);
    }
    fields[key] = fields.overrides.items.properties[key] = { $ref: id };
  }
  return schema;
}
export function validatorFor(type) {
  if (!ajv.getSchema(type)) {
    ajv.addSchema(validationSchema(type), type);
  }
  return ajv.getSchema(type);
}

export function validatorModule(names) {
  const paths = Object.fromEntries(names.map((name) => [name, pathsFor(name)]));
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
    `\nexport const percentPaths = new Set(${JSON.stringify([...percentPaths])});\n` +
    `\nconst paths = ${JSON.stringify(paths)};\nexport const pathsFor = type => paths[type];\n` +
    `\nexport const fieldKeys = ${JSON.stringify(fieldKeys)};\nconst keys = ${JSON.stringify(keys)};\nexport const presentationFor = type => validatorFor(keys[type]);\n` +
    '\nconst validators = {' +
    names.join(',') +
    '};\nexport const validatorFor = type => validators[type];\n'
  );
}
