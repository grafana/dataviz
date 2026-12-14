// Tests of the `renderer.9` import scan. Run: node --test 'scripts/*.test.mjs' (`pnpm run test:ci` runs it after Jest).
// https://nodejs.org/api/test.html
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { scriptImports } from './bundle-imports.mjs';

const IMPORTS = 'import*as e from"react";import{jsxs as r}from"react/jsx-runtime";import"lodash";';

/** The static imports and the re-export sources of a script. */
const dependenciesOf = (code) => {
  const { staticImports, reexports } = scriptImports(code);
  return [...staticImports, ...reexports];
};

describe('scriptImports', () => {
  test('finds the imports after one license comment', () => {
    assert.deepEqual(dependenciesOf(`/*! license */\n${IMPORTS}var a=1;`), ['react', 'react/jsx-runtime', 'lodash']);
  });

  test('finds the imports after two comments or a directive', () => {
    for (const start of ['/*! a */\n/*! b */\n', '"use strict";', '// x\n']) {
      assert.deepEqual(dependenciesOf(`${start}${IMPORTS}`), ['react', 'react/jsx-runtime', 'lodash'], start);
    }
  });

  test('finds an import that is not at the start', () => {
    assert.deepEqual(dependenciesOf('var a=1;import*as b from"lodash";'), ['lodash']);
  });

  test('finds a re-export from a package', () => {
    assert.deepEqual(dependenciesOf('export*from"react";export{a as b}from"lodash";export{c};'), ['react', 'lodash']);
  });

  test('finds imports and re-exports with a comment between their tokens', () => {
    const code = `
      import/* between */{ value } from "@grafana/data";
      import/* between */"lodash";
      export/* between */{ a }/* between */from"react";
      export/* between */*from"@emotion/css";
    `;
    const { staticImports, reexports } = scriptImports(code);
    assert.deepEqual(staticImports, ['@grafana/data', 'lodash']);
    assert.deepEqual(reexports, ['react', '@emotion/css']);
  });

  test('finds dynamic imports, and gives null for a computed target', () => {
    const { staticImports, reexports, dynamicImports } = scriptImports(
      'import("lodash");const f=async()=>{await import(name);await import("a"+name);};'
    );
    assert.deepEqual(staticImports, []);
    assert.deepEqual(reexports, []);
    assert.deepEqual(dynamicImports, ['lodash', null, null]);
  });

  test('ignores import.meta and a method named import', () => {
    const { staticImports, reexports, dynamicImports } = scriptImports(
      'import.meta.url;a.import("x");const b={import(n){return n;}};b.import("y");'
    );
    assert.deepEqual(staticImports, []);
    assert.deepEqual(reexports, []);
    assert.deepEqual(dynamicImports, []);
  });

  test('ignores import-like text in strings and comments', () => {
    const code = `
    const text = 'import "not-a-package"';
    // import "comment-package";
    /* export * from "another-comment"; */
    import { value } from "@grafana/data";
  `;
    assert.deepEqual(dependenciesOf(code), ['@grafana/data']);
  });
});
