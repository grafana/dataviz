// The `charts` of `chart-options.json` (`delivery.16`): the options of each chart that the model can set, read from
// the options builder of each panel. `chartOptions.test.ts` compares the result with the checked-in
// `chartOptions.json`, and the Renderer build copies that file. The bundle does not import this module.
// See docs/renderer.md, Chart options.
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-panel-options
import {
  fieldColorModeRegistry,
  type FieldConfigPropertyItem,
  fieldReducers,
  MappingType,
  PanelOptionsEditorBuilder,
  type PanelOptionsEditorItem,
} from '@grafana/data';
import chartTypes from '@grafana/viz-contract/registry/chart-types.json';
import { PANELS } from './panels';

/** The JSON Schema of an option value, with the keywords of `valueSchema` in `chart-options.schema.json` only. */
export type ValueSchema = Record<string, unknown>;

export interface ChartOption {
  path: string;
  description: string;
  tier: 'default' | 'advanced';
  default?: unknown;
  schema: ValueSchema;
}

export interface ChartOptionLists {
  options: ChartOption[];
  fieldConfig: ChartOption[];
}

/**
 * The registered options that the file leaves out, with the reason for each (`delivery.17`, `delivery.19`). A key is
 * the path of a panel option or the id of a field option.
 */
export const LEFT_OUT: Record<string, string> = {
  editorMode: 'It is a setting of the panel editor: it picks the options that the editor shows.',
  links: 'The Renderer shows no data links (renderer.12).',
  filterable: 'The Renderer shows no ad-hoc filter buttons (renderer.12).',
  'custom.sourceFilterLabel':
    'It names an ad-hoc filter, and the Renderer shows no ad-hoc filter buttons (renderer.12).',
  'custom.targetFilterLabel':
    'It names an ad-hoc filter, and the Renderer shows no ad-hoc filter buttons (renderer.12).',
  'layers[0]': 'Only the panel editor reads it: it shows the parts of the first layer of `layers`.',
  relationsRememberView:
    'The panel saves the pan and the zoom in its options, and the Renderer does not change the viz spec.',
  calculate: 'The calculation uses the heatmap transformation of Grafana, and the Renderer has no Grafana.',
};

const string: ValueSchema = { type: 'string' };
const number: ValueSchema = { type: 'number' };
const boolean: ValueSchema = { type: 'boolean' };
const object = (properties: Record<string, ValueSchema>, required: string[] = []): ValueSchema => ({
  type: 'object',
  properties,
  ...(required.length > 0 && { required }),
  additionalProperties: false,
});
/** `true` or `false`, or a time in milliseconds. */
const booleanOrThreshold: ValueSchema = { anyOf: [boolean, { type: 'number', minimum: 0 }] };
/** The scale of a heatmap axis (`lib/grafana/editor/heatmap/ScaleEditor.tsx`). */
const heatmapScale = object({ type: { enum: ['linear', 'log'] }, log: { enum: [2, 10] } }, ['type']);

/**
 * The schema of each option whose editor does not give its values: a custom editor, or an editor of Grafana core.
 * A key is the path of a panel option or the id of a field option. A schema accepts only the values that the
 * Renderer applies (`delivery.18`).
 */
