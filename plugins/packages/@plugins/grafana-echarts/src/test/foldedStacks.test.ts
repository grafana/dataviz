import { SourceMap } from 'node:module';
import { cpuStacks, flameGraphColumns, foldedStacks } from './foldedStacks';

const frame = (functionName: string, url = '', columnNumber = 0) => ({
  functionName,
  url,
  columnNumber,
  lineNumber: 0,
  scriptId: '1',
});

test('foldedStacks gives the self time of each stack, with original names and without idle time', async () => {
  // The start of the script maps to line 3 of the source, with the name `draw`.
  const map = new SourceMap({
    file: 'a.js',
    version: 3,
    sources: ['webpack://app/./lib/a.ts'],
    sourcesContent: [],
    names: ['draw'],
    mappings: 'AAEAA',
    sourceRoot: '',
  });
  const folded = await foldedStacks(
    cpuStacks({
      nodes: [
        { id: 1, callFrame: frame('(root)'), children: [2, 3] },
        { id: 2, callFrame: frame('(idle)') },
        { id: 3, callFrame: frame('a', 'http://host/node_modules/react-dom/x.js'), children: [4] },
        { id: 4, callFrame: frame('b', 'http://host/node_modules/react-dom/x.js', 9), children: [5] },
        { id: 5, callFrame: frame('t', 'http://host/a.js') },
      ],
      startTime: 0,
      endTime: 1000,
      samples: [2, 4, 5, 5, 2],
      timeDeltas: [0, 100, 200, 30, 4],
    }),
    async (url) => (url.endsWith('/a.js') ? map : undefined)
  );
  expect(folded).toBe('react-dom 200\nreact-dom;draw lib/a.ts:3 34');
});

test('flameGraphColumns puts each frame after its parent and adds equal stacks together', () => {
  expect(flameGraphColumns('a 1\na;draw lib/a.ts:3 20\nb 300\na;draw lib/a.ts:3 4000')).toEqual({
    level: [0, 1, 2, 1],
    label: ['total', 'a', 'draw lib/a.ts:3', 'b'],
    value: [4321, 4021, 4020, 300],
    self: [0, 1, 4020, 300],
  });
});
