// The shell of the Renderer has no code of a visualization (grafana/dataviz#267). The shell is each file in
// `src/renderer` that is not in `src/renderer/adapters`. A visualization is an adapter in that directory.
import fs from 'node:fs';
import path from 'node:path';

/** `index.ts` is the bundle entry, and `chartOptions.ts` makes `chartOptions.json`: both read the adapter list. */
const READS_ADAPTERS = new Set(['index.ts', 'chartOptions.ts']);

/**
 * An import of ECharts, of the chart code or the panel modules of this package, or of an adapter. The path can be
 * relative, and the import can be an `import()`.
 */
const VISUALIZATION_IMPORT = /(from |import |import\()'(\.\.?\/)*(echarts|zrender|lib\/echarts|modules|adapters)[/']/;

describe('the shell of the Renderer', () => {
  it.each([
    "import { init } from 'echarts/core';",
    "import 'zrender/lib/canvas/canvas';",
    "import { echarts } from 'lib/echarts/echarts';",
    "import { echarts } from '../lib/echarts/echarts';",
    "import { plugin } from '../modules/gauge/module';",
    "import { ADAPTERS } from './adapters';",
    "const chart = await import('lib/echarts/echarts');",
  ])('finds %s', (line) => {
    expect(line).toMatch(VISUALIZATION_IMPORT);
  });

  it.each(["import { type Adapter } from './adapter';", "import { ChartNotices } from 'lib/components/ChartNotices';"])(
    'permits %s',
    (line) => {
      expect(line).not.toMatch(VISUALIZATION_IMPORT);
    }
  );

  it('imports no code of a visualization', () => {
    const files = fs
      .readdirSync(__dirname, { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name) && !name.includes('.test.') && !name.startsWith('adapters'))
      .filter((name) => !READS_ADAPTERS.has(name));
    expect(files).toEqual(
      expect.arrayContaining(['handle.tsx', path.join('timeRangeSelector', 'TimeRangePicker.tsx')])
    );
    expect(
      files.filter((name) => VISUALIZATION_IMPORT.test(fs.readFileSync(path.join(__dirname, name), 'utf8')))
    ).toEqual([]);
  });
});
