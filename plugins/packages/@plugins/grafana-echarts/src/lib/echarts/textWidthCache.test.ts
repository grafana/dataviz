import { format } from 'echarts/core';

// zrender keeps a cache of text widths, and the text is the key. A label can have the name of an
// `Object.prototype` member. The zrender patch in `patches/` stops the cache from a read of that member.
// https://github.com/ecomfe/zrender/pull/1190
describe('text width cache', () => {
  // zrender has one cache for each font, so each case uses its own font sizes.
  it.each([
    ['__proto__', 31, 32],
    ['toString', 33, 34],
    ['constructor', 35, 36],
  ])('does not change the built-in value of %s', (name, firstSize, secondSize) => {
    // A plain-object cache takes this value for one of its entries.
    const builtIn = ({} as Record<string, object>)[name];
    const keys = Object.getOwnPropertyNames(builtIn);

    for (const size of [firstSize, secondSize]) {
      const font = `${size}px sans-serif`;

      for (const text of ['before', name, 'after']) {
        const width = format.getTextRect(text, font).width;

        expect(width).toBeGreaterThan(0);
        expect(format.getTextRect(text, font).width).toBe(width);
      }
    }

    expect(Object.getOwnPropertyNames(builtIn)).toEqual(keys);
  });
});
