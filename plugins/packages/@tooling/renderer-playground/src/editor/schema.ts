import panelSpecs from '@grafana/viz-renderer/artifacts/panel-specs.json' with { type: 'json' };

interface Schema {
  $defs?: Record<string, Schema>;
  $ref?: string;
  type?: string | string[];
  description?: string;
  default?: unknown;
  enum?: unknown[];
  items?: Schema;
  properties?: Record<string, Schema>;
}
interface Document extends Schema {
  $defs: Record<string, Schema>;
  properties: Record<string, Schema> & { type: { const: string } };
}
export interface Hint {
  type?: string;
  description?: string;
  initial?: unknown;
  values?: unknown[];
  items?: Hint;
  props?: Record<string, Hint>;
}

export const panels = panelSpecs.panels as Record<string, Document>;
const types = Object.keys(panels).sort();

function hints(schema: Schema, document: Schema): Hint {
  if (schema.$ref) {
    const [file, name] = schema.$ref.split('#/$defs/');
    const source = file ? document.$defs![file] : document;
    return hints({ ...source.$defs![name], ...schema, $ref: undefined }, source);
  }
  const type = Array.isArray(schema.type) ? schema.type.find((value) => value !== 'null') : schema.type;
  return {
    type: type === 'integer' ? 'number' : type,
    description: schema.description,
    initial: schema.default,
    values: schema.enum ?? (type === 'boolean' ? [true, false] : undefined),
    items: schema.items && hints(schema.items, document),
    props:
      schema.properties &&
      Object.fromEntries(Object.entries(schema.properties).map(([key, child]) => [key, hints(child, document)])),
  };
}

export const root: Record<string, Hint> = {};
for (const spec of Object.values(panels)) {
  const panel = hints(spec, spec);
  if (!panel.props?.fieldConfig) {
    throw new Error(`Missing fieldConfig in ${spec.properties.type.const}`);
  }
  panel.props.type = { values: types };
  panel.props.title = { type: 'string' };
  panel.props.description = { type: 'string', description: 'Shown in the panel information tooltip.' };
  panel.props.fieldConfig.initial = { defaults: {}, overrides: [] };
  panel.props.targets = { initial: [{ refId: 'A' }], items: { props: { refId: { type: 'string' } } } };
  root[spec.properties.type.const] = { props: { specVersion: { values: [1] }, panel } };
}