export const SCHEMAS: Record<string, ValueSchema> = {
  // Panel options.
  colorByField: string,
  // The chart uses the first zone: an IANA name, `utc` or `browser` (`resolveTimeZone`).
  timezone: { type: 'array', items: string },
  'reduceOptions.fields': string,
  'reduceOptions.calcs': { type: 'array', items: { enum: fieldReducers.list().map((reducer) => reducer.id) } },
  // One label content, or a list of them. The default is one.
  displayLabels: {
    anyOf: [{ enum: ['percent', 'name', 'value'] }, { type: 'array', items: { enum: ['percent', 'name', 'value'] } }],
  },
  'legend.values': { type: 'array', items: { enum: ['percent', 'value'] } },
  'calculation.yBuckets.scale': heatmapScale,
  'rowsFrame.yBucketScale': heatmapScale,
  'yAxis.unit': string,
  relationsLayout: { enum: ['force', 'circular', 'none'] },
  relationsLinkColor: { enum: ['source', 'target', 'gradient'] },
  // `MapViewConfig` of core Geomap, with the parts that `lib/grafana/editor/geo/view.ts` has.
  view: object(
    { id: string, lat: number, lon: number, zoom: number, minZoom: number, maxZoom: number, padding: number },
    ['id']
  ),
  // A layer of core Geomap. The parts of `config` differ for each layer type.
  layers: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        type: { enum: ['markers', 'heatmap', 'route', 'geojson'] },
        name: string,
        config: { type: 'object' },
        location: { type: 'object' },
        filterData: { type: 'object' },
        opacity: { type: 'number', minimum: 0, maximum: 1 },
        tooltip: boolean,
      },
      required: ['type', 'name'],
    },
  },
  // Custom field options.
  'custom.scaleDistribution': object({ type: { enum: ['linear', 'log'] }, log: { enum: [2, 10] } }, ['type']),
  'custom.lineStyle': object({ fill: { enum: ['solid', 'dash', 'dot'] }, dash: { type: 'array', items: number } }),
  'custom.spanNulls': booleanOrThreshold,
  'custom.insertNulls': booleanOrThreshold,
  'custom.fillBelowTo': string,
  'custom.stacking': object({ mode: { enum: ['none', 'normal', 'percent'] }, group: string }),
  'custom.hideFrom': object({ tooltip: boolean, viz: boolean, legend: boolean }),
  // Standard field options of Grafana.
  // https://grafana.com/docs/grafana/latest/panels-visualizations/configure-standard-options/
  unit: string,
  min: number,
  max: number,
  fieldMinMax: boolean,
  decimals: { type: 'integer', minimum: 0, maximum: 15 },
  displayName: string,
  noValue: string,
  // Grafana draws an unknown mode with the thresholds colors, with no error (`getFieldColorModeForField`).
  color: object(
    {
      mode: { enum: fieldColorModeRegistry.list().map((mode) => mode.id) },
      fixedColor: string,
      seriesBy: { enum: ['last', 'min', 'max'] },
    },
    ['mode']
  ),
  // The parts of `options` differ for each mapping type.
  mappings: {
    type: 'array',
    items: object({ type: { enum: Object.values(MappingType) }, options: { type: 'object' } }, ['type', 'options']),
  },
  thresholds: object(
    {
      mode: { enum: ['absolute', 'percentage'] },
      steps: { type: 'array', items: object({ value: { type: ['number', 'null'] }, color: string }, ['color']) },
    },
    ['mode', 'steps']
  ),
};

/** The parts of an option that the file reads. `settings` has the settings of the standard editors. */
type Item = Pick<PanelOptionsEditorItem, 'name' | 'description' | 'category'> & {
  defaultValue?: unknown;
  editor?: unknown;
  settings?: { options?: Array<{ value?: unknown }>; integer?: boolean; step?: number; min?: number; max?: number };
};

/** The schema that the standard editor of an option gives, or `undefined` for an editor with no known values. */
function editorSchema({ editor, settings = {} }: Item): ValueSchema | undefined {
  // `fillStandardRegistries` gives each standard editor its id as the `displayName`.
  const kind = typeof editor === 'function' && 'displayName' in editor ? editor.displayName : undefined;
  switch (kind) {
    case 'boolean':
      return { type: 'boolean' };
    case 'select':
    case 'radio': {
      const values = (settings.options ?? []).map((option) => option.value).filter((value) => value !== undefined);
      return values.length > 0 ? { enum: values } : undefined;
    }
    case 'number':
    case 'slider':
      return {
        type: settings.integer || Number.isInteger(settings.step) ? 'integer' : 'number',
        ...(typeof settings.min === 'number' && { minimum: settings.min }),
        ...(typeof settings.max === 'number' && { maximum: settings.max }),
      };
    case 'text':
    case 'color':
      return { type: 'string' };
    case 'stats-picker':
      return { type: 'array', items: { enum: fieldReducers.list().map((reducer) => reducer.id) } };
    default:
      return undefined;
  }
}

