import type { Example } from './catalog.ts';
import { labels, numbers, samples, time } from './columns.ts';

const dataset = (name: string) => ({
  source: `R datasets · ${name}`,
  href: `https://stat.ethz.ch/R-manual/R-devel/library/datasets/html/${name}.html`,
});
const quartet = [
  [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68],
  [9.14, 8.14, 8.74, 8.77, 9.26, 8.1, 6.13, 3.1, 9.13, 7.26, 4.74],
  [7.46, 6.77, 12.74, 7.11, 7.81, 8.84, 6.08, 5.39, 8.15, 6.42, 5.73],
  [6.58, 5.76, 7.71, 8.84, 8.47, 7.04, 5.25, 12.5, 5.56, 7.91, 6.89],
];

// Sum the Titanic table over age and sex.
const outcomes = { Survived: '#128780', Lost: '#717f94' };
const classes = ['First', 'Second', 'Third', 'Crew'];
const survived = [203, 118, 178, 212];
const lost = [122, 167, 528, 673];

// https://s3.amazonaws.com/tripdata/202501-citibike-tripdata.zip
// All three CSVs. Count weekday starts from 07:00 to before 10:00 NYC time.
// Group by start and end station name, then keep the three most frequent destinations across these origins.
const origins = ['Vesey St & Greenwich St', 'Vesey Pl & River Terrace', 'Vesey St & Church St'];
const destinations = ['North Moore St & Greenwich St', 'Greenwich St & Hubert St', 'Hudson St & N Moore St'];
const stationLabel = (name: string) => name.replace(' & ', ' &\n');
const trips = [
  [158, 72, 36],
  [139, 96, 4],
  [113, 41, 61],
];

