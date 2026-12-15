import { PanelOptionsEditorBuilder, type StandardEditorContext } from '@grafana/data';
import path from 'node:path';
import 'test/standardRegistries';
import { parseTests } from 'test/testSource';
import { type PanelOptions } from 'types';

jest.mock('@grafana/i18n', () => ({ initPluginTranslations: jest.fn(), t: (key: string) => key }));

/**
 * **Each cartesian option that changes the canvas has a canvas baseline, or is a known gap.**
 *
 * The options come from the options pane and from the custom field config of the module. Each option must be in one
 * of the three lists below. A new option that is in no list fails here, and so does an entry that names a test that
 * does not exist.
 */
const COMPONENTS = path.join(__dirname, '../lib/components');

const PANEL = ['Panel.canvas.test.tsx', 'Panel canvas renders cartesian'];
const AXIS = ['axis.canvas.test.tsx', 'Panel canvas axis renders'];
const BARS = ['bar-parity.canvas.test.tsx', 'cartesian bars: core Bar chart parity'];
const BAR_ALIGNMENT = ['bar-alignment.canvas.test.tsx', 'cartesian bar alignment'];
const CATEGORY = ['categorical-cartesian.canvas.test.tsx', 'categorical cartesian per-field overrides'];
const FILL_BELOW = ['fill-below-to.canvas.test.tsx', 'cartesian Fill below to'];
const GRADIENT = ['gradient-mode.canvas.test.tsx', 'cartesian line gradient mode'];
const HISTOGRAM = ['histogram.canvas.test.tsx', 'cartesian histogram'];
const OPTIONS = ['annotation-options.canvas.test.tsx', 'cartesian annotation options'];
const STYLE = ['series-style.canvas.test.tsx', 'cartesian per-field series style'];
const CONSTANT = [
  'transform-constant.canvas.test.tsx',
  'cartesian Transform: Constant draws a dashed line across the plot at the first value of the field, next to a usual line',
];
const EACH_STYLE = [STYLE[0], `${STYLE[1]} draws each series with the style of its field`];
const SOFT_LIMITS = [GRADIENT[0], `${GRADIENT[1]} draws Scheme with %s`];

/**
 * The canvas test that draws each option at a value that is not the default: the file in `src/lib/components` and
 * the full test name. A `custom.` option is a field config option.
 */
const BASELINES: Record<string, string[]> = {
  seriesType: [PANEL[0], `${PANEL[1]} renders default %s series`],
  stacking: [BARS[0], `${BARS[1]} fills the axis with each stack in 100% stacking`],
  orientation: [BARS[0], `${BARS[1]} draws horizontal bars, first category at the top`],
  showValues: [PANEL[0], `${PANEL[1]} advanced options shows value labels (Always)`],
  barWidth: [PANEL[0], `${PANEL[1]} advanced options narrows the bars (bar width)`],
  barRadius: [PANEL[0], `${PANEL[1]} advanced options rounds the bar corners (bar radius)`],
  lineWidth: [PANEL[0], `${PANEL[1]} advanced options thickens the line (line width)`],
  fillOpacity: [PANEL[0], `${PANEL[1]} advanced options fills the area under the line (fill opacity)`],
  pointSize: [PANEL[0], `${PANEL[1]} advanced options enlarges the points (point size)`],
  bucketSize: [HISTOGRAM[0], `${HISTOGRAM[1]} draws the buckets of two fields over each other`],
  xTickRotate: [HISTOGRAM[0], `${HISTOGRAM[1]} rotates long bucket labels with X tick rotation -45`],
  xTickLabelSpacing: [
    'x-tick-overlap.canvas.test.tsx',
    'x labels at a narrow width draws category bars with a minimum label spacing',
  ],
  'performance.showPoints': [
    'performance.canvas.test.tsx',
    'Panel canvas performance fast path keeps point markers past the threshold when Show points is Always',
  ],
  annotations: [OPTIONS[0], `${OPTIONS[1]} draws 4 px lines and a band at 0.3 opacity`],
  'annotations.multiLane': [
    OPTIONS[0],
    `${OPTIONS[1]} draws the markers of each frame in its own row, with no lines and no band`,
  ],
  'custom.seriesType': [CATEGORY[0], `${CATEGORY[1]} draws a line overlay over categorical bars`],
  'custom.stackSeries': [
    CATEGORY[0],
    `${CATEGORY[1]} stacks bar fields while an overridden line field stays out of the stack`,
  ],
  'custom.stackGroup': [
    'stack-groups.canvas.test.tsx',
    'cartesian stacked areas in two stack groups stacks the areas of each group with the mode normal',
  ],
  'custom.stacking': [HISTOGRAM[0], `${HISTOGRAM[1]} stacks two stacking groups of field settings on their own`],
  'custom.axisPlacement': [AXIS[0], `${AXIS[1]} two y-axis placements $name`],
  'custom.axisLabel': [AXIS[0], `${AXIS[1]} right axis name and edge points`],
  'custom.axisBorderShow': [
    HISTOGRAM[0],
    `${HISTOGRAM[1]} draws the Label and the border of the count axis with Placement %s`,
  ],
  'custom.axisSoftMin': SOFT_LIMITS,
  'custom.axisSoftMax': SOFT_LIMITS,
  'custom.scaleDistribution': [AXIS[0], `${AXIS[1]} log axis ignores the soft max`],
  'custom.transform': CONSTANT,
  'custom.lineStyle': CONSTANT,
  'custom.spanNulls': [
    'span-nulls.canvas.test.tsx',
    'cartesian Connect null values connects the line over each null (Always)',
  ],
  'custom.insertNulls': [
    'insert-nulls.canvas.test.tsx',
    'cartesian Disconnect values breaks the line at the 80 min gap with a 30 min threshold',
  ],
  'custom.fillBelowTo': [
    FILL_BELOW[0],
    `${FILL_BELOW[1]} fills from max to min with the default opacity, and not to the axis`,
  ],
  'custom.lineInterpolation': [FILL_BELOW[0], `${FILL_BELOW[1]} steps the band with step after lines that cross`],
  'custom.barAlignment': [
    BAR_ALIGNMENT[0],
    `${BAR_ALIGNMENT[1]} draws the bars of Before, Center and After at each time`,
  ],
  'custom.barWidthFactor': [
    BAR_ALIGNMENT[0],
    `${BAR_ALIGNMENT[1]} draws the bars of a field with a bar width factor at the center of each time`,
  ],
  'custom.thresholdsStyle.mode': [PANEL[0], `${PANEL[1]} thresholds renders lines and filled regions`],
  'custom.gradientMode': [GRADIENT[0], `${GRADIENT[1]} draws the gradient of each series over the plot`],
  'custom.lineWidth': EACH_STYLE,
  'custom.fillOpacity': EACH_STYLE,
  'custom.pointSize': EACH_STYLE,
  'custom.showPoints': EACH_STYLE,
  'custom.showValues': [STYLE[0], `${STYLE[1]} draws the value at each point of a line with Show values on`],
};