/** A description is one line (`chart-options.schema.json`). An option with no description gets its editor label. */
const describe = ({ description, category, name }: Item) =>
  (description || [...(category ?? []), name].join(': ')).replace(/\s+/g, ' ').trim();

function toOption(path: string, item: Item, tier: ChartOption['tier'], problems: string[]): ChartOption {
  const schema = SCHEMAS[path] ?? editorSchema(item);
  if (schema === undefined) {
    problems.push(`${path}: add a schema to SCHEMAS, or a reason to LEFT_OUT`);
  }
  return {
    path,
    description: describe(item),
    tier,
    ...(item.defaultValue !== undefined && { default: item.defaultValue }),
    schema: schema ?? {},
  };
}

/** True when `path` is `start`, or is inside the object at `start`. */
export const isAtOrInside = (path: string, start: string) => path === start || path.startsWith(`${start}.`);

/** The registered panel options of a chart row, each with its tier, or `undefined` when the builder hides it. */
export function registeredPanelOptions(row: (typeof chartTypes.charts)[number]) {
  const { plugin } = PANELS[row.panel];
  const builder = new PanelOptionsEditorBuilder<Record<string, unknown>>();
  plugin.getPanelOptionsSupplier()(builder, { data: [], options: row.options });
  const options = { ...plugin.defaults, ...row.options };
  const shows = (item: PanelOptionsEditorItem, editorMode: string) =>
    item.showIf === undefined || item.showIf({ ...options, editorMode }, []) === true;
  return builder.getItems().map((item) => ({
    item,
    // An advanced option shows only in the Advanced editor mode (`lib/grafana/editor/common/editor-mode.ts`).
    tier: shows(item, 'default') ? ('default' as const) : shows(item, 'advanced') ? ('advanced' as const) : undefined,
  }));
}

/** The registered field options of the panel of a chart row. */
export const registeredFieldOptions = (row: (typeof chartTypes.charts)[number]): FieldConfigPropertyItem[] =>
  PANELS[row.panel].plugin.fieldConfigRegistry.list();

/** The `charts` of `chart-options.json`. It throws when a registered option has no schema. */
export function chartOptions(): Record<string, ChartOptionLists> {
  const problems: string[] = [];
  const charts = Object.fromEntries(
    chartTypes.charts.map((row) => {
      const rowPaths = Object.keys(row.options);
      const options = registeredPanelOptions(row).flatMap(({ item, tier }) =>
        // `delivery.17`: the `type` argument sets the paths of the row. The file also leaves out each option of
        // the Advanced editor mode, because the Renderer does not apply it: the model cannot set `editorMode`,
        // and in the Default mode the panel draws the option with its default (`applyEditorModeDefaults`).
        // https://github.com/grafana/dataViz/issues/360 makes the Renderer apply them (`renderer.68`).
        tier !== 'default' || item.path in LEFT_OUT || rowPaths.some((path) => isAtOrInside(item.path, path))
          ? []
          : [toOption(item.path, item, tier, problems)]
      );
      const fieldConfig = registeredFieldOptions(row).flatMap((item) =>
        item.id in LEFT_OUT ? [] : [toOption(item.id, item, 'default', problems)]
      );
      return [row.name, { options, fieldConfig }];
    })
  );
  if (problems.length > 0) {
    throw new Error(`src/renderer/chartOptions.ts:\n  ${[...new Set(problems)].join('\n  ')}`);
  }
  return charts;
}