export const studies: Example[] = [
  ...quartet.map(
    (y, i): Example => ({
      group: 'Scatter',
      kind: 'scatter',
      label: `Anscombe’s quartet ${['I', 'II', 'III', 'IV'][i]}`,
      description:
        'Nearly identical regression lines · ' +
        ['linear scatter', 'curved relationship', 'one outlier', 'one high-leverage point'][i],
      context: {
        ...dataset('anscombe'),
        text: [
          'All four datasets have nearly identical regression lines. The first shows a roughly linear relationship.',
          'The second dataset curves away from the straight line that fits all four datasets almost equally well.',
          'A single outlier at X = 13 pulls the fitted line away from the other ten points.',
          'Ten points share X = 8. The lone point at X = 19 determines the slope of the fitted line.',
        ][i],
      },
      options: { pointSize: 10, legend: { showLegend: false } },
      defaults: {
        min: 0,
        max: 15,
        color: { mode: 'fixed', fixedColor: '#3984ce' },
        custom: { axisLabel: 'Y', show: 'points', pointShape: 'circle', fillOpacity: 90 },
      },
      columns: () => [
        numbers('X', i === 3 ? [8, 8, 8, 8, 8, 8, 8, 19, 8, 8, 8] : [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5]),
        numbers('Y', y),
      ],
    })
  ),
  {
    group: 'Bar',
    kind: 'bar',
    label: 'Titanic survival rates',
    context: {
      ...dataset('Titanic'),
      text: 'Each bar represents one class or the crew. Compare survival percentages after pooling ages and sexes.',
    },
    colors: outcomes,
    description: 'Compare the share rescued within each class',
    options: {
      orientation: 'horizontal',
      stacking: 'percent',
      groupWidth: 0.6,
      fullHighlight: true,
      barFillOpacity: 90,
      showValues: 'always',
      valueLabelPosition: 'inside',
    },
    columns: () => [labels('Class', classes), numbers('Survived', survived), numbers('Lost', lost)],
  },
  {
    group: 'Sankey',
    kind: 'sankey',
    label: 'Titanic passenger and crew counts',
    context: {
      ...dataset('Titanic'),
      text: 'Ribbon width counts people. Crew members form the largest group aboard and account for 673 of the 1,490 deaths.',
    },
    description: 'Trace all 2,201 people from class to outcome',
    options: {
      legend: { showLegend: false },
      relationsLinkColor: 'target',
      relationsShowNodeValues: true,
      relationsSankeyNodeGap: 32,
      relationsSankeyNodeWidth: 12,
      relationsSankeyLinkOpacity: 0.62,
      relationsSankeyCurveness: 0.5,
    },
    nodes: [
      labels('id', [...classes, 'Survived', 'Lost']),
      labels('color', [...classes.map(() => '#8795a6'), outcomes.Survived, outcomes.Lost]),
      numbers('mainstat', [...classes.map((_, i) => survived[i] + lost[i]), 711, 1490]),
    ],
    columns: () => [
      labels('source', [...classes, ...classes]),
      labels('target', [...classes.map(() => 'Survived'), ...classes.map(() => 'Lost')]),
      numbers('value', [...survived, ...lost]),
    ],
  },
  {
    group: 'Pie',
    kind: 'pie',
    label: 'Nightingale’s winter',
    context: {
      text: 'This adaptation shows only deaths from disease in the British Army in Crimea, from April 1854 to March 1855. January marks the peak.',
      source: 'HistData · Nightingale',
      href: 'https://vincentarelbundock.github.io/Rdatasets/doc/HistData/Nightingale.html',
    },
    description: 'Crimea, Apr 1854–Mar 1855 · monthly disease deaths',
    options: {
      legend: { showLegend: false },
      roseType: 'area',
      labelFontSize: 13,
      sliceBorderWidth: 1,
      sliceBorderColor: '#396991',
      sort: 'none',
      startAngle: 90,
      clockwise: true,
      displayLabels: ['name', 'value'],
      labelPosition: 'outside',
      outerRadius: 74,
    },
    colors: { 'Jan 1855': '#2866b3' },
    defaults: {
      color: { mode: 'fixed', fixedColor: '#65a5da' },
      unit: 'suffix: deaths',
      decimals: 0,
      mappings: [{ type: 'value', options: { '1': { text: '1 death' } } }],
    },
    columns: () => [
      labels('Month', [
        'Apr 1854',
        'May 1854',
        'Jun 1854',
        'Jul 1854',
        'Aug 1854',
        'Sep 1854',
        'Oct 1854',
        'Nov 1854',
        'Dec 1854',
        'Jan 1855',
        'Feb 1855',
        'Mar 1855',
      ]),
      numbers('Deaths', [1, 12, 11, 359, 828, 788, 503, 844, 1725, 2761, 2120, 1205]),
    ],
  },
  {
    group: 'Matrix',
    kind: 'matrix',
    label: 'Hair and eye color',
    context: {
      // biome-ignore lint/security/noSecrets: Public R dataset name.
      ...dataset('HairEyeColor'),
      text: 'Each cell counts students with a given hair and eye color. The largest group among the 592 students had brown hair and brown eyes.',
    },
    description: '592 students · hair by row, eyes by column',
    options: { heatmapColorScheme: 'Blues', cellGap: 4, selectionMode: 'xy' },
    columns: () => [
      labels('Hair', ['Black hair', 'Brown hair', 'Red hair', 'Blond hair']),
      numbers('Brown eyes', [68, 119, 26, 7]),
      numbers('Blue eyes', [20, 84, 17, 94]),
      numbers('Hazel eyes', [15, 54, 14, 10]),
      numbers('Green eyes', [5, 29, 14, 16]),
    ],
  },
  {
    group: 'Line',
    kind: 'line',
    label: 'Marey’s railway timetable',
    context: {
      simulated: true,
      text: 'Steeper lines mean faster trains. Follow the express as it catches the outbound local during a stop.',
      source: 'Edward Tufte · Graphical timetables',
      href: 'https://www.edwardtufte.com/notebook/graphical-timetables/',
    },
    description: 'Simulated · crossings mark passing trains, flat lines mark stops',
    startHour: 8,
    colors: { 'Outbound local': '#3288c5', 'Inbound local': '#20a285', Express: '#df7044' },
    options: { lineWidth: 2, performance: { showPoints: 'never' }, tooltip: { mode: 'multi', sort: 'desc' } },
    defaults: {
      unit: 'suffix:km',
      min: 0,
      max: 60,
      custom: { lineWidth: 2, axisLabel: 'Distance from terminus', lineInterpolation: 'linear' },
    },
    columns: (from, to) => {
      const local = [0, 6, 12, 12, 20, 28, 28, 36, 44, 44, 50, 55, 60];
      return [
        time(from, to, 13),
        numbers('Outbound local', local),
        numbers(
          'Inbound local',
          local.map((km) => 60 - km)
        ),
        numbers('Express', [0, 0, 0, 7, 14, 21, 28, 35, 42, 49, 56, 60, 60]),
      ];
    },
  },
  {
    group: 'Streamgraph',
    kind: 'streamgraph',
    label: 'Dawn chorus',
    context: {
      simulated: true,
      text: 'Ribbon thickness represents calls per minute. Four overlapping bursts of song shift from blackbird to finch over an hour.',
      source: 'Woodland Trust · Dawn chorus',
      href: 'https://www.woodlandtrust.org.uk/blog/dawn-chorus',
    },
    description: 'Simulated · calls per minute as four species wake up',
    startHour: 5,
    colors: { Blackbird: '#595997', Robin: '#ba6181', Wren: '#e38a55', Finch: '#eac35a' },
    defaults: { unit: 'suffix: calls/min', decimals: 0 },
    options: {
      streamLayerSource: 'fields',
      streamShowLabels: false,
      streamFillOpacity: 85,
      streamBorderWidth: 0,
      streamEmphasisFocus: 'series',
    },
    columns: (from, to) => [
      time(from, to, 61),
      ...['Blackbird', 'Robin', 'Wren', 'Finch'].map((bird, j) =>
        numbers(
          bird,
          samples(61, (m) => Math.round((34 + 6 * Math.sin(m * 0.7 + j)) * Math.exp(-(((m - 10 - j * 13) / 10) ** 2))))
        )
      ),
    ],
  },
  {
    group: 'State timeline',
    kind: 'stateTimeline',
    label: 'Airport turnaround',
    context: {
      simulated: true,
      text: 'Read down the rows to see which cabin, baggage and flight deck tasks overlap before pushback.',
      source: 'EUROCONTROL · Turnaround time (PDF)',
      href: 'https://www.eurocontrol.int/sites/default/files/2024-05/eurocontrol-standard-inputs-economic-analyses-ed-10.pdf#page=64',
    },
    description: 'Simulated · overlapping ground crews during one hour at the gate',
    startHour: 10,
    defaults: {
      mappings: [
        {
          type: 'value',
          options: {
            Exit: { color: 'blue' },
            Unload: { color: 'blue' },
            Handover: { color: 'blue' },
            Clean: { color: 'light-blue' },
            Brief: { color: 'light-blue' },
            Check: { color: 'orange' },
            Checks: { color: 'orange' },
            Board: { color: 'green' },
            Load: { color: 'green' },
            Seal: { color: 'dark-green' },
            Clearance: { color: 'dark-green' },
            Push: { color: 'purple' },
          },
        },
      ],
    },
    options: { mergeValues: true, showValue: 'always', alignValue: 'center', rowHeight: 0.72 },
    columns: (from, to) => [
      time(from, to, 13),
      labels('Cabin', 'Exit Exit Clean Clean Clean Check Board Board Board Board Seal Seal Seal'.split(' ')),
      labels('Baggage', 'Unload Unload Unload Unload Load Load Load Load Load Load Seal Seal Seal'.split(' ')),
      labels(
        'Flight deck',
        'Handover Handover Brief Brief Brief Brief Checks Checks Checks Clearance Clearance Push Push'.split(' ')
      ),
    ],
  },
  {
    group: 'Chord',
    kind: 'chord',
    label: 'NYC bike share at rush hour',
    context: {
      text: 'On weekdays in January 2025, 720 rides left three Vesey stations between 7 and 10 a.m. for their three most popular destinations. Ribbon color shows the origin.',
      source: 'NYC bike share · January 2025',
      href: 'https://citibikenyc.com/system-data',
    },
    description: 'Lower Manhattan · weekday mornings in January 2025',
    nodes: [
      labels('id', [...origins, ...destinations].map(stationLabel)),
      labels('color', ['#546bb0', '#269e95', '#c38042', '#8795a6', '#8795a6', '#8795a6']),
    ],
    options: {
      relationsChordStartAngle: 90,
      relationsChordPadAngle: 5,
      relationsChordLinkOpacity: 0.65,
      legend: { showLegend: false },
      relationsLinkColor: 'source',
      relationsFocusAdjacency: true,
    },
    columns: () => [
      labels(
        'source',
        origins.flatMap((origin) => destinations.map(() => stationLabel(origin)))
      ),
      labels(
        'target',
        origins.flatMap(() => destinations.map(stationLabel))
      ),
      numbers('value', trips.flat()),
    ],
  },
];
