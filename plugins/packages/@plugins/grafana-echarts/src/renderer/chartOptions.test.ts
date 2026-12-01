// The checked-in `chartOptions.json` against the options builder of each panel. `pnpm run check:renderer` runs
// this file too. To write the file again: UPDATE_CHART_OPTIONS=1 pnpm exec jest src/renderer/chartOptions.test.ts
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import chartTypes from '@grafana/viz-contract/registry/chart-types.json';
import {
  type ChartOptionLists,
  chartOptions,
  isAtOrInside,
  LEFT_OUT,
  registeredFieldOptions,
  registeredPanelOptions,
} from './chartOptions';

const FILE = join(__dirname, 'chartOptions.json');

if (process.env.UPDATE_CHART_OPTIONS) {
  writeFileSync(FILE, JSON.stringify(chartOptions()));
  // `pnpm run format` checks the file.
  execFileSync('pnpm', ['exec', 'prettier', '--write', FILE]);
}
const charts: Record<string, ChartOptionLists> = JSON.parse(readFileSync(FILE, 'utf8'));

describe('chartOptions.json', () => {
  // contract-rule: delivery.16. The lists are the registered options, in the builder order.
  // contract-rule: delivery.18. Each option has the schema of its editor, or a schema of `SCHEMAS`.
  // contract-rule: delivery.22. A field option is one entry, with its id as the path.
  it('is the output of the options builder', () => {
    // As JSON: a default of `-Infinity`, for example the first step of `thresholds`, is `null` in the file.
    expect(charts).toEqual(JSON.parse(JSON.stringify(chartOptions())));
  });

  describe.each(chartTypes.charts)('$name', (row) => {
    const { options, fieldConfig } = charts[row.name];
    const registered = registeredPanelOptions(row);
    const rowPaths = Object.keys(row.options);

    // contract-rule: delivery.19. A registered option that the builder shows is in the file or has a reason.
    it('has each registered panel option that the builder shows', () => {
      const missing = registered
        .filter(({ tier }) => tier !== undefined)
        .map(({ item }) => item.path)
        .filter(
          (path) =>
            !options.some((option) => isAtOrInside(option.path, path)) &&
            !(path in LEFT_OUT) &&
            !rowPaths.some((rowPath) => isAtOrInside(path, rowPath))
        );
      expect(missing).toEqual([]);
    });

    // contract-rule: delivery.19. A path of the `options` list is a registered panel option, or is inside one.
    it('has only registered panel options', () => {
      const unknown = options
        .map((option) => option.path)
        .filter((path) => !registered.some(({ item }) => isAtOrInside(path, item.path)));
      expect(unknown).toEqual([]);
    });

    // contract-rule: delivery.19. A path of the `fieldConfig` list is the id of a registered field option.
    it('has each registered field option, by its id', () => {
      const ids = registeredFieldOptions(row)
        .map((item) => item.id)
        .filter((id) => !(id in LEFT_OUT));
      expect(fieldConfig.map((option) => option.path)).toEqual(ids);
    });

    // contract-rule: delivery.17. The `type` argument sets the paths of the row, and a left-out option has a reason.
    it('leaves out the options of the row and of LEFT_OUT', () => {
      const leftOut = [...options, ...fieldConfig]
        .map((option) => option.path)
        .filter((path) => path in LEFT_OUT || rowPaths.some((rowPath) => isAtOrInside(path, rowPath)));
      expect(leftOut).toEqual([]);
    });
  });
});
