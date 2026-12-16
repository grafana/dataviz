import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseTests } from 'test/testSource';

describe('parseTests', () => {
  it('marks a test as skipped when it has .skip or .todo, or an enclosing describe has .skip', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'testSource-')), 'sample.test.ts');
    writeFileSync(
      file,
      `describe('a', () => {
        it('runs', () => {});
        it.skip('own', () => {});
        describe.skip('b', () => {
          it('inside', () => {});
        });
        it('after', () => {});
        it.todo('later');
      });`
    );

    expect(parseTests(file).map((test) => [test.fullName, test.skipped])).toEqual([
      ['a runs', false],
      ['a own', true],
      ['a b inside', true],
      ['a after', false],
      ['a later', true],
    ]);
  });
});
