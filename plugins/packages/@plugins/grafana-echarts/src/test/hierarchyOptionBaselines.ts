import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { LegendDisplayMode } from '@grafana/schema';
import { type PanelOptions } from 'types';

/**
 * **The canvas baseline of each Hierarchy option, for each chart type.**
 *
 * `hierarchy-option-baselines.canvas.test.tsx` draws each `baseline` below. `hierarchyOptionCoverage.test.ts` makes
 * sure that each option of the editor has an entry for the treemap, the sunburst and the flame graph. A new option
 * fails that test until it has an entry here.
 */
export type ChartType = 'treemap' | 'sunburst' | 'flamegraph';

export type Entry =
  /** A new baseline: the frame and the options that change the chart. */
  | { baseline: { frame: DataFrame; options: Partial<PanelOptions> } }
  /** A baseline that exists in a canvas suite: the file in `src/lib/components` and the name of the test. */
  | { existing: [file: string, name: string] }
  /** No baseline, and the reason. */
  | { none: string };

// A table frame: each text field is a level.
const table = toDataFrame({
  fields: [
    { name: 'namespace', type: FieldType.string, values: ['dev', 'prod', 'prod', 'dev', 'prod'] },
    { name: 'service', type: FieldType.string, values: ['api', 'api', 'db', 'web', 'web'] },
    { name: 'requests', type: FieldType.number, values: [120, 640, 310, 60, 420], config: { unit: 'reqps' } },
  ],
});

const existing = (file: string, name: string): Entry => ({ existing: [`${file}.canvas.test.tsx`, name] });
const colorSchemes = (name: string) =>
  existing('hierarchy-color-schemes', `hierarchy color scheme canvas renders ${name}`);
const levels = (name: string) => existing('hierarchy-levels', `hierarchy levels canvas renders ${name}`);
const options = (name: string) => existing('hierarchy-options', `hierarchy option canvas renders ${name}`);
const flameGraph = (name: string) => existing('flame-graph', `flame graph canvas renders ${name}`);
// The three chart types read the same tree from the Value options, so the treemap baseline is for all of them.
const valueOptions = (name: string): Record<ChartType, Entry> => {
  const entry = existing('hierarchy-value-options', `hierarchy Value options canvas renders ${name}`);
  return { treemap: entry, sunburst: entry, flamegraph: entry };
};
const each = (entry: Entry): Record<ChartType, Entry> => ({ treemap: entry, sunburst: entry, flamegraph: entry });
const flameGraphOnly = (entry: Entry): Record<ChartType, Entry> => {
  const hidden: Entry = { none: 'The editor shows this option for the flame graph only.' };
  return { treemap: hidden, sunburst: hidden, flamegraph: entry };
};
const legendDom: Entry = { none: 'The Grafana legend is DOM, not canvas.' };
const tooltipDom: Entry = { none: 'The option changes the tooltip only. The tooltip is DOM, not canvas.' };
const legendHidden: Entry = {
  baseline: {
    frame: table,
    options: { legend: { showLegend: false, displayMode: LegendDisplayMode.List, placement: 'bottom', calcs: [] } },
  },
};
const longSymbols = (state: string) => flameGraphOnly(flameGraph(`long Go and Java symbols: ${state}`));

export const HIERARCHY_OPTION_BASELINES: Record<string, Record<ChartType, Entry>> = {
  seriesType: {
    treemap: levels('treemap one level for each text field'),
    sunburst: levels('sunburst one level for each text field'),
    flamegraph: colorSchemes('flamegraph Classic palette (by package)'),
  },
  hierarchyLevels: {
    treemap: levels('treemap Levels option: country, city'),
    sunburst: levels('sunburst Levels option: country, city'),
    flamegraph: { baseline: { frame: table, options: { hierarchyLevels: ['service', 'namespace'] } } },
  },
  hierarchyLeafDepth: {
    treemap: options('treemap Levels shown: 1 shows the top level only'),
    sunburst: { none: 'The editor shows this option for the treemap only.' },
    flamegraph: { none: 'The editor shows this option for the treemap only.' },
  },
  flameGraphDirection: flameGraphOnly(flameGraph('a small profile with the root at the bottom')),
  sort: {
    treemap: options('treemap Sort: ascending'),
    sunburst: options('sunburst Sort: ascending'),
    flamegraph: { none: 'The editor hides this option for the flame graph.' },
  },
  displayLabels: {
    treemap: options('treemap Labels: name, value and percent'),
    sunburst: options('sunburst Labels: name, value and percent'),
    flamegraph: { baseline: { frame: table, options: { displayLabels: ['name', 'value', 'percent'] } } },
  },
  flameGraphSymbolLabel: longSymbols('Symbol label Name, Text align Left'),
  flameGraphTextAlign: longSymbols('Symbol label Full, Text align Right'),
  'reduceOptions.values': valueOptions('Show: All values'),
  'reduceOptions.limit': valueOptions('Limit: 4 rows'),
  'reduceOptions.calcs': valueOptions('Calculation: Mean'),
  'reduceOptions.fields': valueOptions('Fields: errors'),
  'legend.showLegend': {
    treemap: legendHidden,
    sunburst: legendHidden,
    flamegraph: { none: 'The flame graph draws the same canvas with and without the legend.' },
  },
  ...Object.fromEntries(
    ['displayMode', 'placement', 'width', 'overflow', 'limit', 'calcs'].map((option) => [
      `legend.${option}`,
      each(legendDom),
    ])
  ),
  ...Object.fromEntries(
    ['mode', 'sort', 'hideZeros', 'maxWidth', 'maxHeight'].map((option) => [`tooltip.${option}`, each(tooltipDom)])
  ),
};
