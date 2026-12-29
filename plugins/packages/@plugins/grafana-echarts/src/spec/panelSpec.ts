// The spec of a panel type: one JSON Schema (draft 2020-12) for the panel object of a v1 dashboard. It comes from the
// options builder of the panel. `panelSpec.test.ts` compares the result with the checked-in `<panel id>.json`.
// The format is in https://github.com/grafana/dataviz/issues/926.
// https://json-schema.org/draft/2020-12
import { PanelOptionsEditorBuilder, type PanelPlugin } from '@grafana/data';
import { plugin as stat } from 'modules/stat/module';
import statManifest from 'modules/stat/plugin.json';
import { editorSchema, object, SCHEMAS, type ValueSchema } from 'renderer/chartOptions';
import { common } from './commonSpec';

interface PanelSource {
  plugin: PanelPlugin;
  manifest: { id: string; name: string; dependencies: { grafanaDependency: string } };
}

/** The panels that have a spec. */
export const PANELS: PanelSource[] = [{ plugin: stat, manifest: statManifest }];

/**
 * The schemas that are not in `SCHEMAS`, or that accept more. `SCHEMAS` has only the values that the Renderer
 * applies, and a dashboard can have each value of the installed Grafana.
 */
const PANEL_SCHEMAS: Record<string, ValueSchema> = {
  'reduceOptions.calcs': { type: 'array', items: common('reducer') },
  // In a saved dashboard, `null` is the same as no value.
  min: { type: ['number', 'null'] },
  max: { type: ['number', 'null'] },
  decimals: { ...SCHEMAS.decimals, type: ['integer', 'null'] },
  color: common('color'),
  thresholds: common('thresholds'),
  mappings: common('mappings'),
  links: { type: 'array', items: { type: 'object' } },
  filterable: { type: 'boolean' },
};

/** The options that a panel saves and that its options builder does not register, by panel id and path. */
const SAVED_OPTIONS: Record<string, Record<string, ValueSchema>> = {
  // The suggestions of the panel save it.
  'grafana-echartsstat-panel': { seriesType: { const: 'stat' } },
};

/** The schema of an object with the option at each path. A path with dots is a nested object. */
function nest(schemas: Record<string, ValueSchema>): ValueSchema {
  const properties: Record<string, ValueSchema> = {};
  const nested: Record<string, Record<string, ValueSchema>> = {};
  for (const [path, schema] of Object.entries(schemas)) {
    const [key, ...rest] = path.split('.');
    if (rest.length === 0) {
      properties[key] = schema;
    } else {
      (nested[key] ??= {})[rest.join('.')] = schema;
    }
  }
  for (const [key, group] of Object.entries(nested)) {
    properties[key] = nest(group);
  }
  return object(properties);
}

/** The spec of a panel. It throws when a registered option has no schema. */
export function panelSpec({ plugin, manifest: { id, name, dependencies } }: PanelSource) {
  const problems: string[] = [];
  const schemas = (items: Array<[string, Parameters<typeof editorSchema>[0]]>) =>
    Object.fromEntries(
      items.map(([path, item]) => {
        const schema = PANEL_SCHEMAS[path] ?? SCHEMAS[path] ?? editorSchema(item);
        if (schema === undefined) {
          problems.push(path);
        }
        return [path, { ...schema, ...(item.defaultValue !== undefined && { default: item.defaultValue }) }];
      })
    );

  const builder = new PanelOptionsEditorBuilder<Record<string, unknown>>();
  plugin.getPanelOptionsSupplier()(builder, { data: [], options: {} });
  const options = schemas(builder.getItems().map((item) => [item.path, item]));
  const fieldOptions = schemas(plugin.fieldConfigRegistry.list().map((item) => [item.id, item]));
  if (problems.length > 0) {
    throw new Error(`${id}: add a schema to PANEL_SCHEMAS in src/spec/panelSpec.ts for ${problems.join(', ')}`);
  }

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: name,
    // No panel version: a release does not change the checked-in file. The published spec needs the version.
    'x-panel': { id, grafanaDependency: dependencies.grafanaDependency },
    type: 'object',
    required: ['type'],
    properties: {
      type: { const: id },
      options: nest({ ...options, ...SAVED_OPTIONS[id] }),
      fieldConfig: {
        type: 'object',
        properties: {
          defaults: { $ref: '#/$defs/fieldOptions' },
          overrides: { type: 'array', items: common('override') },
        },
      },
    },
    $defs: {
      fieldOptions: nest({
        custom: { type: 'object' },
        // The dashboard variable of a field option, by option id. No panel registers it.
        varMappings: { type: 'object', additionalProperties: { type: 'string' } },
        ...fieldOptions,
      }),
    },
  };
}
