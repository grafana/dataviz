import type { Column, Example } from './catalog.ts';

type Branches = Record<string, Record<string, number>>;

function tiles(groups: Branches, parent: string, leaf: string, metric: string, unit: string): Column[] {
  const rows = Object.entries(groups).flatMap(([group, items]) =>
    Object.entries(items).map(([name, value]) => ({ group, name, value }))
  );
  return [
    { name: parent, type: 'string', config: {}, values: rows.map((row) => row.group) },
    { name: leaf, type: 'string', config: {}, values: rows.map((row) => row.name) },
    { name: metric, type: 'number', config: { unit }, values: rows.map((row) => row.value) },
  ];
}

const airports: Branches = {
  West: {
    Denver: 40012895,
    'Los Angeles': 37760834,
    'Las Vegas': 28244966,
    Phoenix: 25595723,
    Seattle: 25414592,
    'San Francisco': 25078968,
    SLC: 13543570,
    'San Diego': 12780013,
  },
  South: {
    Atlanta: 52511402,
    'Dallas–FW': 42351316,
    Charlotte: 28523822,
    Orlando: 27859783,
    Miami: 26588002,
    Houston: 23349157,
    'Ft Lauderdale': 17096131,
    Baltimore: 13221461,
    Dulles: 13003234,
  },
  Northeast: {
    'NY JFK': 31466102,
    Newark: 24544320,
    Boston: 21090721,
    'NY LaGuardia': 16715567,
    Philadelphia: 15102261,
  },
  Midwest: { Chicago: 38575693, Minneapolis: 18054481, Detroit: 16110696 },
};

// Snapshot of file lengths in echarts@6.1.0/lib/chart/<directory>/*.js.
const modules: Branches = {
  treemap: {
    'Breadcrumb.js': 7183,
    'TreemapSeries.js': 12418,
    'TreemapView.js': 33008,
    'install.js': 2141,
    'treemapAction.js': 2728,
    'treemapLayout.js': 18956,
    'treemapVisual.js': 7967,
  },
  bar: {
    'BarSeries.js': 3969,
    'BarView.js': 34640,
    'BaseBarSeries.js': 6436,
    'PictorialBarSeries.js': 3616,
    'PictorialBarView.js': 25931,
    'install.js': 3221,
    'installPictorialBar.js': 2462,
  },
  graph: {
    'GraphSeries.js': 9859,
    'GraphView.js': 12212,
    'adjustEdge.js': 6056,
    'categoryFilter.js': 2883,
    'categoryVisual.js': 3888,
    'circularLayout.js': 2151,
    'circularLayoutHelper.js': 7102,
    'createView.js': 3840,
    'edgeVisual.js': 4009,
    'forceHelper.js': 6105,
    'forceLayout.js': 6832,
    'graphHelper.js': 2281,
    'install.js': 3500,
    'simpleLayout.js': 3226,
    'simpleLayoutHelper.js': 2728,
  },
  line: {
    'LineSeries.js': 5444,
    'LineView.js': 42414,
    'helper.js': 4593,
    'install.js': 2666,
    'lineAnimationDiff.js': 6381,
    'poly.js': 11476,
  },
  tree: {
    'TreeSeries.js': 6677,
    'TreeView.js': 21456,
    'install.js': 2124,
    'layoutHelper.js': 10020,
    'traversalHelper.js': 2634,
    'treeAction.js': 2470,
    'treeLayout.js': 5332,
    'treeVisual.js': 2354,
  },
  custom: { 'CustomSeries.js': 3719, 'CustomView.js': 41231, 'customSeriesRegister.js': 1829, 'install.js': 1869 },
};

export const treemaps: Example[] = [
  {
    group: 'Treemap',
    kind: 'treemap',
    label: 'Regional traffic',
    description: 'Passenger boardings at the 25 busiest US airports',
    context: {
      text: 'Each tile represents passenger boardings at one of the 25 busiest US airports in 2024. Regional totals include only these airports. Select a region header to zoom in and hover over an airport for its count.',
      source: 'FAA · 2024 passenger boardings',
      href: 'https://www.faa.gov/airports/planning_capacity/passenger_allcargo_stats/passenger/arp-cy2024-commercial-service-enplanements.pdf',
    },
    options: { displayLabels: ['name'] },
    defaults: { unit: 'short', decimals: 1 },
    columns: () => tiles(airports, 'Region', 'Airport', 'Boardings', 'short'),
  },
  {
    group: 'Treemap',
    kind: 'treemap',
    label: 'ECharts file sizes',
    description: 'Explore JavaScript size by chart directory and file',
    context: {
      text: 'The six largest chart directories in ECharts 6.1.0 by uncompressed JavaScript bytes, excluding shared helpers. Select a directory to see its files. These are installed file sizes before bundling.',
      source: 'Apache ECharts 6.1.0 · lib/chart',
      href: 'https://unpkg.com/browse/echarts@6.1.0/lib/chart/',
    },
    options: { hierarchyLeafDepth: 1, displayLabels: ['name', 'value'] },
    defaults: { unit: 'bytes', decimals: 1 },
    columns: () => tiles(modules, 'Directory', 'File', 'Size', 'bytes'),
  },
];
