// Read the built declarations so completions follow the same package the browser loads.
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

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
    .filter((m) => !(m.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Never)));
  const values = members.flatMap((m) =>
    m.isLiteral() ? [m.value] : m.flags & ts.TypeFlags.BooleanLiteral ? [m.intrinsicName === 'true'] : []
  );
  if (values.length) {
    return { values: [...new Set(values)] };
  }
  const first = members[0];
  if (!first) {
    return {};
  }
  if (checker.isArrayType(first)) {
    return { items: schema([checker.getTypeArguments(first)[0]], depth + 1) };
  }
  if (first.flags & ts.TypeFlags.String) {
    return { type: 'string' };
  }
  if (first.flags & ts.TypeFlags.Number) {
    return { type: 'number' };
  }
  const props = {};
  for (const key of new Set(members.flatMap((m) => m.getProperties().map((p) => p.name)))) {
    const types = members.map((m) => checker.getTypeOfPropertyOfType(m, key)).filter(Boolean);
    props[key] = schema(types, depth + 1);
  }
  return { props };
}
export const root = schema([checker.getTypeAtLocation(declaration)]);
if (!root.props.spec.props.vizType.values.includes('line')) {
  throw Error('Unexpected renderer declaration');
}
