// Build and test only. Ship precompiled validators so consumers need neither Ajv nor eval.
import { createRequire } from 'node:module';
import Ajv from 'ajv';
import standaloneCode from 'ajv/dist/standalone/index.js';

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
  if (path.startsWith('legend.') || path.startsWith('tooltip.') || path === 'sort') {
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

const group = () => ({ type: 'object', additionalProperties: false, properties: {} });
export function optionSchema(vizType) {
  const root = group();
  // Flame graph has no catalog row. Do not borrow treemap-only controls.
  if (vizType === 'flamegraph') {
    return root;
  }
  for (const { path, schema, description, default: initial } of charts[aliases[vizType] ?? vizType].options) {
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
    ajv.addSchema(optionSchema(type), type);
  }
  return ajv.getSchema(type);
}

export function validatorModule(names) {
  for (const name of names) {
    validatorFor(name);
  }
  const code = standaloneCode(ajv, Object.fromEntries(names.map((name) => [name, name])));
  if (code.includes('require(')) {
    throw Error('Panel validators must run without Node dependencies');
  }
  return (
    code + '\nconst validators = {' + names.join(',') + '};\nexport const validatorFor = type => validators[type];\n'
  );
}
