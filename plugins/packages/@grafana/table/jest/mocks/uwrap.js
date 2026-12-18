// uwrap has only an ESM `module` entry, which the Jest resolver cannot load. TableNG uses it to measure wrapped
// text on a canvas, and jsdom has no canvas, so a stub that does nothing is sufficient.
// The same stub as packages/grafana-plugin-configs/jest/mocks/uwrap.ts in grafana/grafana.
export const varPreLine = () => ({
  count: () => 1,
  each: () => {},
  split: () => [],
  test: () => false,
});
