// Finds module dependencies of a script from its syntax, without treating strings or comments as imports.
import { parseSync } from '@swc/core';

/**
 * Reads the static imports, the re-export sources and the dynamic imports of a script.
 * A dynamic import with a computed target has `null` for its specifier.
 */
export const scriptImports = (code) => {
  const { body } = parseSync(code, { syntax: 'ecmascript' });
  const staticImports = [];
  const reexports = [];
  for (const statement of body) {
    if (statement.type === 'ImportDeclaration') {
      staticImports.push(statement.source.value);
    } else if (
      statement.type === 'ExportAllDeclaration' ||
      (statement.type === 'ExportNamedDeclaration' && statement.source)
    ) {
      reexports.push(statement.source.value);
    }
  }
  const dynamicImports = [];
  const visit = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item);
      }
      return;
    }
    if (!node || typeof node !== 'object') {
      return;
    }
    if (node.type === 'CallExpression' && node.callee?.type === 'Import') {
      const argument = node.arguments[0];
      const literal = argument && !argument.spread && argument.expression?.type === 'StringLiteral';
      dynamicImports.push(literal ? argument.expression.value : null);
    }
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'span' && value && typeof value === 'object') {
        visit(value);
      }
    }
  };
  visit(body);
  return { staticImports, reexports, dynamicImports };
};
