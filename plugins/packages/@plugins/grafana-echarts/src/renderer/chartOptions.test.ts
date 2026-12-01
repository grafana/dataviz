// The checked-in `chartOptions.json` against the options builder of each panel. `pnpm run check:renderer` runs
// this file too. To write the file again: UPDATE_CHART_OPTIONS=1 pnpm exec jest src/renderer/chartOptions.test.ts
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import chartTypes from '@grafana/viz-contract/registry/chart-types.json';
// https://ajv.js.org/json-schema.html#draft-2020-12
import Ajv2020 from 'ajv/dist/2020';
import { type SeriesType } from 'editor/types';
import { applyEditorModeDefaults } from 'lib/echarts/options/editorMode';
import { type PanelOptions } from 'types';
import {
  type ChartOptionLists,
  chartOptions,
  isAtOrInside,
  LEFT_OUT,
  registeredFieldOptions,
  registeredPanelOptions,
} from './chartOptions';
import { PANELS } from './panels';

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
  // contract-rule: delivery.25. An entry has the `core` of the reviewed `CORE` list, and no other entry has one.
  it('is the output of the options builder', () => {
    // As JSON: a default of `-Infinity`, for example the first step of `thresholds`, is `null` in the file.
    expect(charts).toEqual(JSON.parse(JSON.stringify(chartOptions())));
  });

  // contract-rule: delivery.18. Grafana draws an unknown color mode with the thresholds colors, and ignores a
  // mapping of an unknown type, with no error. The schemas accept only the values that have an effect.
  it('accepts only the color modes and the mapping types of Grafana', () => {
    const ajv = new Ajv2020({ strict: false });
    const accepts = (path: string, value: unknown) =>
      ajv.validate(charts.timeseries.fieldConfig.find((option) => option.path === path)?.schema ?? false, value);
    expect(accepts('color', { mode: 'palette-classic' })).toBe(true);
    expect(accepts('color', { mode: 'palete-classic' })).toBe(false);
    expect(accepts('mappings', [{ type: 'value', options: {} }])).toBe(true);
    expect(accepts('mappings', [{ type: 'valu', options: {} }])).toBe(false);
  });

  describe.each(chartTypes.charts)('$name', (row) => {
    const { options, fieldConfig } = charts[row.name];
    const registered = registeredPanelOptions(row);
    const rowPaths = Object.keys(row.options);

    // contract-rule: delivery.19. A registered option that the builder shows is in the file or has a reason.
    // An option of the `advanced` tier is not in the file, because the Renderer does not apply it (`chartOptions`).
    it('has each registered panel option that the builder shows', () => {
      const missing = registered
        .filter(({ tier }) => tier === 'default')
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

    // contract-rule: delivery.17. The model cannot set `editorMode`, and in the Default editor mode the panel draws
    // some options with their defaults. The file lists none of them, because the Renderer does not apply them.
    it('lists no option that the Default editor mode resets', () => {
      const seriesType =
        'seriesType' in row.options
          ? row.options.seriesType
          : // The histogram row has no series type. The cartesian panel draws it as bars.
            PANELS[row.panel].family === 'cartesian'
            ? 'bar'
            : undefined;
      const reset =
        seriesType === undefined
          ? []
          : Object.keys(applyEditorModeDefaults(seriesType as SeriesType, { editorMode: 'default' } as PanelOptions));
      const listed = options
        .map((option) => option.path.split('.')[0])
        .filter((key) => key !== 'editorMode' && reset.includes(key));
      expect(listed).toEqual([]);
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