/** Options that change the canvas and have no baseline. Remove an entry when its baseline is added. */
const KNOWN_GAPS = [
  'barFillOpacity',
  'barsIncludeZero',
  'bucketCount',
  'bucketOffset',
  'combine',
  'colorByField',
  // The option changes the canvas only while the pointer is on a bar.
  'fullHighlight',
  'performance.downsampling',
  'text.valueSize',
  'timezone',
  'valueLabelPosition',
  'xTickLabelMaxLength',
  'custom.axisCenteredZero',
  'custom.axisColorMode',
  'custom.axisGridShow',
  'custom.axisWidth',
  'custom.hideFrom',
];

const LEGEND = 'The Grafana legend is DOM, not canvas.';
const TOOLTIP = 'The tooltip is DOM, not canvas.';

/** Options that do not change the canvas, and the reason. */
const NOT_ON_CANVAS: Record<string, string> = {
  editorMode: 'The option selects the options that the editor shows.',
  'animation.enabled': 'The animation changes only the frames before the last frame.',
  'legend.showLegend': LEGEND,
  'legend.displayMode': LEGEND,
  'legend.placement': LEGEND,
  'legend.width': LEGEND,
  'legend.overflow': LEGEND,
  'legend.limit': LEGEND,
  'legend.calcs': LEGEND,
  'legend.enableFacetedFilter': LEGEND,
  'tooltip.mode': TOOLTIP,
  'tooltip.sort': TOOLTIP,
  'tooltip.hideZeros': TOOLTIP,
  'tooltip.maxWidth': TOOLTIP,
  'tooltip.maxHeight': TOOLTIP,
};

/** Every panel option path, and every custom field config path as `custom.<path>`. */
const registeredOptions = async () => {
  const { plugin } = await import('modules/cartesian/module');
  // https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/panel/PanelPlugin.ts
  const builder = new PanelOptionsEditorBuilder<PanelOptions>();
  plugin.getPanelOptionsSupplier()(builder, { data: [] } as StandardEditorContext<PanelOptions>);
  const custom = plugin.fieldConfigRegistry.list().filter((item) => item.isCustom);
  return [...new Set([...builder.getItems().map((item) => item.path), ...custom.map((item) => item.id)])];
};

describe('cartesian option baselines', () => {
  it('has each option in one list, and no entry for an option that the editor does not have', async () => {
    const listed = [...Object.keys(BASELINES), ...KNOWN_GAPS, ...Object.keys(NOT_ON_CANVAS)];
    expect((await registeredOptions()).sort()).toEqual(listed.sort());
  });

  it.each(Object.entries(BASELINES))('%s cites a canvas test that exists', (_option, [file, testName]) => {
    const tests = parseTests(path.join(COMPONENTS, file)).filter((test) => test.snapshot);
    expect(tests.map((test) => test.fullName)).toContain(testName);
  });
});
