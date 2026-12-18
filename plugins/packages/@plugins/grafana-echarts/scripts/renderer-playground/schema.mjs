// Read the built declarations so completions follow the same package the browser loads.
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { optionSchema } from '../renderer-package/options.mjs';

const file = fileURLToPath(new URL('../../dist-renderer-npm/standalone.d.ts', import.meta.url));
const program = ts.createProgram([file], {
  strict: true,
  skipLibCheck: true,
  types: [],
  target: ts.ScriptTarget.ES2022,
});
const checker = program.getTypeChecker();
const source = program.getSourceFile(file);
const declaration = source.statements.find((s) => s.name?.text === 'Visualization');
function schema(types, depth = 0) {
  if (depth > 10) {
    throw Error('Unexpected recursive visualization type');
  }
  const members = types
    .flatMap((t) => (t.isUnion() ? t.types : [t]))
    .filter((m) => !(m.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Never)));
  const values = members.flatMap((m) =>
    m.isLiteral() ? [m.value] : m.flags & ts.TypeFlags.BooleanLiteral ? [m.intrinsicName === 'true'] : []
  );
  const array = members.find((m) => checker.isArrayType(m));
  if (array) {
    const items = schema([checker.getTypeArguments(array)[0]], depth + 1);
    return values.length ? { items, values } : { items };
  }
  if (values.length) {
    return { values: [...new Set(values)] };
  }
  const first = members[0];
  if (!first) {
    return {};
  }
  if (first.flags & ts.TypeFlags.String) {
    return { type: 'string' };
  }
  if (first.flags & ts.TypeFlags.Number) {
    return { type: 'number' };
  }
  // Mapping options are a discriminated union. Keep the option shapes separate
  // so switching the mapping type also changes its available keys.
  if (members.every((m) => m.getProperty('type') && m.getProperty('options'))) {
    const variants = {};
    for (const m of members) {
      const kind = checker.getTypeOfPropertyOfType(m, 'type').value;
      variants[kind] = schema([checker.getTypeOfPropertyOfType(m, 'options')], depth + 1);
    }
    return { props: { type: { values: Object.keys(variants) }, options: { variants } } };
  }
  const indexed = first.getStringIndexType();
  if (indexed) {
    return { props: {}, additional: schema([indexed], depth + 1) };
  }
  const props = {};
  for (const key of new Set(members.flatMap((m) => m.getProperties().map((p) => p.name)))) {
    // The editor resolves override values by id using overrideFields. Traversing
    // their combined union would mix unrelated shapes and repeat every mapping.
    if (key === 'value' && members.every((m) => m.getProperty('id'))) {
      props[key] = {};
      continue;
    }
    const types = members.map((m) => checker.getTypeOfPropertyOfType(m, key)).filter(Boolean);
    props[key] = schema(types, depth + 1);
  }
  return { props };
}
// Keep the discriminator editable while narrowing the other suggestions to its branch.
const resource = checker.getTypeAtLocation(declaration);
export const root = schema([resource]);
const overrideFields = source.statements.find((s) => s.name?.text === 'OverrideFields');
root.overrideFields = schema([checker.getTypeAtLocation(overrideFields)]).props;
const spec = root.props.spec;
const branches = checker.getTypeOfPropertyOfType(resource, 'spec').types;
spec.byType = {};
function annotate(node, option) {
  node.description = option.description;
  node.initial = option.default ?? option.minimum;
  for (const [name, child] of Object.entries(option.properties ?? {})) {
    annotate(node.props[name], child);
  }
}
for (const branch of branches) {
  const type = checker.getTypeOfPropertyOfType(branch, 'vizType')?.value;
  if (!type) {
    continue;
  }
  const entry = schema([branch]);
  entry.props.vizType = spec.props.vizType;
  entry.props.task = spec.props.task;
  annotate(entry, optionSchema(type));
  spec.byType[type] = entry;
}
// Until a discriminator is present only offer fields common to all chart types.
spec.props = Object.fromEntries(
  Object.entries(spec.props).filter(([key]) =>
    Object.values(spec.byType).every((branch) => Object.hasOwn(branch.props, key))
  )
);
if (Object.keys(spec.byType).length !== spec.props.vizType.values.length) {
  throw Error('Unexpected renderer declaration');
}
